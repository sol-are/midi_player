"""
Statistics helpers shared by normalization and validation.
"""

from typing import Any, Dict, List


def build_performance_statistics(midi_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Compute statistics for non-meta tracks. A single-track file (un-normalized Format 0)
    has no separate meta track, so its only track is the performance.
    """

    tracks = midi_data.get("tracks", [])
    performance_tracks = tracks[1:] if len(tracks) > 1 else list(tracks)
    total_tracks = len(performance_tracks)
    total_events = sum(len(track.get("events", [])) for track in performance_tracks)

    max_tick = 0
    for track in performance_tracks:
        if track.get("events"):
            max_tick = max(max_tick, track["events"][-1]["tick"])

    events_by_type: Dict[str, int] = {}
    for track in performance_tracks:
        for event in track.get("events", []):
            event_type = event["type"]
            events_by_type[event_type] = events_by_type.get(event_type, 0) + 1

    channel_usage = [0] * 16
    for track in performance_tracks:
        mask = track.get("channel_mask", 0) or 0
        for i in range(16):
            if mask & (1 << i):
                channel_usage[i] = 1

    return {
        "total_tracks": total_tracks,
        "total_events": total_events,
        "duration": max_tick,
        "duration_seconds": None,
        "events_by_type": events_by_type,
        "channel_usage": channel_usage,
    }


def calculate_compliance_score(warnings: List[Dict[str, Any]], recommendations: List[Dict[str, Any]]) -> float:
    """
    Heuristic compliance score between 0 and 1.
    """

    penalty = 0.0

    for warning in warnings:
        severity = warning.get("severity", "low")
        if severity == "high":
            penalty += 0.15
        elif severity == "medium":
            penalty += 0.08
        else:
            penalty += 0.03

    for rec in recommendations:
        impact = rec.get("impact", "low")
        if impact == "high":
            penalty += 0.05
        elif impact == "medium":
            penalty += 0.02
        else:
            penalty += 0.01

    score = max(0.0, min(1.0, 1.0 - penalty))
    return round(score, 3)


