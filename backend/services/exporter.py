"""
Exporter service for converting structured MIDI to SMF binaries.
"""

from io import BytesIO
from typing import Any, Dict, Optional

import mido


class MIDIExporter:
    def export(self, midi_data: Dict[str, Any]) -> bytes:
        midi_file = mido.MidiFile(
            type=midi_data.get("format", 1),
            ticks_per_beat=midi_data.get("division", 480),
        )

        for track_data in midi_data.get("tracks", []):
            midi_file.tracks.append(self._convert_track(track_data))

        output = BytesIO()
        midi_file.save(file=output)
        return output.getvalue()

    def _convert_track(self, track_data: Dict[str, Any]) -> mido.MidiTrack:
        track = mido.MidiTrack()
        events = sorted(track_data.get("events", []), key=lambda e: e["tick"])

        last_tick = 0
        for event_data in events:
            tick = event_data.get("tick", 0)
            delta = tick - last_tick
            last_tick = tick

            msg = self._convert_event(event_data, delta)
            if msg:
                track.append(msg)

        return track

    def _convert_event(self, event_data: Dict[str, Any], delta: int) -> Optional[mido.Message]:
        event_type = event_data.get("type")
        meta_type = event_data.get("meta_type") or event_data.get("metaType")

        if event_type == "meta" and meta_type:
            event_type = meta_type

        data = event_data.get("data", {})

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
                    key = data.get("key", "C")
                    return mido.MetaMessage("key_signature", time=delta, key=key)
                case "track_name" | "instrument_name":
                    return mido.MetaMessage(event_type, time=delta, name=data.get("name", ""))
                case "text" | "lyric" | "cue_point" | "marker":
                    return mido.MetaMessage(event_type, time=delta, text=data.get("text") or data.get("name") or "")
                case "end_of_track":
                    return mido.MetaMessage("end_of_track", time=delta)
                case _:
                    return None
        except Exception:
            return None


exporter_service = MIDIExporter()


def export_to_smf(midi_data: Dict[str, Any]) -> bytes:
    return exporter_service.export(midi_data)


