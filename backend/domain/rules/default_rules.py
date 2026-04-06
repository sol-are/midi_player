"""
Default normalization rule set.
"""

from copy import deepcopy
from typing import Any, Dict, List

from backend.domain.utils import get_event_priority, has_end_of_track, remove_redundant_events
from backend.services.reporting import ReportBuilder

from .base import NormalizationRule


class FormatConversionRule(NormalizationRule):
    name = "Format Conversion"

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return options.get("convert_to_format1", True)

    def apply(self, midi_data: Dict[str, Any], _: Dict[str, Any], report: ReportBuilder) -> None:
        if midi_data.get("format") != 1:
            original = midi_data.get("format")
            midi_data["format"] = 1
            report.add_modification(
                {
                    "severity": "info",
                    "location": {"track": -1},
                    "rule": self.name,
                    "description": f"Converted from Format {original} to Format 1",
                    "before": original,
                    "after": 1,
                }
            )


class MetaTrackSeparationRule(NormalizationRule):
    name = "Meta Track Separation"

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return options.get("separate_meta_track", True)

    def apply(self, midi_data: Dict[str, Any], _: Dict[str, Any], report: ReportBuilder) -> None:
        tracks = midi_data.get("tracks") or []
        if not tracks:
            return

        track0 = tracks[0]
        meta_events = []
        performance_events = []

        for event in track0.get("events", []):
            if event["type"] in ["end_of_track"] or event.get("meta_type"):
                meta_events.append(event)
            else:
                performance_events.append(event)

        if not performance_events:
            return

        track0["events"] = meta_events
        track0["channel_mask"] = 0

        if len(tracks) > 1:
            tracks[1]["events"] = sorted(
                tracks[1].get("events", []) + performance_events,
                key=lambda e: (e["tick"], get_event_priority(e)),
            )
        else:
            tracks.append(
                {
                    "index": 1,
                    "name": "Track 1",
                    "events": performance_events,
                    "channel_mask": track0.get("channel_mask", 0),
                }
            )

        report.add_modification(
            {
                "severity": "repair",
                "location": {"track": 0},
                "rule": self.name,
                "description": f"Moved {len(performance_events)} non-meta events from Track 0",
            }
        )


class TrackSanitizationRule(NormalizationRule):
    name = "Track Sanitization"

    def apply(self, midi_data: Dict[str, Any], options: Dict[str, Any], report: ReportBuilder) -> None:
        for track_idx, track in enumerate(midi_data.get("tracks", [])):
            is_meta_track = track_idx == 0 and options.get("separate_meta_track", True)
            self._normalize_track(track, track_idx, options, report, is_meta_track)

    def _normalize_track(
        self,
        track: Dict[str, Any],
        track_idx: int,
        options: Dict[str, Any],
        report: ReportBuilder,
        is_meta_track: bool,
    ) -> None:
        if options.get("normalize_note_off", True):
            for event in track.get("events", []):
                if event["type"] == "note_on" and event.get("velocity") == 0:
                    event["type"] = "note_off"
                    report.add_modification(
                        {
                            "severity": "info",
                            "location": {"track": track_idx, "tick": event.get("tick")},
                            "rule": "Note Off Normalization",
                            "description": f"Converted Note On (vel=0) to Note Off at note {event.get('note')}",
                        }
                    )

        if options.get("sort_events", True):
            track["events"] = sorted(track.get("events", []), key=lambda e: (e["tick"], get_event_priority(e)))

        if options.get("remove_redundant_events", True):
            original_count = len(track.get("events", []))
            track["events"] = remove_redundant_events(track.get("events", []))
            removed_count = original_count - len(track["events"])
            if removed_count > 0:
                report.add_modification(
                    {
                        "severity": "info",
                        "location": {"track": track_idx},
                        "rule": "Redundant Event Removal",
                        "description": f"Removed {removed_count} redundant events",
                    }
                )


class EndOfTrackRule(NormalizationRule):
    name = "End of Track"

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return options.get("ensure_end_of_track", True)

    def apply(self, midi_data: Dict[str, Any], _: Dict[str, Any], report: ReportBuilder) -> None:
        for track_idx, track in enumerate(midi_data.get("tracks", [])):
            if has_end_of_track(track):
                continue

            last_tick = track.get("events", [])[-1]["tick"] if track.get("events") else 0
            track.setdefault("events", []).append(
                {
                    "tick": last_tick,
                    "delta_time": 0,
                    "type": "end_of_track",
                    "meta_type": "end_of_track",
                    "data": {},
                }
            )

            report.add_modification(
                {
                    "severity": "repair",
                    "location": {"track": track_idx},
                    "rule": self.name,
                    "description": "Added missing end_of_track event",
                }
            )


