/**
 * MIDI Playback Engine with Tone.js
 * 高精度・高パフォーマンス再生システム（Tone.Transport + Tone.Part）
 */

import * as Tone from "tone"
import type { MIDIFile } from "@/types/midi"
import {
  DEFAULT_BPM,
  DEFAULT_PPQN,
  DEFAULT_TIME_SIGNATURE,
  extractNotes,
  findTimeSignature,
  getBpmFromEvent,
  isTempoEvent,
  type NoteEvent,
} from "@/lib/midi-events"

export type { NoteEvent } from "@/lib/midi-events"

interface TempoEventInfo {
  tick: number
  bpm: number
}

interface TempoSegment {
  startTick: number
  endTick: number
  startSeconds: number
  endSeconds: number
  bpm: number
  secondsPerTick: number
}

export interface PlaybackState {
  isPlaying: boolean
  isPaused: boolean
  currentTick: number
  tempo: number // BPM
  timeSignature: { numerator: number; denominator: number }
}

export type TickCallback = (tick: number) => void
export type NoteCallback = (note: NoteEvent) => void

export class MIDIPlaybackEngine {
  private synth: Tone.PolySynth
  private notes: NoteEvent[] = []
  private tempo: number = DEFAULT_BPM
  private ppqn: number = DEFAULT_PPQN
  private tempoSegments: TempoSegment[] = []
  private timeSignature = { ...DEFAULT_TIME_SIGNATURE }
  private currentTick: number = 0
  private isPlaying: boolean = false
  private isPaused: boolean = false
  private needsReschedule: boolean = false
  private animationFrameId: number | null = null
  private part: Tone.Part | null = null
  private onTickUpdate?: TickCallback
  private onNoteOn?: NoteCallback
  private onNoteOff?: NoteCallback
  private tickUpdateInterval: number = 1000 / 60 // 60fps（バーと音の完全同期のため）
  private playbackSpeed: number = 1

  constructor() {
    // PolySynthを初期化（最大同時発音数64、軽量設定）
    const polySynth = new Tone.PolySynth(Tone.Synth, {
      volume: -6,
      oscillator: {
        type: "sine",
      },
      envelope: {
        attack: 0.002,
        decay: 0.08,
        sustain: 0.3,
        release: 0.4,
      },
    })

    ;(polySynth as Tone.PolySynth & { maxPolyphony?: number }).maxPolyphony = 64
    this.synth = polySynth.toDestination()
  }

  /**
   * MIDIデータとノートリストをロード
   */
  loadMIDIData(midiData: MIDIFile, notes: NoteEvent[]): void {
    this.notes = notes
    this.ppqn = midiData.division || DEFAULT_PPQN
    this.buildTempoMap(midiData)
    this.tempo = this.getTempoAtTick(0)
    this.timeSignature = findTimeSignature(midiData)

    Tone.getTransport().bpm.value = this.tempo
    Tone.getTransport().timeSignature = [this.timeSignature.numerator, this.timeSignature.denominator]
  }

  /**
   * 全トラックのノートを抽出してロード
   */
  loadMIDI(midiData: MIDIFile): void {
    this.loadMIDIData(midiData, extractNotes(midiData))
  }

  /**
   * コールバックを設定
   */
  setCallbacks(onTick: TickCallback, onNoteOn: NoteCallback, onNoteOff: NoteCallback): void {
    this.onTickUpdate = onTick
    this.onNoteOn = onNoteOn
    this.onNoteOff = onNoteOff
  }

