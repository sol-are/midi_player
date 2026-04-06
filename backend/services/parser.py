"""
Parser service responsible for converting MIDI binaries into structured JSON.
"""

from datetime import datetime
from io import BytesIO
from typing import Any, Dict

import mido

from backend.domain.text import decode_text_with_fallback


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
            "parsed_at": datetime.utcnow().isoformat() + "Z",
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

            if msg.type in ["note_on", "note_off"]:
                event.update({"channel": msg.channel, "note": msg.note, "velocity": msg.velocity})
                channel_mask |= 1 << msg.channel

            elif msg.type == "control_change":
                event.update({"channel": msg.channel, "controller": msg.control, "value": msg.value})
                channel_mask |= 1 << msg.channel
                if msg.control == 0:
                    bank_msb = msg.value
                elif msg.control == 32:
                    bank_lsb = msg.value

            elif msg.type == "program_change":
                event.update({"channel": msg.channel, "program": msg.program})
                channel_mask |= 1 << msg.channel
                if program_number is None:
                    program_number = msg.program

            elif msg.type == "pitchwheel":
                event.update({"channel": msg.channel, "value": msg.pitch})
                channel_mask |= 1 << msg.channel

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
        if msg.type == "track_name" or msg.type == "instrument_name":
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
            return {"key": msg.key, "mode": "minor" if msg.key.endswith("m") else "major"}
        if msg.type == "end_of_track":
            return {}
        if hasattr(msg, "text"):
            return {"text": decode_text_with_fallback(msg.text)}
        return {}


parser_service = MIDIParser()


def parse_midi_file(content: bytes, filename: str = "unknown.mid") -> Dict[str, Any]:
    """
    Convenience wrapper for the default parser service.
    """

    return parser_service.parse(content, filename)


