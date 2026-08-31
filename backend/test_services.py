"""
Unit tests for the parser / exporter / normalization rules / helpers.
"""

import json
import logging
import time
from io import BytesIO

import mido
import pytest
from fastapi import BackgroundTasks

from backend.app.logging import JsonFormatter
from backend.domain.rules.default_rules import FirstBeatAlignmentRule, MetaTrackSeparationRule
from backend.domain.text import decode_text_with_fallback
from backend.domain.utils import remove_redundant_events
from backend.models import NormalizationOptions
from backend.reports.statistics import build_performance_statistics
from backend.services.exporter import export_to_smf, resolve_key_signature
from backend.services.jobs import JobStore
from backend.services.normalizer import normalize_midi
from backend.services.parser import parse_midi_file
from backend.services.reporting import ReportBuilder
from backend.services.validator import validate_midi


def build_smf(tracks, midi_type=1, ticks_per_beat=480, charset="latin1") -> bytes:
    midi_file = mido.MidiFile(type=midi_type, ticks_per_beat=ticks_per_beat, charset=charset)
    for messages in tracks:
        track = mido.MidiTrack()
        track.extend(messages)
        midi_file.tracks.append(track)
    buffer = BytesIO()
    midi_file.save(file=buffer)
    return buffer.getvalue()


def absolute_messages(track):
    tick = 0
    result = []
    for msg in track:
        tick += msg.time
        result.append((tick, msg))
    return result


def export_track(events, index=0):
    midi_data = {
        "format": 1,
        "division": 480,
        "tracks": [{"index": index, "events": events, "channel_mask": 0}],
        "metadata": {},
    }
    # The exporter writes meta text as UTF-8; read it back the same way.
    return mido.MidiFile(file=BytesIO(export_to_smf(midi_data)), charset="utf-8").tracks[0]


def note(tick, kind, pitch=60, channel=0, velocity=64):
    return {"tick": tick, "delta_time": 0, "type": kind, "channel": channel, "note": pitch, "velocity": velocity}


# --- exporter -----------------------------------------------------------------


def test_skipped_events_do_not_swallow_delta_time(caplog):
    events = [
        note(0, "note_on"),
        {"tick": 200, "delta_time": 0, "type": "unknown_meta", "meta_type": "unknown_meta", "data": {}},
        note(480, "note_off", velocity=0),
    ]
    with caplog.at_level(logging.WARNING, logger="midi_player.services.exporter"):
        track = export_track(events)

    ticks = {msg.type: tick for tick, msg in absolute_messages(track)}
    assert ticks["note_on"] == 0
    assert ticks["note_off"] == 480

    skipped = [r for r in caplog.records if r.getMessage() == "unsupported_event_skipped"]
    assert len(skipped) == 1
    assert skipped[0].event_type == "unknown_meta"
    assert skipped[0].tick == 200


def test_lyrics_are_exported_under_either_spelling():
    events = [
        {"tick": 0, "delta_time": 0, "type": "lyric", "meta_type": "lyric", "data": {"text": "la"}},
        {"tick": 480, "delta_time": 0, "type": "meta", "meta_type": "lyrics", "data": {"text": "ら"}},
    ]
    track = export_track(events)
    lyrics = [(tick, msg.text) for tick, msg in absolute_messages(track) if msg.type == "lyrics"]
    assert lyrics == [(0, "la"), (480, "ら")]


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        ({"key": "A", "mode": "minor"}, "Am"),
        ({"key": "A", "mode": "major"}, "A"),
        ({"key": "Am"}, "Am"),
        ({"key": "Am", "mode": "major"}, "A"),
        ({"key": "F#/Gb", "mode": "major"}, "F#"),
        ({"key": "D#m/Ebm", "mode": "minor"}, "D#m"),
        ({"key": "B♭", "mode": "minor"}, "Bbm"),
        ({"key": "Cb", "mode": "major"}, "Cb"),
        ({"key": -3, "scale": 1}, "Cm"),
        ({"key": 2, "mode": "major"}, "D"),
        ({}, "C"),
    ],
)
def test_resolve_key_signature(data, expected):
    assert resolve_key_signature(data) == expected


def test_invalid_key_signature_falls_back_with_warning(caplog):
    with caplog.at_level(logging.WARNING, logger="midi_player.services.exporter"):
        assert resolve_key_signature({"key": "H", "mode": "major"}) == "C"
    assert any(r.getMessage() == "invalid_key_signature" for r in caplog.records)


