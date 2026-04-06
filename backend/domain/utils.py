"""
Shared helper utilities for MIDI domain logic.
"""

from typing import Any, Dict, List


def get_event_priority(event: Dict[str, Any]) -> int:
    """
    Sort order: meta < sysex < channel events.
    """

    if event.get("meta_type") or event["type"] in ["end_of_track", "set_tempo", "time_signature"]:
        return 0
    if event["type"] == "sysex":
        return 1
    return 2


def has_end_of_track(track: Dict[str, Any]) -> bool:
    return any(e["type"] == "end_of_track" for e in track.get("events", []))


def remove_redundant_events(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Remove redundant CC events.
    """

    if not events:
        return events

    result: List[Dict[str, Any]] = []
    last_cc_values: Dict[tuple[int | None, int | None], int | None] = {}

    for event in events:
        if event["type"] == "control_change":
            key = (event.get("channel"), event.get("controller"))
            value = event.get("value")

            if last_cc_values.get(key) == value:
                continue

            last_cc_values[key] = value

        result.append(event)

    return result


