"""
Exporter service for converting structured MIDI to SMF binaries.
"""

import logging
from io import BytesIO
from typing import Any, Dict, List, Optional

import mido

from backend.domain.utils import get_event_priority

logger = logging.getLogger("midi_player.services.exporter")

# Meta text is written as UTF-8; the parser recovers it on re-import.
EXPORT_CHARSET = "utf-8"

# Names the frontend or older payloads may use for an event type mido spells differently.
EVENT_TYPE_ALIASES = {
    "lyric": "lyrics",
    "tempo": "set_tempo",
    "pitch_bend": "pitchwheel",
}

MAJOR_KEYS = {"C", "G", "D", "A", "E", "B", "F#", "C#", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"}
MINOR_KEYS = {"Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm", "Abm"}

# Circle-of-fifths position (-7 flats .. +7 sharps) -> tonic, for numeric legacy payloads.
MAJOR_KEY_BY_FIFTHS = {
    0: "C", 1: "G", 2: "D", 3: "A", 4: "E", 5: "B", 6: "F#", 7: "C#",
    -1: "F", -2: "Bb", -3: "Eb", -4: "Ab", -5: "Db", -6: "Gb", -7: "Cb",
}  # fmt: skip
MINOR_KEY_BY_FIFTHS = {
    0: "A", 1: "E", 2: "B", 3: "F#", 4: "C#", 5: "G#", 6: "D#", 7: "A#",
    -1: "D", -2: "G", -3: "C", -4: "F", -5: "Bb", -6: "Eb", -7: "Ab",
}  # fmt: skip


def resolve_key_signature(data: Dict[str, Any]) -> str:
    """
    Turn the wire representation ({key, mode} / legacy spellings) into a mido key name.
    """

    raw_key = data.get("key", "C")
    mode = data.get("mode")
    if mode not in ("major", "minor") and data.get("scale") in (0, 1):
        mode = "minor" if data.get("scale") == 1 else "major"

    if isinstance(raw_key, bool) or not isinstance(raw_key, (int, str)):
        raw_key = "C"

    if isinstance(raw_key, int):
        table = MINOR_KEY_BY_FIFTHS if mode == "minor" else MAJOR_KEY_BY_FIFTHS
        tonic = table.get(raw_key)
        minor = mode == "minor"
    else:
        # Accept "F#/Gb" (legacy picker output) and unicode accidentals.
        spelled = raw_key.split("/")[0].strip().replace("♯", "#").replace("♭", "b")
        has_minor_suffix = len(spelled) > 1 and spelled.endswith("m")
        tonic = spelled[:-1] if has_minor_suffix else spelled
        minor = mode == "minor" if mode in ("major", "minor") else has_minor_suffix

    key = f"{tonic}m" if minor else tonic
    if key in MAJOR_KEYS or key in MINOR_KEYS:
        return key

    logger.warning("invalid_key_signature", extra={"key": raw_key, "mode": mode})
    return "C"


def _as_data_bytes(value: Any) -> List[int]:
    if isinstance(value, dict):
        value = value.get("bytes", [])
    if isinstance(value, (bytes, bytearray)):
        return list(value)
    return [int(b) for b in (value or [])]


class MIDIExporter:
    def export(self, midi_data: Dict[str, Any]) -> bytes:
        midi_file = mido.MidiFile(
            type=midi_data.get("format", 1),
            ticks_per_beat=midi_data.get("division", 480),
            charset=EXPORT_CHARSET,
        )

        for track_data in midi_data.get("tracks", []):
            midi_file.tracks.append(self._convert_track(track_data))

        output = BytesIO()
        midi_file.save(file=output)
        return output.getvalue()

    def _convert_track(self, track_data: Dict[str, Any]) -> mido.MidiTrack:
        track = mido.MidiTrack()
        events = sorted(
            track_data.get("events", []),
            key=lambda e: (e.get("tick", 0) or 0, get_event_priority(e)),
        )

        # Delta times are relative to the last *written* message, so an event that is
        # skipped must not consume the time that elapsed before it.
        last_emitted_tick = 0
        for event_data in events:
            tick = max(0, int(event_data.get("tick", 0) or 0))
            msg = self._convert_event(event_data, tick - last_emitted_tick)
            if msg is None:
                continue
            track.append(msg)
            last_emitted_tick = tick

        return track

    def _convert_event(self, event_data: Dict[str, Any], delta: int) -> Optional[mido.Message]:
        event_type = event_data.get("type")
        meta_type = event_data.get("meta_type") or event_data.get("metaType")

        if meta_type and (event_type == "meta" or not event_type):
            event_type = meta_type
        event_type = EVENT_TYPE_ALIASES.get(event_type, event_type)

        data = event_data.get("data")
        if not isinstance(data, dict):
            data = {}

        try:
            match event_type:
                case "note_on":
                    return mido.Message(
                        "note_on",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        note=event_data.get("note", 60),
                        velocity=event_data.get("velocity", 64),
                    )
                case "note_off":
                    return mido.Message(
                        "note_off",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        note=event_data.get("note", 60),
                        velocity=event_data.get("velocity", 0),
                    )
                case "control_change":
                    return mido.Message(
                        "control_change",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        control=event_data.get("controller", 0),
                        value=event_data.get("value", 0),
                    )
                case "program_change":
                    return mido.Message(
                        "program_change",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        program=event_data.get("program", 0),
                    )
                case "pitchwheel":
                    return mido.Message(
                        "pitchwheel",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        pitch=event_data.get("value", 0),
                    )
                case "aftertouch":
                    return mido.Message(
                        "aftertouch",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        value=event_data.get("value", 0),
                    )
                case "polytouch":
                    return mido.Message(
                        "polytouch",
                        time=delta,
                        channel=event_data.get("channel", 0),
                        note=event_data.get("note", 60),
                        value=event_data.get("value", 0),
                    )
                case "sysex":
                    return mido.Message("sysex", time=delta, data=_as_data_bytes(data))
                case "set_tempo":
                    tempo = (
                        data.get("microseconds_per_quarter_note")
                        or data.get("microsecondsPerQuarterNote")
                        or data.get("microsecondsPerBeat")
                    )
                    if tempo is None and "bpm" in data:
                        try:
                            tempo = mido.bpm2tempo(float(data["bpm"]))
                        except (TypeError, ValueError):
                            tempo = None
                    tempo = tempo or 500000
                    return mido.MetaMessage("set_tempo", time=delta, tempo=int(tempo))
                case "time_signature":
                    return mido.MetaMessage(
                        "time_signature",
                        time=delta,
                        numerator=data.get("numerator", 4),
                        denominator=data.get("denominator", 4),
                        clocks_per_click=data.get("clocks_per_click", 24),
                        notated_32nd_notes_per_beat=data.get("notated_32nd_notes_per_beat", 8),
                    )
                case "key_signature":
                    return mido.MetaMessage("key_signature", time=delta, key=resolve_key_signature(data))
                case "track_name" | "instrument_name" | "device_name":
                    return mido.MetaMessage(
                        event_type, time=delta, name=data.get("name") or data.get("text") or ""
                    )
                case "text" | "lyrics" | "cue_point" | "marker" | "copyright":
                    return mido.MetaMessage(
                        event_type, time=delta, text=data.get("text") or data.get("name") or ""
                    )
                case "sequence_number":
                    return mido.MetaMessage("sequence_number", time=delta, number=int(data.get("number", 0)))
                case "midi_port":
                    return mido.MetaMessage("midi_port", time=delta, port=int(data.get("port", 0)))
                case "channel_prefix":
                    return mido.MetaMessage("channel_prefix", time=delta, channel=int(data.get("channel", 0)))
                case "smpte_offset":
                    return mido.MetaMessage(
                        "smpte_offset",
                        time=delta,
                        frame_rate=data.get("frame_rate", 24),
                        hours=data.get("hours", 0),
                        minutes=data.get("minutes", 0),
                        seconds=data.get("seconds", 0),
                        frames=data.get("frames", 0),
                        sub_frames=data.get("sub_frames", 0),
                    )
                case "sequencer_specific":
                    return mido.MetaMessage("sequencer_specific", time=delta, data=_as_data_bytes(data))
                case "end_of_track":
                    return mido.MetaMessage("end_of_track", time=delta)
                case _:
                    logger.warning(
                        "unsupported_event_skipped",
                        extra={"event_type": event_type, "tick": event_data.get("tick")},
                    )
                    return None
        except Exception as exc:
            logger.warning(
                "event_export_failed",
                extra={"event_type": event_type, "tick": event_data.get("tick"), "error": str(exc)},
            )
            return None


exporter_service = MIDIExporter()


def export_to_smf(midi_data: Dict[str, Any]) -> bytes:
    return exporter_service.export(midi_data)
