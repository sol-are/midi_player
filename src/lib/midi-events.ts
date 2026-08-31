/**
 * MIDI イベントの読み取り・加工ヘルパ
 *
 * バックエンドの出力形式（type にメタ名、meta_type にも同じ名前）を唯一の入口で解釈する。
 * 各コンポーネントが独自にフィールド名を判定していた重複をここに集約する。
 */

import type { MIDIEvent, MIDIFile, MIDITrack, TimeSignature } from "@/types/midi"

export interface NoteEvent {
  note: number
  velocity: number
  startTick: number
  endTick: number
  channel: number
  /** track.index（配列位置ではなく識別子） */
  trackIndex: number
}

// 旧形式（type: "meta" + metaType）のデータも念のため受け付ける
type LooseEvent = MIDIEvent & { metaType?: string }

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { numerator: 4, denominator: 4 }
export const DEFAULT_BPM = 120
export const DEFAULT_PPQN = 480

export function getMetaType(event: MIDIEvent): string | undefined {
  const e = event as LooseEvent
  return e.meta_type ?? e.metaType
}

export function isMetaEvent(event: MIDIEvent, metaType: string): boolean {
  return getMetaType(event) === metaType || event.type === metaType
}

export const isTempoEvent = (event: MIDIEvent): boolean => isMetaEvent(event, "set_tempo")
export const isTimeSignatureEvent = (event: MIDIEvent): boolean =>
  isMetaEvent(event, "time_signature")
export const isKeySignatureEvent = (event: MIDIEvent): boolean =>
  isMetaEvent(event, "key_signature")

export function isNoteOn(event: MIDIEvent): boolean {
  return event.type === "note_on" && (event.velocity ?? 0) > 0
}

export function isNoteOff(event: MIDIEvent): boolean {
  return event.type === "note_off" || (event.type === "note_on" && (event.velocity ?? 0) === 0)
}

/**
 * テンポイベントから BPM を得る。bpm / microseconds_per_quarter_note のどちらでも可。
 */
export function getBpmFromEvent(event: MIDIEvent): number | null {
  const data = (event.data ?? {}) as Record<string, unknown>
  if (typeof data.bpm === "number" && data.bpm > 0) {
    return data.bpm
  }
  const microseconds =
    data.microseconds_per_quarter_note ??
    data.microsecondsPerQuarterNote ??
    data.microsecondsPerBeat
  if (typeof microseconds === "number" && microseconds > 0) {
    return 60_000_000 / microseconds
  }
  return null
}

export function findFirstMetaEvent(
  track: MIDITrack | undefined | null,
  metaType: string
): MIDIEvent | undefined {
  return track?.events?.find((event) => isMetaEvent(event, metaType))
}

export function findFirstMetaEventInFile(
  midi: MIDIFile | null | undefined,
  metaType: string
): MIDIEvent | undefined {
  for (const track of midi?.tracks ?? []) {
    const found = findFirstMetaEvent(track, metaType)
    if (found) return found
  }
  return undefined
}

export function getTimeSignatureFromEvent(event: MIDIEvent | undefined): TimeSignature | null {
  const data = event?.data
  if (!data) return null
  const numerator = Number(data.numerator)
  const denominator = Number(data.denominator)
  if (
    !Number.isFinite(numerator) ||
    numerator <= 0 ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return null
  }
  return { numerator, denominator }
}

/** ファイル全体から最初の拍子記号を探す（無ければ 4/4） */
export function findTimeSignature(midi: MIDIFile | null | undefined): TimeSignature {
  for (const track of midi?.tracks ?? []) {
    for (const event of track.events ?? []) {
      if (!isTimeSignatureEvent(event)) continue
      const signature = getTimeSignatureFromEvent(event)
      if (signature) return signature
    }
  }
  return DEFAULT_TIME_SIGNATURE
}

interface TempoPoint {
  tick: number
  bpm: number
}

function collectTempoPoints(midi: MIDIFile | null | undefined): TempoPoint[] {
  const points: TempoPoint[] = []
  for (const track of midi?.tracks ?? []) {
    for (const event of track.events ?? []) {
      if (!isTempoEvent(event)) continue
      const bpm = getBpmFromEvent(event)
      if (bpm === null) continue
      points.push({ tick: Math.max(0, event.tick ?? 0), bpm })
    }
  }
  return points.sort((a, b) => a.tick - b.tick)
}

