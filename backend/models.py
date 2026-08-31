"""
Pydantic Models for API Requests and Responses
"""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class HealthResponse(BaseModel):
    status: str
    version: str
    dependencies: Dict[str, str]


class MIDIMetadata(BaseModel):
    filename: Optional[str] = None
    file_size: Optional[int] = None
    parsed_at: Optional[str] = None
    is_normalized: bool = False
    format_version: Optional[str] = None


class MIDIEvent(BaseModel):
    tick: int
    delta_time: int
    type: str
    channel: Optional[int] = None
    note: Optional[int] = None
    velocity: Optional[int] = None
    controller: Optional[int] = None
    value: Optional[int] = None
    program: Optional[int] = None
    meta_type: Optional[str] = None
    data: Optional[Any] = None


class MIDITrack(BaseModel):
    index: int
    name: Optional[str] = None
    events: List[MIDIEvent]
    channel_mask: int = 0
    instrument_name: Optional[str] = None
    program_number: Optional[int] = None
    bank_msb: Optional[int] = None
    bank_lsb: Optional[int] = None


class MIDIFile(BaseModel):
    format: Literal[0, 1, 2]
    division: int  # PPQN
    tracks: List[MIDITrack]
    metadata: MIDIMetadata


class MIDIFileResponse(BaseModel):
    midi_data: Dict[str, Any]  # MIDIFile as dict
    success: bool = True
    message: str = "Parsed successfully"


class NormalizationOptions(BaseModel):
    """
    Normalization switches. The frontend sends camelCase keys, so every field is
    accepted under both its snake_case name and its camelCase alias.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    convert_to_format1: bool = True
    remove_running_status: bool = True
    normalize_note_off: bool = True
    ensure_end_of_track: bool = True
    sort_events: bool = True
    separate_meta_track: bool = True
    add_missing_tempo: bool = True
    add_missing_time_signature: bool = True
    remove_redundant_events: bool = True
    fix_invalid_deltas: bool = True
    # Off by default: shifting every event so the first note lands on tick 0 changes
    # the musical timing and must be an explicit request.
    align_to_first_beat: bool = False
    target_ppqn: Optional[int] = Field(default=None, alias="targetPPQN")


class NormalizationRequest(BaseModel):
    midi_data: Dict[str, Any]
    options: NormalizationOptions = Field(default_factory=NormalizationOptions)


class Modification(BaseModel):
    severity: Literal["info", "repair", "critical"]
    location: Dict[str, Any]
    rule: str
    description: str
    before: Optional[Any] = None
    after: Optional[Any] = None


class Warning(BaseModel):
    severity: Literal["low", "medium", "high"]
    location: Dict[str, Any]
    message: str
    suggestion: Optional[str] = None


class Recommendation(BaseModel):
    category: str
    description: str
    impact: Literal["low", "medium", "high"]


class Statistics(BaseModel):
    total_tracks: int
    total_events: int
    duration: int  # in ticks
    duration_seconds: Optional[float] = None
    events_by_type: Dict[str, int]
    channel_usage: List[int]


class NormalizationReport(BaseModel):
    timestamp: str
    original_file: str
    modifications: List[Modification]
    warnings: List[Warning]
    recommendations: List[Recommendation]
    statistics: Statistics


class NormalizationResponse(BaseModel):
    midi_data: Dict[str, Any]
    report: NormalizationReport
    success: bool = True


class ValidationResponse(BaseModel):
    is_valid: bool
    report: NormalizationReport
    compliance_score: float  # 0.0 to 1.0