def test_minor_key_signature_round_trip():
    events = [{"tick": 0, "delta_time": 0, "type": "key_signature", "meta_type": "key_signature", "data": {"key": "A", "mode": "minor"}}]
    track = export_track(events)
    keys = [msg.key for _, msg in absolute_messages(track) if msg.type == "key_signature"]
    assert keys == ["Am"]

    parsed = parse_midi_file(build_smf([[mido.MetaMessage("key_signature", key="Am")]]))
    assert parsed["midi_data"]["tracks"][0]["events"][0]["data"] == {"key": "A", "mode": "minor"}


def test_extended_event_classes_survive_parse_export_round_trip():
    original = [
        mido.MetaMessage("sequence_number", number=3),
        mido.MetaMessage("copyright", text="(c) 2026"),
        mido.MetaMessage("smpte_offset", frame_rate=25, hours=1, minutes=2, seconds=3, frames=4, sub_frames=5),
        mido.MetaMessage("midi_port", port=1),
        mido.MetaMessage("channel_prefix", channel=2),
        mido.MetaMessage("sequencer_specific", data=[1, 2, 3]),
        mido.MetaMessage("key_signature", key="Cb"),
        mido.MetaMessage("lyrics", text="la"),
        mido.MetaMessage("device_name", name="Synth"),
        mido.Message("sysex", data=[0x7E, 0x7F, 0x09, 0x01], time=10),
        mido.Message("aftertouch", channel=3, value=77, time=10),
        mido.Message("polytouch", channel=3, note=64, value=99, time=10),
        mido.Message("note_on", channel=3, note=64, velocity=90, time=10),
        mido.Message("note_off", channel=3, note=64, velocity=0, time=480),
        mido.MetaMessage("end_of_track", time=0),
    ]
    parsed = parse_midi_file(build_smf([original]))
    exported = mido.MidiFile(file=BytesIO(export_to_smf(parsed["midi_data"])))

    def canonical(track):
        def plain(value):
            return list(value) if isinstance(value, tuple) else value

        return [
            (tick, msg.type, {k: plain(v) for k, v in msg.dict().items() if k not in ("time", "type")})
            for tick, msg in absolute_messages(track)
        ]

    expected_track = mido.MidiTrack()
    expected_track.extend(original)
    assert canonical(exported.tracks[0]) == canonical(expected_track)
    assert parsed["midi_data"]["tracks"][0]["channel_mask"] == 1 << 3


def test_export_writes_unicode_meta_text_that_reimports():
    events = [{"tick": 0, "delta_time": 0, "type": "track_name", "meta_type": "track_name", "data": {"name": "ピアノ"}}]
    binary = export_to_smf({"format": 1, "division": 480, "tracks": [{"index": 0, "events": events}], "metadata": {}})
    assert parse_midi_file(binary)["midi_data"]["tracks"][0]["name"] == "ピアノ"


# --- text decoding ------------------------------------------------------------


def test_decode_text_with_fallback():
    sjis_as_latin1 = "ピアノ".encode("shift_jis").decode("latin-1")
    utf8_as_latin1 = "ピアノ".encode("utf-8").decode("latin-1")
    cp932_as_latin1 = "①ピアノ".encode("cp932").decode("latin-1")

    assert decode_text_with_fallback(sjis_as_latin1) == "ピアノ"
    assert decode_text_with_fallback(utf8_as_latin1) == "ピアノ"
    assert decode_text_with_fallback(cp932_as_latin1) == "①ピアノ"
    assert decode_text_with_fallback("ピアノ".encode("shift_jis")) == "ピアノ"
    assert decode_text_with_fallback("Piano") == "Piano"
    assert decode_text_with_fallback("ピアノ") == "ピアノ"
    assert decode_text_with_fallback("Caf\xe9 ") == "Café "
    assert decode_text_with_fallback("") == ""
    assert decode_text_with_fallback(None) == ""


def test_parser_recovers_shift_jis_track_names():
    sjis_name = "ピアノ".encode("shift_jis").decode("latin-1")
    parsed = parse_midi_file(build_smf([[mido.MetaMessage("track_name", name=sjis_name), mido.MetaMessage("marker", text=sjis_name)]]))
    track = parsed["midi_data"]["tracks"][0]
    assert track["name"] == "ピアノ"
    assert track["events"][1]["data"]["text"] == "ピアノ"


