"""
API tests for the MIDI Player backend.
"""

from io import BytesIO
from urllib.parse import quote

import mido
from fastapi.testclient import TestClient

from backend.main import app
from backend.services.exporter import export_to_smf

client = TestClient(app)


def build_smf(tracks, midi_type=1, ticks_per_beat=480) -> bytes:
    midi_file = mido.MidiFile(type=midi_type, ticks_per_beat=ticks_per_beat)
    for messages in tracks:
        track = mido.MidiTrack()
        track.extend(messages)
        midi_file.tracks.append(track)
    buffer = BytesIO()
    midi_file.save(file=buffer)
    return buffer.getvalue()


def format0_file() -> bytes:
    return build_smf(
        [
            [
                mido.MetaMessage("track_name", name="Piano"),
                mido.MetaMessage("set_tempo", tempo=500000),
                mido.Message("note_on", channel=2, note=60, velocity=80, time=0),
                mido.Message("note_off", channel=2, note=60, velocity=0, time=480),
                mido.Message("note_on", channel=9, note=36, velocity=100, time=0),
                mido.Message("note_off", channel=9, note=36, velocity=0, time=240),
                mido.MetaMessage("end_of_track", time=0),
            ]
        ],
        midi_type=0,
    )


def parse_via_api(content: bytes, filename: str = "song.mid") -> dict:
    response = client.post("/parse", files={"file": (filename, content, "audio/midi")})
    assert response.status_code == 200, response.text
    return response.json()["midi_data"]


def test_health_check():
    response = client.get("/healthz")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "version" in data
    assert "dependencies" in data


def test_parse_midi_no_file():
    response = client.post("/parse")
    assert response.status_code == 422


def test_parse_rejects_non_midi_extension():
    response = client.post("/parse", files={"file": ("notes.txt", b"hello", "text/plain")})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_file"


def test_parse_returns_structured_json():
    midi_data = parse_via_api(format0_file(), filename="piano.mid")

    assert midi_data["format"] == 0
    assert midi_data["division"] == 480
    assert midi_data["metadata"]["filename"] == "piano.mid"
    assert midi_data["metadata"]["is_normalized"] is False

    track = midi_data["tracks"][0]
    assert track["name"] == "Piano"
    assert track["channel_mask"] == (1 << 2) | (1 << 9)
    assert [e["type"] for e in track["events"][:3]] == ["track_name", "set_tempo", "note_on"]
    assert track["events"][1]["meta_type"] == "set_tempo"
    assert track["events"][1]["data"]["bpm"] == 120.0


def test_normalize_real_file_with_camel_case_options():
    midi_data = parse_via_api(format0_file())
    response = client.post(
        "/normalize",
        json={"midi_data": midi_data, "options": {"convertToFormat1": True, "separateMetaTrack": True}},
    )
    assert response.status_code == 200, response.text
    body = response.json()

    normalized = body["midi_data"]
    assert normalized["format"] == 1
    assert normalized["metadata"]["is_normalized"] is True
    assert len(normalized["tracks"]) == 2
    assert all(e.get("meta_type") for e in normalized["tracks"][0]["events"])
    assert normalized["tracks"][0]["channel_mask"] == 0
    assert normalized["tracks"][1]["channel_mask"] == (1 << 2) | (1 << 9)

    report = body["report"]
    assert report["statistics"]["total_tracks"] == 1
    assert report["statistics"]["channel_usage"][2] == 1
    assert report["statistics"]["channel_usage"][9] == 1
    assert {m["rule"] for m in report["modifications"]} >= {"Format Conversion", "Meta Track Separation"}


def test_normalize_honors_disabled_camel_case_options():
    midi_data = parse_via_api(format0_file())
    response = client.post(
        "/normalize",
        json={"midi_data": midi_data, "options": {"convertToFormat1": False, "separateMetaTrack": False}},
    )
    assert response.status_code == 200, response.text
    normalized = response.json()["midi_data"]
    assert normalized["format"] == 0
    assert len(normalized["tracks"]) == 1


def test_normalize_does_not_shift_leading_silence_by_default():
    content = build_smf(
        [
            [
                mido.MetaMessage("set_tempo", tempo=500000),
                mido.Message("note_on", note=60, velocity=80, time=960),
                mido.Message("note_off", note=60, velocity=0, time=480),
                mido.MetaMessage("end_of_track", time=0),
            ]
        ],
        midi_type=0,
    )
    midi_data = parse_via_api(content)

    default = client.post("/normalize", json={"midi_data": midi_data, "options": {}}).json()["midi_data"]
    first_note = next(e for e in default["tracks"][1]["events"] if e["type"] == "note_on")
    assert first_note["tick"] == 960

    aligned = client.post(
        "/normalize", json={"midi_data": midi_data, "options": {"alignToFirstBeat": True}}
    ).json()["midi_data"]
    first_note = next(e for e in aligned["tracks"][1]["events"] if e["type"] == "note_on")
    assert first_note["tick"] == 0


