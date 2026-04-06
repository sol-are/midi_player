/**
 * MIDI Playback Engine with Tone.js
 * 高精度・高パフォーマンス再生システム（Tone.Transport + Tone.Part）
 */

import * as Tone from "tone"
import { MIDIFile, MIDITrack, MIDIEvent } from "@/types/midi"

type RawMIDIEvent = MIDIEvent & {
  metaType?: string
  meta_type?: string
  data?: Record<string, any>
}

const getEventType = (event: MIDIEvent): string => (event as RawMIDIEvent).type
const getMetaType = (event: MIDIEvent): string | undefined =>
  (event as RawMIDIEvent).metaType ?? (event as RawMIDIEvent).meta_type
const getEventData = <T = Record<string, any>>(event: MIDIEvent): T | undefined =>
  (event as RawMIDIEvent).data as T | undefined

export interface NoteEvent {
  note: number
  velocity: number
  startTick: number
  endTick: number
  channel: number
  trackIndex: number
}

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

export class MIDIPlaybackEngine {
  private synth: Tone.PolySynth
  private notes: NoteEvent[] = []
  private tempo: number = 120
  private ppqn: number = 480
  private tempoSegments: TempoSegment[] = []
  private timeSignature = { numerator: 4, denominator: 4 }
  private currentTick: number = 0
  private isPlaying: boolean = false
  private isPaused: boolean = false
  private animationFrameId: number | null = null
  private part: Tone.Part | null = null
  private onTickUpdate?: (tick: number) => void
  private onNoteOn?: (note: number, velocity: number, channel: number) => void
  private onNoteOff?: (note: number, channel: number) => void
  private lastTickUpdateTime: number = 0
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
   * MIDIデータをロード
   */
  loadMIDIData(midiData: MIDIFile, notes: NoteEvent[]): void {
    this.notes = notes
    this.ppqn = midiData.division || 480
    this.buildTempoMap(midiData)
    this.tempo = this.getTempoAtTick(0)

    // 拍子記号を取得
    for (const track of midiData.tracks || []) {
      for (const event of track.events) {
        const eventType = getEventType(event)
        const metaType = getMetaType(event)

        if (eventType === "time_signature" || metaType === "time_signature") {
          const data = getEventData(event)
          this.timeSignature = {
            numerator: data?.numerator ?? this.timeSignature.numerator,
            denominator: data?.denominator ?? this.timeSignature.denominator,
          }
          break
        }
      }
    }

    // Tone.Transportの設定
    Tone.getTransport().bpm.value = this.tempo
    Tone.getTransport().timeSignature = [this.timeSignature.numerator, this.timeSignature.denominator]
  }

  /**
   * コールバックを設定
   */
  setCallbacks(
    onTick: (tick: number) => void,
    onNoteOn: (note: number, velocity: number, channel: number) => void,
    onNoteOff: (note: number, channel: number) => void
  ): void {
    this.onTickUpdate = onTick
    this.onNoteOn = onNoteOn
    this.onNoteOff = onNoteOff
  }

  /**
   * 再生を開始（Tone.Transport + Tone.Part 高精度版）
   */
  async play(startTick: number = 0): Promise<void> {
    // Tone.jsのAudioContextを開始
    if (Tone.getContext().state !== "running") {
      await Tone.start()
    }

    const transport = Tone.getTransport()
    
    // 一時停止からの再開の場合
    if (this.isPaused && this.part) {
      this.isPlaying = true
      this.isPaused = false
      
      // Transportを再開（現在位置から）
      transport.start()
      
      // tick更新ループを再開
      this.startTickUpdateLoop()
      return
    }

    // 新規再生または停止からの再生
    // 既存のPartをクリア
    if (this.part) {
      this.part.dispose()
      this.part = null
    }

    this.isPlaying = true
    this.isPaused = false
    this.currentTick = startTick

    // Transportの設定
    const tempoAtStart = this.getTempoAtTick(startTick)
    transport.bpm.value = tempoAtStart * this.playbackSpeed
    
    // startTickに対応するTransport時刻を計算
    const startTime = this.ticksToSeconds(startTick)
    transport.seconds = startTime

    // Tone.Partを使った高精度スケジューリング
    const events: Array<[number, NoteEvent]> = []
    
    for (const note of this.notes) {
      if (note.startTick >= startTick) {
        const absoluteStart = this.ticksToSeconds(note.startTick)
        const time = absoluteStart - startTime
        events.push([time, note])
      }
    }

    // Partを作成してスケジュール
    this.part = new Tone.Part((time, note: NoteEvent) => {
      const freq = Tone.Frequency(note.note, "midi").toFrequency()
      const velocity = note.velocity / 127
      const noteStartSeconds = this.ticksToSeconds(note.startTick)
      const noteEndSeconds = this.ticksToSeconds(note.endTick)
      const duration = Math.max(noteEndSeconds - noteStartSeconds, 0.0001)

      // 音を鳴らす
      this.synth.triggerAttackRelease(freq, duration, time, velocity)

      // コールバック（Tone.Drawで正確なタイミングで実行）
      Tone.Draw.schedule(() => {
        this.onNoteOn?.(note.note, note.velocity, note.channel)
      }, time)
      
      // ノートオフのスケジュール
      Tone.Draw.schedule(() => {
        this.onNoteOff?.(note.note, note.channel)
      }, time + duration)
    }, events)

    this.part.start(0)
    transport.start()

    // tick更新ループ（30fpsに制限）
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

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
  }

