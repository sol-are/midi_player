"""
Validation service for MIDI data.
"""

from typing import Any, Dict, List

from backend.domain.utils import has_end_of_track, is_any_meta_event, is_meta_event
from backend.reports.statistics import build_performance_statistics, calculate_compliance_score
from backend.services.reporting import ReportBuilder


def validate_midi(midi_data: Dict[str, Any]) -> Dict[str, Any]:
    builder = ReportBuilder(midi_data)

    _validate_format(midi_data, builder)
    _validate_track_zero(midi_data, builder)
    _validate_end_of_track(midi_data, builder)
    _validate_note_pairs(midi_data, builder)
    _validate_initial_meta(midi_data, builder)

    builder.set_statistics(build_performance_statistics(midi_data))

    report = builder.build_normalization_report()
    compliance_score = calculate_compliance_score(builder.warnings, builder.recommendations)

    return {
        "is_valid": len(builder.warnings) == 0,
        "report": report,
        "compliance_score": compliance_score,
    }


def _validate_format(midi_data: Dict[str, Any], builder: ReportBuilder) -> None:
    if midi_data.get("format") != 1:
        builder.add_warning(
            {
                "severity": "medium",
                "location": {"track": -1},
                "message": f"File is Format {midi_data.get('format')}, not Format 1",
                "suggestion": "Convert to Format 1 for better compatibility",
            }
        )


def _validate_track_zero(midi_data: Dict[str, Any], builder: ReportBuilder) -> None:
    if not midi_data.get("tracks"):
        return

    track0 = midi_data["tracks"][0]
    non_meta_events = [e for e in track0.get("events", []) if not is_any_meta_event(e)]

    if non_meta_events:
        builder.add_warning(
            {
                "severity": "high",
                "location": {"track": 0},
                "message": f"Track 0 contains {len(non_meta_events)} non-meta events",
                "suggestion": "Track 0 should only contain meta events in Format 1",
            }
        )


def _validate_end_of_track(midi_data: Dict[str, Any], builder: ReportBuilder) -> None:
    for track_idx, track in enumerate(midi_data.get("tracks", [])):
        if not has_end_of_track(track):
            builder.add_warning(
                {
                    "severity": "high",
                    "location": {"track": track_idx},
                    "message": "Missing end_of_track event",
                    "suggestion": "Add end_of_track event at the end of the track",
                }
            )


def _validate_note_pairs(midi_data: Dict[str, Any], builder: ReportBuilder) -> None:
    for track_idx, track in enumerate(midi_data.get("tracks", [])):
        note_pairs = _check_note_pairs(track.get("events", []))
        if note_pairs["unpaired"] > 0:
            builder.add_warning(
                {
                    "severity": "medium",
                    "location": {"track": track_idx},
                    "message": f"{note_pairs['unpaired']} unpaired note events found",
                    "suggestion": "Ensure all Note On events have corresponding Note Off events",
                }
            )


def _validate_initial_meta(midi_data: Dict[str, Any], builder: ReportBuilder) -> None:
    if not midi_data.get("tracks"):
        return

    # Same predicate as InitialMetaEventsRule, so /validate never recommends an event
    # that /normalize considers already present.
    track0 = midi_data["tracks"][0]
    events = track0.get("events", [])
    has_tempo_at_0 = any(is_meta_event(e, "set_tempo") and e["tick"] == 0 for e in events)
    has_ts_at_0 = any(is_meta_event(e, "time_signature") and e["tick"] == 0 for e in events)

    if not has_tempo_at_0:
        builder.add_recommendation(
            {
                "category": "Meta Events",
                "description": "Add tempo event at t=0 for better compatibility",
                "impact": "medium",
            }
        )

    if not has_ts_at_0:
        builder.add_recommendation(
            {
                "category": "Meta Events",
                "description": "Add time signature at t=0 for better compatibility",
                "impact": "medium",
            }
        )


def _check_note_pairs(events: List[Dict[str, Any]]) -> Dict[str, int]:
    active_notes: Dict[tuple, int] = {}
    paired = 0
    unpaired = 0

    for event in events:
        if event["type"] == "note_on" and event.get("velocity", 0) > 0:
            key = (event.get("channel"), event.get("note"))
            active_notes[key] = active_notes.get(key, 0) + 1
        elif event["type"] == "note_off" or (event["type"] == "note_on" and event.get("velocity") == 0):
            key = (event.get("channel"), event.get("note"))
            if active_notes.get(key, 0) > 0:
                active_notes[key] -= 1
                paired += 1
            else:
                unpaired += 1

    unpaired += sum(active_notes.values())

    return {"paired": paired, "unpaired": unpaired}