# --- normalization rules ------------------------------------------------------


def test_first_beat_alignment_keeps_preceding_meta_in_force():
    midi_data = {
        "format": 1,
        "division": 480,
        "tracks": [
            {
                "index": 0,
                "events": [
                    {"tick": 0, "delta_time": 0, "type": "time_signature", "meta_type": "time_signature", "data": {"numerator": 3, "denominator": 4}},
                    {"tick": 300, "delta_time": 0, "type": "set_tempo", "meta_type": "set_tempo", "data": {"bpm": 90}},
                    {"tick": 700, "delta_time": 0, "type": "set_tempo", "meta_type": "set_tempo", "data": {"bpm": 100}},
                ],
            },
            {
                "index": 1,
                "events": [
                    {"tick": 100, "delta_time": 0, "type": "program_change", "channel": 0, "program": 1},
                    note(480, "note_on"),
                    note(960, "note_off", velocity=0),
                ],
            },
        ],
    }
    FirstBeatAlignmentRule().apply(midi_data, {}, ReportBuilder(midi_data))

    meta_ticks = [(e["type"], e["tick"]) for e in midi_data["tracks"][0]["events"]]
    assert meta_ticks == [("time_signature", 0), ("set_tempo", 0), ("set_tempo", 220)]
    perf_ticks = [(e["type"], e["tick"]) for e in midi_data["tracks"][1]["events"]]
    assert perf_ticks == [("program_change", 0), ("note_on", 0), ("note_off", 480)]


def test_first_beat_alignment_is_opt_in():
    assert FirstBeatAlignmentRule().should_apply({}) is False
    assert FirstBeatAlignmentRule().should_apply({"align_to_first_beat": True}) is True


def test_meta_track_separation_computes_channel_mask():
    midi_data = {
        "format": 0,
        "division": 480,
        "tracks": [
            {
                "index": 0,
                "channel_mask": (1 << 2) | (1 << 9),
                "events": [
                    {"tick": 0, "delta_time": 0, "type": "set_tempo", "meta_type": "set_tempo", "data": {"bpm": 120}},
                    note(0, "note_on", channel=2),
                    note(480, "note_off", channel=2, velocity=0),
                    note(0, "note_on", pitch=36, channel=9),
                    note(240, "note_off", pitch=36, channel=9, velocity=0),
                ],
            }
        ],
    }
    MetaTrackSeparationRule().apply(midi_data, {}, ReportBuilder(midi_data))

    assert midi_data["tracks"][0]["channel_mask"] == 0
    assert midi_data["tracks"][1]["channel_mask"] == (1 << 2) | (1 << 9)
    assert len(midi_data["tracks"][1]["events"]) == 4


def test_meta_track_separation_merges_mask_into_existing_track():
    midi_data = {
        "format": 1,
        "division": 480,
        "tracks": [
            {"index": 0, "channel_mask": 1, "events": [note(0, "note_on", channel=0), note(480, "note_off", channel=0, velocity=0)]},
            {"index": 1, "channel_mask": 1 << 5, "events": [note(0, "note_on", channel=5)]},
        ],
    }
    MetaTrackSeparationRule().apply(midi_data, {}, ReportBuilder(midi_data))
    assert midi_data["tracks"][1]["channel_mask"] == (1 << 5) | 1
    assert len(midi_data["tracks"][1]["events"]) == 3


def cc(tick, controller, value, channel=0):
    return {"tick": tick, "delta_time": 0, "type": "control_change", "channel": channel, "controller": controller, "value": value}


def test_remove_redundant_events_keeps_rpn_data_entry_and_mode_messages():
    events = [
        cc(0, 101, 0), cc(0, 100, 0), cc(0, 6, 2),  # pitch-bend range = 2
        cc(10, 101, 0), cc(10, 100, 1), cc(10, 6, 2),  # fine tuning = 2 (same value, different parameter)
        cc(20, 7, 100), cc(30, 7, 100),  # genuinely redundant volume
        cc(40, 123, 0), cc(50, 123, 0),  # all notes off, twice on purpose
    ]
    kept = remove_redundant_events(events)
    kept_pairs = [(e["controller"], e["tick"]) for e in kept]
    assert (6, 10) in kept_pairs
    assert (7, 30) not in kept_pairs
    assert (123, 50) in kept_pairs
    # Dropped: the repeated volume, and the repeated RPN MSB select (still 0).
    assert (101, 10) not in kept_pairs
    assert len(kept) == len(events) - 2