/** 曲頭のテンポ（無ければ 120） */
export function getInitialBpm(midi: MIDIFile | null | undefined): number {
  const points = collectTempoPoints(midi)
  return points.length > 0 ? points[0].bpm : DEFAULT_BPM
}

/** 指定 tick 時点で有効なテンポ */
export function getTempoAtTick(midi: MIDIFile | null | undefined, tick: number): number {
  const points = collectTempoPoints(midi)
  if (points.length === 0) return DEFAULT_BPM
  let current = points[0].bpm
  for (const point of points) {
    if (point.tick <= tick) {
      current = point.bpm
    } else {
      break
    }
  }
  return current
}

export function getTicksPerMeasure(ppqn: number, timeSignature: TimeSignature): number {
  return ppqn * timeSignature.numerator * (4 / timeSignature.denominator)
}

/** 全トラックの最大 tick（スプレッドを使わない単純走査） */
export function getMaxTick(midi: MIDIFile | null | undefined): number {
  let max = 0
  for (const track of midi?.tracks ?? []) {
    for (const event of track.events ?? []) {
      if (event.tick > max) max = event.tick
    }
  }
  return max
}

export function getTrackByIndex(
  midi: MIDIFile | null | undefined,
  index: number | null
): MIDITrack | undefined {
  if (index === null) return undefined
  return midi?.tracks?.find((track) => track.index === index)
}

/**
 * note_on / note_off を突き合わせて NoteEvent の配列にする。
 * 同一チャンネル・同一音の再トリガは後勝ち、対応する note_off の無い note_on は捨てる。
 */
export function pairNoteEvents(events: MIDIEvent[], trackIndex: number): NoteEvent[] {
  const active = new Map<string, MIDIEvent>()
  const notes: NoteEvent[] = []

  for (const event of events) {
    if (event.note === undefined) continue
    const key = `${event.channel ?? 0}-${event.note}`

    if (isNoteOn(event)) {
      active.set(key, event)
    } else if (isNoteOff(event)) {
      const noteOn = active.get(key)
      if (noteOn) {
        notes.push({
          note: noteOn.note as number,
          velocity: noteOn.velocity ?? 0,
          startTick: noteOn.tick,
          endTick: event.tick,
          channel: noteOn.channel ?? 0,
          trackIndex,
        })
        active.delete(key)
      }
    }
  }

  return notes
}

/** 全トラックのノートを抽出する（trackIndex は track.index） */
export function extractNotes(midi: MIDIFile | null | undefined): NoteEvent[] {
  const notes: NoteEvent[] = []
  midi?.tracks?.forEach((track, position) => {
    notes.push(...pairNoteEvents(track.events ?? [], track.index ?? position))
  })
  return notes
}

/** tick 順にソートし delta_time を付け直したコピーを返す */
export function recomputeDeltaTimes(events: MIDIEvent[]): MIDIEvent[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick)
  let previousTick = 0
  return sorted.map((event) => {
    const next = { ...event, delta_time: event.tick - previousTick }
    previousTick = event.tick
    return next
  })
}

/** PPQN の異なるファイルを取り込むときに tick を換算する */
export function rescaleTrackTicks(track: MIDITrack, factor: number): MIDITrack {
  if (factor === 1) return track
  const events = track.events.map((event) => ({ ...event, tick: Math.round(event.tick * factor) }))
  return { ...track, events: recomputeDeltaTimes(events) }
}

/**
 * Track 0 の tick 0 にあるメタイベントを置き換える（無ければ先頭に追加）。
 * 元のデータは変更せず新しい MIDIFile を返す。
 */
export function upsertTrack0MetaEvent(
  midi: MIDIFile,
  metaType: string,
  event: MIDIEvent
): MIDIFile {
  const [track0, ...rest] = midi.tracks
  if (!track0) return midi

  const events = [...track0.events]
  const existingIndex = events.findIndex((e) => isMetaEvent(e, metaType) && e.tick === 0)
  if (existingIndex >= 0) {
    events[existingIndex] = event
  } else {
    events.unshift(event)
  }

  return { ...midi, tracks: [{ ...track0, events }, ...rest] }
}
