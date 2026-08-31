"""
MIDI-related API routes.
"""

import base64
import importlib.metadata
import logging
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, File, Request, UploadFile
from fastapi.responses import Response

from backend.models import (
    HealthResponse,
    MIDIFileResponse,
    NormalizationRequest,
    NormalizationResponse,
    ValidationResponse,
)
from backend.services.exporter import export_to_smf
from backend.services.jobs import enqueue_job, get_job, list_jobs
from backend.services.normalizer import normalize_midi
from backend.services.parser import parse_midi_file
from backend.services.validator import validate_midi

from ..config import get_settings
from ..exceptions import APIError

router = APIRouter(tags=["midi"])
logger = logging.getLogger("midi_player.routes")


def _log_exception(message: str, exc: Exception, request: Request) -> None:
    request_id = getattr(request.state, "request_id", None)
    logger.exception(message, exc_info=exc, extra={"request_id": request_id})


@router.get("/healthz", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """
    Report backend health state.
    """

    try:
        mido_version = importlib.metadata.version("mido")
    except Exception:
        mido_version = "unknown"

    settings = get_settings()
    return HealthResponse(
        status="healthy",
        version=settings.version,
        dependencies={
            "mido": mido_version,
            "fastapi": importlib.metadata.version("fastapi"),
        },
    )


# The parse/normalize/export/validate handlers are plain `def` on purpose: the work is
# CPU-bound, and FastAPI runs sync handlers in its threadpool instead of blocking the
# event loop (which would stall job polling and /healthz for the whole duration).


@router.post("/parse", response_model=MIDIFileResponse)
def parse_midi(request: Request, file: UploadFile = File(...)) -> MIDIFileResponse:
    """
    Parse a MIDI file and return structured JSON.
    """

    if not file.filename or not file.filename.lower().endswith((".mid", ".midi")):
        raise APIError(400, "Invalid file type. Only .mid or .midi files are accepted.", code="invalid_file")

    try:
        content = file.file.read()
        midi_data = parse_midi_file(content, filename=file.filename)
        return midi_data
    except APIError:
        raise
    except Exception as exc:  # pragma: no cover - defensive logging
        _log_exception("Failed to parse MIDI file", exc, request)
        raise APIError(500, "Failed to parse MIDI file", code="parse_failed") from exc


@router.post("/normalize", response_model=NormalizationResponse)
def normalize_midi_endpoint(request: Request, payload: NormalizationRequest) -> NormalizationResponse:
    """
    Normalize structured MIDI data.
    """

    try:
        result = normalize_midi(payload.midi_data, payload.options.model_dump())
        return result  # type: ignore[return-value]
    except Exception as exc:
        _log_exception("Failed to normalize MIDI", exc, request)
        raise APIError(500, "Failed to normalize MIDI", code="normalize_failed") from exc


@router.post("/export")
def export_midi(request: Request, payload: NormalizationRequest) -> Response:
    """
    Export normalized MIDI data to SMF binary.
    """

    try:
        normalized = normalize_midi(payload.midi_data, payload.options.model_dump())
        binary_data = export_to_smf(normalized["midi_data"])
        output_filename = _build_export_filename(payload.midi_data)

        return Response(
            content=binary_data,
            media_type="audio/midi",
            headers={"Content-Disposition": _content_disposition(output_filename)},
        )
    except Exception as exc:
        _log_exception("Failed to export MIDI", exc, request)
        raise APIError(500, "Failed to export MIDI", code="export_failed") from exc


@router.post("/validate", response_model=ValidationResponse)
def validate_endpoint(request: Request, payload: NormalizationRequest) -> ValidationResponse:
    """
    Validate MIDI data and return a report.
    """

    try:
        report = validate_midi(payload.midi_data)
        return report  # type: ignore[return-value]
    except Exception as exc:
        _log_exception("Failed to validate MIDI", exc, request)
        raise APIError(500, "Failed to validate MIDI", code="validate_failed") from exc


@router.post("/normalize/async")
async def normalize_async(payload: NormalizationRequest, background_tasks: BackgroundTasks):
    """
    Enqueue normalization job and return job metadata.
    """

    job = enqueue_job(
        "normalize",
        background_tasks,
        normalize_midi,
        args=(payload.midi_data, payload.options.model_dump()),
    )
    return {"job_id": job["id"], "status": job["status"]}


@router.post("/export/async")
async def export_async(payload: NormalizationRequest, background_tasks: BackgroundTasks):
    """
    Enqueue export job (includes normalization) and return job metadata.
    """

    def export_job(midi_data: dict, options: dict) -> dict:
        normalized = normalize_midi(midi_data, options)
        binary_data = export_to_smf(normalized["midi_data"])
        filename = _build_export_filename(midi_data)

        return {
            "filename": filename,
            "content_type": "audio/midi",
            "data": base64.b64encode(binary_data).decode("ascii"),
        }

    job = enqueue_job(
        "export",
        background_tasks,
        export_job,
        args=(payload.midi_data, payload.options.model_dump()),
    )
    return {"job_id": job["id"], "status": job["status"]}


@router.get("/jobs/{job_id}")
async def job_status(job_id: str):
    job = get_job(job_id)
    if not job:
        raise APIError(404, "Job not found", code="job_not_found")
    return job


@router.get("/jobs")
async def job_list():
    return {"jobs": list_jobs()}


def _build_export_filename(midi_data: dict) -> str:
    original_name = midi_data.get("metadata", {}).get("filename", "output.mid")
    if isinstance(original_name, str) and original_name.lower().endswith((".mid", ".midi")):
        base_name, ext = original_name.rsplit(".", 1)
    else:
        base_name, ext = original_name, "mid"
    return f"{base_name}_normalized.{ext}"


def _content_disposition(filename: str) -> str:
    """
    RFC 6266 Content-Disposition. HTTP header values are latin-1, so a non-ASCII name
    (e.g. Japanese) goes in the RFC 5987 `filename*` parameter with an ASCII fallback.
    """

    ascii_fallback = "".join(ch if ch.isascii() and ch.isprintable() and ch not in '"\\' else "_" for ch in filename)
    return f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{quote(filename, safe='')}"