  /**
   * 停止
   */
  stop(): void {
    this.isPlaying = false
    this.isPaused = false
    this.currentTick = 0
    
    const transport = Tone.getTransport()
    
    // アニメーションループを先に停止
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }

    // Partを停止
    if (this.part) {
      this.part.stop(0)
      this.part.cancel(0) // スケジュールされたイベントをキャンセル
    }

    // Transportを停止してリセット
    transport.stop()
    transport.cancel(0) // スケジュールされたイベントをクリア
    
    // 次のフレームで時刻をリセット（浮動小数点数の精度問題を回避）
    setTimeout(() => {
      transport.seconds = 0
    }, 0)

    // すべてのノートをオフ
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

  /**
   * ノートリストを取得
   */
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

  private buildTempoMap(midiData: MIDIFile): void {
    const tempoEvents = this.normalizeTempoEvents(midiData)

    if (tempoEvents.length === 0) {
      this.tempo = 120
      const secondsPerTick = 60 / (this.tempo * this.ppqn)
      this.tempoSegments = [
        {
          startTick: 0,
          endTick: Infinity,
          startSeconds: 0,
          endSeconds: Infinity,
          bpm: this.tempo,
          secondsPerTick,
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

  private normalizeTempoEvents(midiData: MIDIFile): TempoEventInfo[] {
    const result: TempoEventInfo[] = []
    const tracks = midiData.tracks || []

    for (const track of tracks) {
      for (const event of track.events || []) {
        const eventType = getEventType(event)
        const metaType = getMetaType(event)
        const isTempoEvent = eventType === "set_tempo" || metaType === "set_tempo"

        if (!isTempoEvent) continue

        const bpm = this.resolveBpmFromEvent(event)
        if (!bpm) continue

        const tick = Math.max(0, event.tick ?? 0)
        result.push({ tick, bpm })
      }
    }

    return result
  }

  private resolveBpmFromEvent(event: MIDIEvent): number | null {
    const data = getEventData(event) || {}
    const microseconds =
      data.microseconds_per_quarter_note ??
      data.microsecondsPerBeat ??
      data.microsecondsPerQuarterNote

    if (typeof data.bpm === "number" && data.bpm > 0) {
      return data.bpm
    }

    if (typeof microseconds === "number" && microseconds > 0) {
      return 60000000 / microseconds
    }

    return null
  }

  private computeBaseSecondsForTick(ticks: number): number {
    if (this.tempoSegments.length === 0) {
      const secondsPerTick = 60 / (this.tempo * this.ppqn)
      return Math.max(0, ticks) * secondsPerTick
    }

    const clampedTick = Math.max(0, ticks)
    for (let i = this.tempoSegments.length - 1; i >= 0; i--) {
      const segment = this.tempoSegments[i]
      if (clampedTick >= segment.startTick) {
        const deltaTicks = clampedTick - segment.startTick
        return segment.startSeconds + deltaTicks * segment.secondsPerTick
      }
    }

    return clampedTick * (60 / (this.tempo * this.ppqn))
  }

  private computeTickFromBaseSeconds(seconds: number): number {
    if (this.tempoSegments.length === 0) {
      const ticksPerSecond = (this.tempo / 60) * this.ppqn
      return seconds * ticksPerSecond
    }

    const clampedSeconds = Math.max(0, seconds)
    for (const segment of this.tempoSegments) {
      if (segment.endSeconds === Infinity || clampedSeconds < segment.endSeconds) {
        const deltaSeconds = clampedSeconds - segment.startSeconds
        const deltaTicks = deltaSeconds / segment.secondsPerTick
        return segment.startTick + deltaTicks
      }
    }

    const lastSegment = this.tempoSegments[this.tempoSegments.length - 1]
    if (lastSegment.endSeconds === Infinity) {
      const deltaSeconds = clampedSeconds - lastSegment.startSeconds
      return lastSegment.startTick + deltaSeconds / lastSegment.secondsPerTick
    }

    return lastSegment.endTick
  }

  /**
   * tick更新ループ（60fpsで高精度更新）
   */
  private startTickUpdateLoop(): void {
    let lastUpdateTime = performance.now()
    
    const loop = (currentTime: number) => {
      if (!this.isPlaying) return

      // 60fpsに制限（約16.67ms間隔）- バーと音の完全同期のため
      if (currentTime - lastUpdateTime < this.tickUpdateInterval) {
        this.animationFrameId = requestAnimationFrame(loop)
        return
      }
      lastUpdateTime = currentTime

      // Transport時刻からtickを計算（Transport.secondsは絶対時刻）
      const transportSeconds = Tone.getTransport().seconds
      this.currentTick = this.secondsToTicks(transportSeconds)

      this.onTickUpdate?.(this.currentTick)

      this.animationFrameId = requestAnimationFrame(loop)
    }

    this.animationFrameId = requestAnimationFrame(loop)
  }

  /**
   * tickを秒に変換
   */
  private ticksToSeconds(ticks: number): number {
    const baseSeconds = this.computeBaseSecondsForTick(ticks)
    return baseSeconds / this.playbackSpeed
  }

  /**
   * 秒をtickに変換
   */
  private secondsToTicks(seconds: number): number {
    const baseSeconds = Math.max(0, seconds * this.playbackSpeed)
    return this.computeTickFromBaseSeconds(baseSeconds)
  }

  /**
   * 再生速度を設定（BPMを倍率で変更）
   */
  setPlaybackSpeed(speed: number): void {
    const normalized = Number.isFinite(speed) && speed > 0 ? speed : 1
    this.playbackSpeed = normalized
    const transport = Tone.getTransport()
    const tempoAtCurrent = this.getTempoAtTick(this.currentTick)
    transport.bpm.value = tempoAtCurrent * this.playbackSpeed
  }

  /**
   * 基準テンポを取得
   */
  getBaseTempo(): number {
    if (this.tempoSegments.length > 0) {
      return this.tempoSegments[0].bpm
    }
    return this.tempo
  }

  /**
   * レガシーメソッド（互換性のため）
   */
  async loadMIDI(midiData: MIDIFile): Promise<void> {
    // ノートイベントを抽出
    const notes: NoteEvent[] = []
    midiData.tracks?.forEach((track: any, trackIndex: number) => {
      const activeNotes = new Map<string, any>()
      
      track.events.forEach((event: any) => {
        if (event.type === "note_on" && event.velocity > 0) {
          const key = `${event.channel}-${event.note}`
          activeNotes.set(key, { ...event, trackIndex })
        } else if (event.type === "note_off" || (event.type === "note_on" && event.velocity === 0)) {
          const key = `${event.channel}-${event.note}`
          const noteOn = activeNotes.get(key)
          
          if (noteOn) {
            notes.push({
              note: noteOn.note,
              velocity: noteOn.velocity,
              startTick: noteOn.tick,
              endTick: event.tick,
              channel: noteOn.channel,
              trackIndex: noteOn.trackIndex,
            })
            activeNotes.delete(key)
          }
        }
      })
    })

    this.loadMIDIData(midiData, notes)
  }

  setOnTickUpdate(callback: (tick: number) => void): void {
    this.onTickUpdate = callback
  }

  setOnNoteOn(callback: (note: number, velocity: number, channel: number) => void): void {
    this.onNoteOn = callback
  }

  setOnNoteOff(callback: (note: number, channel: number) => void): void {
    this.onNoteOff = callback
  }
}




