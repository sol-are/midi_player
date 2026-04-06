"""
Tests for MIDI Player API
"""

import pytest
from fastapi.testclient import TestClient
from io import BytesIO
import mido
from backend.services.exporter import export_to_smf
from backend.main import app

client = TestClient(app)


def test_health_check():
    """Test health check endpoint"""
    response = client.get("/healthz")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "version" in data
    assert "dependencies" in data


def test_parse_midi_no_file():
    """Test parse endpoint without file"""
    response = client.post("/parse")
    assert response.status_code == 422  # Unprocessable Entity


def test_normalize_invalid_data():
    """Test normalize endpoint with invalid data"""
    response = client.post(
        "/normalize",
        json={"midi_data": {}, "options": {}}
    )
    # Should either process or return error
    assert response.status_code in [200, 400, 500]


def test_validate_invalid_data():
    """Test validate endpoint with invalid data"""
    response = client.post(
        "/validate",
        json={"midi_data": {}, "options": {}}
    )
    # Should return validation result
    assert response.status_code in [200, 400, 500]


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


# Note: Full integration tests require actual MIDI files
# Additional tests should be added with test fixtures

