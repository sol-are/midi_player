import { describe, expect, it } from "vitest"

import {
  extractNotes,
  findTimeSignature,
  getBpmFromEvent,
  getMaxTick,
  getTempoAtTick,
  getTrackByIndex,
  pairNoteEvents,
  rescaleTrackTicks,
  upsertTrack0MetaEvent,
} from "@/lib/midi-events"
import type { MIDIEvent, MIDIFile, MIDITrack } from "@/types/midi"

const noteOn = (tick: number, note: number, velocity = 100, channel = 0): MIDIEvent => ({
  tick,
  delta_time: 0,
  type: "note_on",
  channel,
  note,
  velocity,
})

const noteOff = (tick: number, note: number, channel = 0): MIDIEvent => ({
  tick,
  delta_time: 0,
  type: "note_off",
  channel,
  note,
  velocity: 0,
})

const track = (index: number, events: MIDIEvent[]): MIDITrack => ({
  index,
  events,
  channel_mask: 1,
})

const file = (tracks: MIDITrack[], division = 480): MIDIFile => ({
  format: 1,
  division,
  tracks,
  metadata: {},
})

describe("pairNoteEvents", () => {
  it("note_on と note_off を突き合わせる", () => {
    const notes = pairNoteEvents([noteOn(0, 60), noteOff(480, 60)], 3)
    expect(notes).toEqual([
      { note: 60, velocity: 100, startTick: 0, endTick: 480, channel: 0, trackIndex: 3 },
    ])
  })

  it("velocity 0 の note_on は note_off として扱う", () => {
    const notes = pairNoteEvents([noteOn(0, 60), noteOn(240, 60, 0)], 1)
    expect(notes).toHaveLength(1)
    expect(notes[0].endTick).toBe(240)
  })

  it("対応する note_off が無い note_on は捨て、チャンネル違いは別ノートとして扱う", () => {
    const notes = pairNoteEvents(
      [noteOn(0, 60, 100, 0), noteOn(0, 60, 90, 1), noteOff(100, 60, 1)],
      1
    )
    expect(notes).toEqual([
      { note: 60, velocity: 90, startTick: 0, endTick: 100, channel: 1, trackIndex: 1 },
    ])
  })
})

describe("extractNotes", () => {
  it("trackIndex には配列位置ではなく track.index を使う", () => {
    const midi = file([track(0, []), track(5, [noteOn(0, 64), noteOff(10, 64)])])
    expect(extractNotes(midi).map((n) => n.trackIndex)).toEqual([5])
  })
})

describe("getMaxTick", () => {
  it("引数上限に触れずに大量イベントの最大 tick を求める", () => {
    const events: MIDIEvent[] = Array.from({ length: 200_000 }, (_, i) => noteOn(i, 60))
    expect(getMaxTick(file([track(1, events)]))).toBe(199_999)
  })

  it("イベントが無ければ 0", () => {
    expect(getMaxTick(file([]))).toBe(0)
    expect(getMaxTick(null)).toBe(0)
  })
})

describe("findTimeSignature", () => {
  it("バックエンドの形式（type にメタ名 + meta_type）を読める", () => {
    const midi = file([
      track(0, [
        {
          tick: 0,
          delta_time: 0,
          type: "time_signature",
          meta_type: "time_signature",
          data: { numerator: 3, denominator: 4 },
        },
      ]),
    ])
    expect(findTimeSignature(midi)).toEqual({ numerator: 3, denominator: 4 })
  })

  it("旧形式（type: meta + metaType）も読める", () => {
    const midi = file([
      track(0, [
        {
          tick: 0,
          delta_time: 0,
          type: "meta",
          metaType: "time_signature",
          data: { numerator: 6, denominator: 8 },
        } as MIDIEvent,
      ]),
    ])
    expect(findTimeSignature(midi)).toEqual({ numerator: 6, denominator: 8 })
  })

  it("無ければ 4/4", () => {
    expect(findTimeSignature(file([track(0, [])]))).toEqual({ numerator: 4, denominator: 4 })
  })
})

describe("tempo helpers", () => {
  const tempo = (tick: number, data: Record<string, number>): MIDIEvent => ({
    tick,
    delta_time: 0,
    type: "set_tempo",
    meta_type: "set_tempo",
    data,
  })

  it("bpm が無くても microseconds_per_quarter_note から BPM を求める", () => {
    expect(getBpmFromEvent(tempo(0, { microseconds_per_quarter_note: 500000 }))).toBe(120)
    expect(getBpmFromEvent(tempo(0, { bpm: 90 }))).toBe(90)
    expect(getBpmFromEvent(tempo(0, {}))).toBeNull()
  })

  it("指定 tick 時点のテンポを返す", () => {
    const midi = file([track(0, [tempo(0, { bpm: 120 }), tempo(960, { bpm: 90 })])])
    expect(getTempoAtTick(midi, 0)).toBe(120)
    expect(getTempoAtTick(midi, 959)).toBe(120)
    expect(getTempoAtTick(midi, 960)).toBe(90)
    expect(getTempoAtTick(file([]), 100)).toBe(120)
  })
})

describe("getTrackByIndex", () => {
  it("削除・並び替え後も track.index で引ける", () => {
    const midi = file([track(0, []), track(3, []), track(1, [])])
    expect(getTrackByIndex(midi, 1)?.index).toBe(1)
    expect(getTrackByIndex(midi, 2)).toBeUndefined()
    expect(getTrackByIndex(midi, null)).toBeUndefined()
  })
})

describe("rescaleTrackTicks", () => {
  it("PPQN 換算で tick と delta_time を付け直す", () => {
    const scaled = rescaleTrackTicks(track(1, [noteOn(0, 60), noteOff(960, 60)]), 0.5)
    expect(scaled.events.map((e) => e.tick)).toEqual([0, 480])
    expect(scaled.events.map((e) => e.delta_time)).toEqual([0, 480])
  })

  it("倍率 1 なら元のオブジェクトを返す", () => {
    const original = track(1, [noteOn(0, 60)])
    expect(rescaleTrackTicks(original, 1)).toBe(original)
  })
})

describe("upsertTrack0MetaEvent", () => {
  const tempoEvent = (bpm: number): MIDIEvent => ({
    tick: 0,
    delta_time: 0,
    type: "set_tempo",
    meta_type: "set_tempo",
    data: { bpm },
  })

  it("既存の tick 0 イベントを置き換え、元のデータは変更しない", () => {
    const midi = file([track(0, [tempoEvent(120), noteOn(0, 60)])])
    const updated = upsertTrack0MetaEvent(midi, "set_tempo", tempoEvent(90))

    expect(updated.tracks[0].events[0].data?.bpm).toBe(90)
    expect(midi.tracks[0].events[0].data?.bpm).toBe(120)
    expect(updated.tracks[0].events).not.toBe(midi.tracks[0].events)
  })

  it("無ければ先頭に追加する", () => {
    const midi = file([track(0, [noteOn(0, 60)])])
    const updated = upsertTrack0MetaEvent(midi, "set_tempo", tempoEvent(100))
    expect(updated.tracks[0].events).toHaveLength(2)
    expect(updated.tracks[0].events[0].type).toBe("set_tempo")
  })
})
