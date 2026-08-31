"""
Parser service responsible for converting MIDI binaries into structured JSON.
"""

from datetime import datetime, timezone
from io import BytesIO
from typing import Any, Dict

import mido

from backend.domain.text import decode_text_with_fallback

CHANNEL_EVENT_TYPES = frozenset(
    {"note_on", "note_off", "control_change", "program_change", "pitchwheel", "aftertouch", "polytouch"}
)


class MIDIParser:
    """
    Stateless parser service.
    """

    def parse(self, content: bytes, filename: str = "unknown.mid") -> Dict[str, Any]:
        midi = self._load_midi(content)
        metadata = self._build_metadata(content, filename)
        tracks = [self._parse_track(track, idx) for idx, track in enumerate(midi.tracks)]

        midi_data = {
            "format": midi.type,
            "division": midi.ticks_per_beat,
            "tracks": tracks,
            "metadata": metadata,
        }

        return {
            "midi_data": midi_data,
            "success": True,
            "message": "Parsed successfully",
        }

    def _load_midi(self, content: bytes) -> mido.MidiFile:
        try:
            return mido.MidiFile(file=BytesIO(content))
        except Exception as exc:
            raise ValueError(f"Invalid MIDI file: {exc}") from exc

    def _build_metadata(self, content: bytes, filename: str) -> Dict[str, Any]:
        return {
            "filename": filename,
            "file_size": len(content),
            "parsed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "is_normalized": False,
            "format_version": "SMF 1.0",
        }

    def _parse_track(self, track: mido.MidiTrack, index: int) -> Dict[str, Any]:
        events = []
        absolute_tick = 0
        channel_mask = 0
        track_name = None
        instrument_name = None
        program_number = None
        bank_msb = None
        bank_lsb = None

        for msg in track:
            absolute_tick += msg.time
            event = {
                "tick": absolute_tick,
                "delta_time": msg.time,
                "type": msg.type,
            }

            if msg.type in CHANNEL_EVENT_TYPES:
                event["channel"] = msg.channel
                channel_mask |= 1 << msg.channel

            if msg.type in ["note_on", "note_off"]:
                event.update({"note": msg.note, "velocity": msg.velocity})

            elif msg.type == "control_change":
                event.update({"controller": msg.control, "value": msg.value})
                if msg.control == 0:
                    bank_msb = msg.value
                elif msg.control == 32:
                    bank_lsb = msg.value

            elif msg.type == "program_change":
                event["program"] = msg.program
                if program_number is None:
                    program_number = msg.program

            elif msg.type == "pitchwheel":
                event["value"] = msg.pitch

            elif msg.type == "aftertouch":
                event["value"] = msg.value

            elif msg.type == "polytouch":
                event.update({"note": msg.note, "value": msg.value})

            elif msg.type == "sysex":
                event["data"] = {"bytes": list(msg.data)}

            elif msg.is_meta:
                event["meta_type"] = msg.type
                event["data"] = self._parse_meta_message(msg)

                if msg.type == "track_name":
                    track_name = event["data"].get("name")
                elif msg.type == "instrument_name":
                    instrument_name = event["data"].get("name")

            events.append(event)

        return {
            "index": index,
            "name": track_name,
            "events": events,
            "channel_mask": channel_mask,
            "instrument_name": instrument_name,
            "program_number": program_number,
            "bank_msb": bank_msb,
            "bank_lsb": bank_lsb,
        }

    def _parse_meta_message(self, msg: mido.MetaMessage) -> Dict[str, Any]:
        if msg.type in ("track_name", "instrument_name", "device_name"):
            return {"name": decode_text_with_fallback(msg.name)}
        if msg.type == "set_tempo":
            bpm = mido.tempo2bpm(msg.tempo)
            return {"microseconds_per_quarter_note": msg.tempo, "bpm": round(bpm, 2)}
        if msg.type == "time_signature":
            return {
                "numerator": msg.numerator,
                "denominator": msg.denominator,
                "clocks_per_click": msg.clocks_per_click,
                "notated_32nd_notes_per_beat": msg.notated_32nd_notes_per_beat,
            }
        if msg.type == "key_signature":
            # mido spells minor keys with a trailing "m" ("Am"); the wire format keeps
            # the tonic and the mode apart.
            is_minor = msg.key.endswith("m")
            return {"key": msg.key[:-1] if is_minor else msg.key, "mode": "minor" if is_minor else "major"}
        if msg.type == "end_of_track":
            return {}
        if msg.type == "sequence_number":
            return {"number": msg.number}
        if msg.type == "midi_port":
            return {"port": msg.port}
        if msg.type == "channel_prefix":
            return {"channel": msg.channel}
        if msg.type == "smpte_offset":
            return {
                "frame_rate": msg.frame_rate,
                "hours": msg.hours,
                "minutes": msg.minutes,
                "seconds": msg.seconds,
                "frames": msg.frames,
                "sub_frames": msg.sub_frames,
            }
        if msg.type == "sequencer_specific":
            return {"bytes": list(msg.data)}
        if hasattr(msg, "text"):
            return {"text": decode_text_with_fallback(msg.text)}
        return {}


parser_service = MIDIParser()


def parse_midi_file(content: bytes, filename: str = "unknown.mid") -> Dict[str, Any]:
    """
    Convenience wrapper for the default parser service.
    """

    return parser_service.parse(content, filename)
