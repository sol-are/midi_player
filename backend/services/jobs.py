"""
In-memory background job orchestration.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from typing import Any, Callable, Dict, Optional

from fastapi import BackgroundTasks

logger = logging.getLogger("midi_player.services.jobs")

JobHandler = Callable[..., Any]
JobSerializer = Callable[[Any], Any]


class JobStore:
    def __init__(self) -> None:
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()

    def enqueue(
        self,
        job_type: str,
        background_tasks: BackgroundTasks,
        handler: JobHandler,
        *,
        args: Optional[tuple] = None,
        kwargs: Optional[dict] = None,
        serializer: Optional[JobSerializer] = None,
        ttl_seconds: int = 3600,
    ) -> Dict[str, Any]:
        self.prune()

        job_id = str(uuid.uuid4())
        job = {
            "id": job_id,
            "type": job_type,
            "status": "pending",
            "result": None,
            "error": None,
            "created_at": time.time(),
            "updated_at": time.time(),
            "ttl_seconds": ttl_seconds,
        }
        with self._lock:
            self._jobs[job_id] = job

        background_tasks.add_task(
            self._execute_job,
            job_id,
            handler,
            args or (),
            kwargs or {},
            serializer,
        )

        return dict(job)

    def _execute_job(
        self,
        job_id: str,
        handler: JobHandler,
        args: tuple,
        kwargs: dict,
        serializer: Optional[JobSerializer],
    ) -> None:
        self._update_job(job_id, {"status": "running", "updated_at": time.time()})
        start = time.perf_counter()
        try:
            result = handler(*args, **kwargs)
            if serializer:
                result = serializer(result)
            self._update_job(
                job_id,
                {
                    "status": "completed",
                    "result": result,
                    "updated_at": time.time(),
                    "finished_at": time.time(),
                    "duration_ms": round((time.perf_counter() - start) * 1000, 2),
                },
            )
            logger.info("job_completed", extra={"job_id": job_id, "job_type": self._jobs[job_id]["type"]})
        except Exception as exc:  # pragma: no cover - defensive logging
            self._update_job(
                job_id,
                {
                    "status": "failed",
                    "error": str(exc),
                    "updated_at": time.time(),
                    "finished_at": time.time(),
                },
            )
            logger.exception("job_failed", extra={"job_id": job_id}, exc_info=exc)

    def _update_job(self, job_id: str, payload: Dict[str, Any]) -> None:
        with self._lock:
            if job_id in self._jobs:
                self._jobs[job_id].update(payload)

    def get(self, job_id: str) -> Optional[Dict[str, Any]]:
        # Polling is the only regular caller, so expiry happens here rather than in the
        # never-polled /jobs listing. Results are never mutated once stored, so a shallow
        # copy is enough and avoids deep-copying multi-MB payloads on every poll.
        self.prune()
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return None
            return dict(job)

    def list(self) -> list[Dict[str, Any]]:
        with self._lock:
            return [dict(job) for job in self._jobs.values()]

    def prune(self) -> None:
        now = time.time()
        with self._lock:
            expired = [
                job_id
                for job_id, job in self._jobs.items()
                if job.get("finished_at") and now - job["finished_at"] > job.get("ttl_seconds", 3600)
            ]
            for job_id in expired:
                self._jobs.pop(job_id, None)


job_store = JobStore()


def enqueue_job(
    job_type: str,
    background_tasks: BackgroundTasks,
    handler: JobHandler,
    *,
    args: Optional[tuple] = None,
    kwargs: Optional[dict] = None,
    serializer: Optional[JobSerializer] = None,
    ttl_seconds: int = 3600,
) -> Dict[str, Any]:
    return job_store.enqueue(
        job_type,
        background_tasks,
        handler,
        args=args,
        kwargs=kwargs,
        serializer=serializer,
        ttl_seconds=ttl_seconds,
    )


def get_job(job_id: str) -> Optional[Dict[str, Any]]:
    return job_store.get(job_id)


def list_jobs() -> list[Dict[str, Any]]:
    job_store.prune()
    return job_store.list()
