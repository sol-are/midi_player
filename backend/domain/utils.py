"""
Shared helper utilities for MIDI domain logic.
"""

from typing import Any, Dict, List

# Controllers whose repeated values are commands or context-dependent writes, never
# redundant: RPN/NRPN data entry (6, 38) and increment/decrement (96, 97) target
# whichever parameter was last selected, and channel-mode messages (120-127) act
# each time they are sent.
NON_REDUNDANT_CONTROLLERS = frozenset({6, 38, 96, 97, *range(120, 128)})


def get_event_priority(event: Dict[str, Any]) -> int:
    """
    Sort order: meta < sysex < channel events.
    """

    event_type = event.get("type")
    if event.get("meta_type") or event_type in ["end_of_track", "set_tempo", "time_signature"]:
        return 0
    if event_type == "sysex":
        return 1
    return 2


# Every SMF meta event name the wire format may carry in `type` (mido names plus the
# frontend's aliases), for payloads that omit `meta_type`.
META_EVENT_TYPES = frozenset(
    {
        "meta",
        "sequence_number",
        "text",
        "copyright",
        "track_name",
        "instrument_name",
        "lyrics",
        "lyric",
        "marker",
        "cue_point",
        "device_name",
        "channel_prefix",
        "midi_port",
        "end_of_track",
        "set_tempo",
        "tempo",
        "smpte_offset",
        "time_signature",
        "key_signature",
        "sequencer_specific",
        "unknown_meta",
    }
)


def is_meta_event(event: Dict[str, Any], meta_type: str) -> bool:
    """
    True when the event is the given meta event, whichever field spelling carries it.
    """

    return event.get("meta_type") == meta_type or event.get("type") == meta_type


def is_any_meta_event(event: Dict[str, Any]) -> bool:
    return bool(event.get("meta_type")) or event.get("type") in META_EVENT_TYPES


def has_end_of_track(track: Dict[str, Any]) -> bool:
    return any(is_meta_event(e, "end_of_track") for e in track.get("events", []))


def remove_redundant_events(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Remove control-change events that repeat the previous value of the same controller.
    """

    if not events:
        return events

    result: List[Dict[str, Any]] = []
    last_cc_values: Dict[tuple[int | None, int | None], int | None] = {}

    for event in events:
        if event.get("type") == "control_change":
            controller = event.get("controller")
            if controller not in NON_REDUNDANT_CONTROLLERS:
                key = (event.get("channel"), controller)
                value = event.get("value")

                if key in last_cc_values and last_cc_values[key] == value:
                    continue

                last_cc_values[key] = value

        result.append(event)

    return result