  /**
   * 再生を開始（Tone.Transport + Tone.Part 高精度版）
   */
  async play(startTick: number = 0): Promise<void> {
    if (Tone.getContext().state !== "running") {
      await Tone.start()
    }

    const transport = Tone.getTransport()

    // 一時停止からの再開（再生速度が変わっていなければスケジュールを使い回す）
    if (this.isPaused && this.part && !this.needsReschedule) {
      this.isPlaying = true
      this.isPaused = false
      transport.start()
      this.startTickUpdateLoop()
      return
    }

    if (this.part) {
      this.part.dispose()
      this.part = null
    }

    this.isPlaying = true
    this.isPaused = false
    this.needsReschedule = false
    this.currentTick = startTick

    const tempoAtStart = this.getTempoAtTick(startTick)
    transport.bpm.value = tempoAtStart * this.playbackSpeed

    // startTick に対応する Transport 時刻
    const startTime = this.ticksToSeconds(startTick)
    transport.seconds = startTime

    // Part のイベント時刻は Part の開始時刻からの相対値
    const events: Array<[number, NoteEvent]> = []
    for (const note of this.notes) {
      if (note.startTick >= startTick) {
        events.push([this.ticksToSeconds(note.startTick) - startTime, note])
      }
    }

    this.part = new Tone.Part((time, note: NoteEvent) => {
      const freq = Tone.Frequency(note.note, "midi").toFrequency()
      const velocity = note.velocity / 127
      const duration = Math.max(this.ticksToSeconds(note.endTick) - this.ticksToSeconds(note.startTick), 0.0001)

      this.synth.triggerAttackRelease(freq, duration, time, velocity)

      Tone.Draw.schedule(() => {
        this.onNoteOn?.(note)
      }, time)

      Tone.Draw.schedule(() => {
        this.onNoteOff?.(note)
      }, time + duration)
    }, events)

    // Part を startTime に置くことで相対時刻が絶対時刻と一致する（0 に置くと途中再生がずれる）
    this.part.start(startTime)
    transport.start()

    this.startTickUpdateLoop()
  }

  /**
   * 一時停止
   */
  pause(): void {
    if (!this.isPlaying) return

    this.isPlaying = false
    this.isPaused = true

    Tone.getTransport().pause()
    this.stopTickUpdateLoop()
  }

  /**
   * 停止
   */
  stop(): void {
    this.isPlaying = false
    this.isPaused = false
    this.needsReschedule = false
    this.currentTick = 0

    const transport = Tone.getTransport()

    this.stopTickUpdateLoop()

    if (this.part) {
      this.part.stop(0)
      this.part.cancel(0)
    }

    transport.stop()
    transport.cancel(0)
    transport.seconds = 0

    this.synth.releaseAll()
  }

  /**
   * 破棄
   */
  dispose(): void {
    this.stop()
    if (this.part) {
      this.part.dispose()
      this.part = null
    }
    this.synth.dispose()
  }