# --- options model --------------------------------------------------------------


def test_normalization_options_accept_both_spellings():
    camel = NormalizationOptions.model_validate({"convertToFormat1": False, "targetPPQN": 960, "alignToFirstBeat": True})
    assert camel.convert_to_format1 is False
    assert camel.target_ppqn == 960
    assert camel.align_to_first_beat is True

    snake = NormalizationOptions.model_validate({"convert_to_format1": False, "target_ppqn": 960})
    assert snake.convert_to_format1 is False
    assert snake.target_ppqn == 960

    dumped = NormalizationOptions().model_dump()
    assert dumped["align_to_first_beat"] is False
    assert "convert_to_format1" in dumped and "convertToFormat1" not in dumped


def test_normalize_midi_uses_dumped_options():
    midi_data = {
        "format": 0,
        "division": 480,
        "tracks": [{"index": 0, "events": [note(960, "note_on"), note(1440, "note_off", velocity=0)]}],
        "metadata": {"filename": "x.mid"},
    }
    kept = normalize_midi(midi_data, NormalizationOptions.model_validate({"convertToFormat1": False}).model_dump())
    assert kept["midi_data"]["format"] == 0
    first_note = next(e for e in kept["midi_data"]["tracks"][1]["events"] if e["type"] == "note_on")
    assert first_note["tick"] == 960

    aligned = normalize_midi(midi_data, NormalizationOptions.model_validate({"alignToFirstBeat": True}).model_dump())
    first_note = next(e for e in aligned["midi_data"]["tracks"][1]["events"] if e["type"] == "note_on")
    assert first_note["tick"] == 0


# --- validator / statistics -----------------------------------------------------


def test_validator_and_normalizer_agree_on_initial_meta():
    midi_data = {
        "format": 1,
        "division": 480,
        "tracks": [
            {"index": 0, "events": [
                {"tick": 0, "delta_time": 0, "type": "set_tempo", "data": {"bpm": 120}},
                {"tick": 0, "delta_time": 0, "type": "time_signature", "data": {"numerator": 4, "denominator": 4}},
                {"tick": 0, "delta_time": 0, "type": "end_of_track"},
            ]},
        ],
        "metadata": {},
    }
    report = validate_midi(midi_data)["report"]
    assert report["recommendations"] == []
    assert normalize_midi(midi_data, {"add_missing_tempo": True, "add_missing_time_signature": True})["report"]["modifications"] == []


def test_statistics_include_single_track_files():
    single = {"tracks": [{"index": 0, "channel_mask": 1, "events": [note(0, "note_on"), note(480, "note_off", velocity=0)]}]}
    stats = build_performance_statistics(single)
    assert stats["total_tracks"] == 1
    assert stats["total_events"] == 2
    assert stats["duration"] == 480
    assert stats["channel_usage"][0] == 1

    multi = {"tracks": [{"index": 0, "events": [{"tick": 0, "delta_time": 0, "type": "set_tempo", "meta_type": "set_tempo"}]}, single["tracks"][0]]}
    assert build_performance_statistics(multi)["total_events"] == 2


# --- jobs / logging -----------------------------------------------------------


def test_job_store_prunes_expired_jobs_on_get():
    store = JobStore()
    tasks = BackgroundTasks()
    job = store.enqueue("normalize", tasks, lambda: {"ok": True}, ttl_seconds=1)
    store._execute_job(job["id"], lambda: {"ok": True}, (), {}, None)

    fetched = store.get(job["id"])
    assert fetched is not None and fetched["status"] == "completed" and fetched["result"] == {"ok": True}

    store._update_job(job["id"], {"finished_at": time.time() - 10})
    assert store.get(job["id"]) is None
    assert store.list() == []


def test_json_formatter_emits_timestamp_and_extra_fields():
    record = logging.LogRecord("midi_player.test", logging.INFO, __file__, 1, "job_completed", (), None)
    record.job_id = "abc"
    record.duration_ms = 12.5
    payload = json.loads(JsonFormatter().format(record))

    assert payload["message"] == "job_completed"
    assert payload["job_id"] == "abc"
    assert payload["duration_ms"] == 12.5
    assert payload["timestamp"].endswith("Z")
    assert "levelno" not in payload