def test_normalize_empty_data():
    response = client.post("/normalize", json={"midi_data": {}, "options": {}})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["midi_data"]["format"] == 1
    assert body["midi_data"]["tracks"] == []
    assert body["report"]["statistics"]["total_tracks"] == 0


def test_normalize_rejects_malformed_payload():
    response = client.post("/normalize", json={"midi_data": "not-an-object", "options": {}})
    assert response.status_code == 422


def test_validate_real_file():
    midi_data = parse_via_api(format0_file())
    response = client.post("/validate", json={"midi_data": midi_data, "options": {}})
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["is_valid"] is False  # Format 0 with performance events in track 0
    assert 0.0 <= body["compliance_score"] <= 1.0
    messages = {w["message"] for w in body["report"]["warnings"]}
    assert "File is Format 0, not Format 1" in messages
    assert body["report"]["statistics"]["total_events"] == 7


def test_validate_normalized_file_is_valid():
    midi_data = parse_via_api(format0_file())
    normalized = client.post("/normalize", json={"midi_data": midi_data, "options": {}}).json()["midi_data"]
    response = client.post("/validate", json={"midi_data": normalized, "options": {}})
    assert response.status_code == 200
    assert response.json()["is_valid"] is True


def test_validate_rejects_malformed_payload():
    response = client.post("/validate", json={"midi_data": [], "options": {}})
    assert response.status_code == 422


def test_export_japanese_filename():
    midi_data = parse_via_api(format0_file(), filename="曲名.mid")
    response = client.post("/export", json={"midi_data": midi_data, "options": {}})
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("audio/midi")

    disposition = response.headers["content-disposition"]
    assert f"filename*=UTF-8''{quote('曲名_normalized.mid', safe='')}" in disposition
    assert 'filename="___normalized.mid"' in disposition

    exported = mido.MidiFile(file=BytesIO(response.content))
    assert exported.type == 1
    assert len(exported.tracks) == 2


def test_export_ascii_filename():
    midi_data = parse_via_api(format0_file(), filename="song.mid")
    response = client.post("/export", json={"midi_data": midi_data, "options": {}})
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith('attachment; filename="song_normalized.mid"')


def test_async_normalize_job_roundtrip():
    midi_data = parse_via_api(format0_file())
    started = client.post("/normalize/async", json={"midi_data": midi_data, "options": {}})
    assert started.status_code == 200
    job_id = started.json()["job_id"]

    status = client.get(f"/jobs/{job_id}")
    assert status.status_code == 200
    body = status.json()
    assert body["status"] == "completed"
    assert body["result"]["midi_data"]["format"] == 1

    assert client.get("/jobs/does-not-exist").status_code == 404


def test_tempo_events_export_roundtrip():
    midi_data = {
        "format": 1,
        "division": 480,
        "tracks": [
            {
                "index": 0,
                "events": [
                    {
                        "tick": 0,
                        "delta_time": 0,
                        "type": "meta",
                        "meta_type": "set_tempo",
                        "data": {
                            "microseconds_per_quarter_note": 500000,
                            "bpm": 120.0,
                        },
                    },
                    {
                        "tick": 480,
                        "delta_time": 0,
                        "type": "meta",
                        "meta_type": "set_tempo",
                        "data": {
                            "microsecondsPerBeat": 400000,
                        },
                    },
                    {
                        "tick": 960,
                        "delta_time": 0,
                        "type": "meta",
                        "meta_type": "marker",
                        "data": {
                            "text": "Verse",
                        },
                    },
                    {
                        "tick": 960,
                        "delta_time": 0,
                        "type": "end_of_track",
                        "meta_type": "end_of_track",
                        "data": {},
                    },
                ],
                "channel_mask": 0,
            },
            {
                "index": 1,
                "events": [
                    {
                        "tick": 0,
                        "delta_time": 0,
                        "type": "note_on",
                        "channel": 0,
                        "note": 60,
                        "velocity": 64,
                    },
                    {
                        "tick": 480,
                        "delta_time": 0,
                        "type": "note_off",
                        "channel": 0,
                        "note": 60,
                        "velocity": 0,
                    },
                    {
                        "tick": 960,
                        "delta_time": 0,
                        "type": "end_of_track",
                        "meta_type": "end_of_track",
                        "data": {},
                    },
                ],
                "channel_mask": 1,
            },
        ],
        "metadata": {},
    }

    binary = export_to_smf(midi_data)
    midi_file = mido.MidiFile(file=BytesIO(binary))

    tempo_events = []
    marker_events = []

    absolute_tick = 0
    for msg in midi_file.tracks[0]:
        absolute_tick += msg.time
        if msg.type == "set_tempo":
            tempo_events.append((absolute_tick, msg.tempo))
        if msg.type == "marker":
            marker_events.append((absolute_tick, msg.text))

    assert tempo_events == [(0, 500000), (480, 400000)]
    assert marker_events == [(960, "Verse")]