  /**
   * 現在の状態を取得
   */
  getState(): PlaybackState {
    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      currentTick: this.currentTick,
      tempo: this.tempo,
      timeSignature: this.timeSignature,
    }
  }

  getNotes(): NoteEvent[] {
    return this.notes
  }

  getTempoAtTick(tick: number): number {
    if (this.tempoSegments.length === 0) {
      return this.tempo
    }

    const targetTick = Math.max(0, tick)
    for (let i = this.tempoSegments.length - 1; i >= 0; i--) {
      const segment = this.tempoSegments[i]
      if (targetTick >= segment.startTick) {
        return segment.bpm
      }
    }

    return this.tempoSegments[0].bpm
  }

  getPPQN(): number {
    return this.ppqn
  }

  /**
   * 基準テンポ（曲頭）を取得
   */
  getBaseTempo(): number {
    if (this.tempoSegments.length > 0) {
      return this.tempoSegments[0].bpm
    }
    return this.tempo
  }

  /**
   * 再生速度を設定（BPMを倍率で変更）
   * 再生中ならスケジュールを現在位置から組み直す（Transport 時刻の換算がずれないように）
   */
  setPlaybackSpeed(speed: number): void {
    const normalized = Number.isFinite(speed) && speed > 0 ? speed : 1
    if (normalized === this.playbackSpeed) return

    this.playbackSpeed = normalized

    if (this.isPlaying) {
      void this.play(this.currentTick)
      return
    }

    if (this.isPaused) {
      this.needsReschedule = true
    }
    Tone.getTransport().bpm.value = this.getTempoAtTick(this.currentTick) * this.playbackSpeed
  }

  private buildTempoMap(midiData: MIDIFile): void {
    const tempoEvents = this.collectTempoEvents(midiData)

    if (tempoEvents.length === 0) {
      this.tempo = DEFAULT_BPM
      this.tempoSegments = [
        {
          startTick: 0,
          endTick: Infinity,
          startSeconds: 0,
          endSeconds: Infinity,
          bpm: this.tempo,
          secondsPerTick: 60 / (this.tempo * this.ppqn),
        },
      ]
      return
    }

    tempoEvents.sort((a, b) => a.tick - b.tick)

    const deduped: TempoEventInfo[] = []
    for (const event of tempoEvents) {
      const last = deduped[deduped.length - 1]
      if (last && last.tick === event.tick) {
        deduped[deduped.length - 1] = event
      } else {
        deduped.push(event)
      }
    }

    if (deduped[0].tick > 0) {
      deduped.unshift({ tick: 0, bpm: deduped[0].bpm })
    } else {
      deduped[0].tick = 0
    }

    const segments: TempoSegment[] = []
    let currentSeconds = 0
    for (let i = 0; i < deduped.length; i++) {
      const current = deduped[i]
      const next = deduped[i + 1]
      const startTick = Math.max(0, current.tick)
      const nextTick = next ? Math.max(startTick, next.tick) : Infinity
      const secondsPerTick = 60 / (current.bpm * this.ppqn)
      const durationTicks = nextTick === Infinity ? Infinity : nextTick - startTick
      const endSeconds =
        durationTicks === Infinity ? Infinity : currentSeconds + durationTicks * secondsPerTick

      segments.push({
        startTick,
        endTick: nextTick,
        startSeconds: currentSeconds,
        endSeconds,
        bpm: current.bpm,
        secondsPerTick,
      })

      if (endSeconds !== Infinity) {
        currentSeconds = endSeconds
      }
    }

    this.tempoSegments = segments
    this.tempo = deduped[0].bpm
  }

  private collectTempoEvents(midiData: MIDIFile): TempoEventInfo[] {
    const result: TempoEventInfo[] = []

    for (const track of midiData.tracks || []) {
      for (const event of track.events || []) {
        if (!isTempoEvent(event)) continue
        const bpm = getBpmFromEvent(event)
        if (!bpm) continue
        result.push({ tick: Math.max(0, event.tick ?? 0), bpm })
      }
    }

    return result
  }

  private computeBaseSecondsForTick(ticks: number): number {
    if (this.tempoSegments.length === 0) {
      return Math.max(0, ticks) * (60 / (this.tempo * this.ppqn))
    }

    const clampedTick = Math.max(0, ticks)
    for (let i = this.tempoSegments.length - 1; i >= 0; i--) {
      const segment = this.tempoSegments[i]
      if (clampedTick >= segment.startTick) {
        return segment.startSeconds + (clampedTick - segment.startTick) * segment.secondsPerTick
      }
    }

    return clampedTick * (60 / (this.tempo * this.ppqn))
  }

  private computeTickFromBaseSeconds(seconds: number): number {
    if (this.tempoSegments.length === 0) {
      return seconds * ((this.tempo / 60) * this.ppqn)
    }

    const clampedSeconds = Math.max(0, seconds)
    for (const segment of this.tempoSegments) {
      if (segment.endSeconds === Infinity || clampedSeconds < segment.endSeconds) {
        return segment.startTick + (clampedSeconds - segment.startSeconds) / segment.secondsPerTick
      }
    }

    const lastSegment = this.tempoSegments[this.tempoSegments.length - 1]
    if (lastSegment.endSeconds === Infinity) {
      return lastSegment.startTick + (clampedSeconds - lastSegment.startSeconds) / lastSegment.secondsPerTick
    }

    return lastSegment.endTick
  }

  /**
   * tick更新ループ（60fpsで高精度更新）
   */
  private startTickUpdateLoop(): void {
    this.stopTickUpdateLoop()
    let lastUpdateTime = performance.now()

    const loop = (currentTime: number) => {
      if (!this.isPlaying) return

      if (currentTime - lastUpdateTime < this.tickUpdateInterval) {
        this.animationFrameId = requestAnimationFrame(loop)
        return
      }
      lastUpdateTime = currentTime

      // Transport時刻からtickを計算（Transport.secondsは絶対時刻）
      this.currentTick = this.secondsToTicks(Tone.getTransport().seconds)
      this.onTickUpdate?.(this.currentTick)

      this.animationFrameId = requestAnimationFrame(loop)
    }

    this.animationFrameId = requestAnimationFrame(loop)
  }

  private stopTickUpdateLoop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
  }

  private ticksToSeconds(ticks: number): number {
    return this.computeBaseSecondsForTick(ticks) / this.playbackSpeed
  }

  private secondsToTicks(seconds: number): number {
    return this.computeTickFromBaseSeconds(Math.max(0, seconds * this.playbackSpeed))
  }
}