class InitialMetaEventsRule(NormalizationRule):
    name = "Initial Meta Events"

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return options.get("add_missing_tempo", True) or options.get("add_missing_time_signature", True)

    def apply(self, midi_data: Dict[str, Any], options: Dict[str, Any], report: ReportBuilder) -> None:
        tracks = midi_data.get("tracks", [])
        if not tracks:
            return

        track0 = tracks[0]
        modified = False

        if options.get("add_missing_tempo", True):
            has_tempo = any(
                (e.get("meta_type") == "set_tempo" or e["type"] == "set_tempo") and e["tick"] == 0
                for e in track0.get("events", [])
            )
            if not has_tempo:
                track0.setdefault("events", []).insert(
                    0,
                    {
                        "tick": 0,
                        "delta_time": 0,
                        "type": "set_tempo",
                        "meta_type": "set_tempo",
                        "data": {
                            "microseconds_per_quarter_note": 500000,
                            "bpm": 120.0,
                        },
                    },
                )
                report.add_modification(
                    {
                        "severity": "repair",
                        "location": {"track": 0, "tick": 0},
                        "rule": "Initial Tempo",
                        "description": "Added missing tempo at t=0 (120 BPM)",
                    }
                )
                modified = True

        if options.get("add_missing_time_signature", True):
            has_time_sig = any(
                (e.get("meta_type") == "time_signature" or e["type"] == "time_signature") and e["tick"] == 0
                for e in track0.get("events", [])
            )
            if not has_time_sig:
                track0.setdefault("events", []).insert(
                    0,
                    {
                        "tick": 0,
                        "delta_time": 0,
                        "type": "time_signature",
                        "meta_type": "time_signature",
                        "data": {
                            "numerator": 4,
                            "denominator": 4,
                            "clocks_per_click": 24,
                            "notated_32nd_notes_per_beat": 8,
                        },
                    },
                )
                report.add_modification(
                    {
                        "severity": "repair",
                        "location": {"track": 0, "tick": 0},
                        "rule": "Initial Time Signature",
                        "description": "Added missing time signature at t=0 (4/4)",
                    }
                )
                modified = True

        if modified:
            track0["events"] = sorted(track0["events"], key=lambda e: (e["tick"], get_event_priority(e)))


class FirstBeatAlignmentRule(NormalizationRule):
    name = "Timing Alignment"

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return options.get("align_to_first_beat", True)

    def apply(self, midi_data: Dict[str, Any], _: Dict[str, Any], report: ReportBuilder) -> None:
        first_note_tick = self._find_first_note_tick(midi_data)
        if first_note_tick in (None, 0):
            return

        offset = first_note_tick
        meta_events_to_keep = {"set_tempo", "time_signature", "key_signature"}

        for track in midi_data.get("tracks", []):
            for event in track.get("events", []):
                if event["type"] in meta_events_to_keep or event.get("meta_type") in meta_events_to_keep:
                    if event["tick"] <= offset:
                        continue
                event["tick"] = max(0, event.get("tick", 0) - offset)

            track["events"] = sorted(track.get("events", []), key=lambda e: (e["tick"], get_event_priority(e)))

        report.add_modification(
            {
                "severity": "info",
                "location": {"track": -1},
                "rule": self.name,
                "description": f"Aligned timing to first beat (shifted -{offset} ticks)",
                "before": offset,
                "after": 0,
            }
        )

    def _find_first_note_tick(self, midi_data: Dict[str, Any]) -> int | None:
        first_tick = None
        for track in midi_data.get("tracks", []):
            for event in track.get("events", []):
                if event["type"] == "note_on" and event.get("velocity", 0) > 0:
                    if first_tick is None or event["tick"] < first_tick:
                        first_tick = event["tick"]
        return first_tick


def default_rules() -> List[NormalizationRule]:
    return [
        FormatConversionRule(),
        MetaTrackSeparationRule(),
        TrackSanitizationRule(),
        EndOfTrackRule(),
        InitialMetaEventsRule(),
        FirstBeatAlignmentRule(),
    ]


