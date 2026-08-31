/**
 * 再生コントローラ
 *
 * MIDIPlaybackEngine を包み、冒頭の休符（負の tick）のカウントインと
 * ストア（playback スライス）への状態反映を一手に引き受ける。
 * 2 つのピアノロールが別々に持っていたグローバル変数群の置き換え。
 */

import type { MIDIPlaybackEngine } from "@/lib/midi-playback"
import type { NoteEvent } from "@/lib/midi-events"
import type { PlaybackState, ViewerMode } from "@/lib/store/types"

/** tick のストア書き込み間隔。描画は onTick（60fps）で行い、React の再レンダーはこの頻度に抑える */
const STORE_UPDATE_INTERVAL_MS = 100

export interface PlaybackControllerOptions {
  engine: MIDIPlaybackEngine
  /** 冒頭の休符分（負の tick）。stop() 後の位置になる */
  introOffsetTick: number
  setPlayback: (state: Partial<PlaybackState>) => void
  /** 60fps の tick 更新。描画用の ref 更新に使う */
  onTick?: (tick: number) => void
  onNoteOn?: (note: NoteEvent) => void
  onNoteOff?: (note: NoteEvent) => void
  playbackSpeed?: number
}

export interface PlaybackController {
  /** startTick 省略時は現在位置から。負の tick ならカウントインを再生してから本編へ */
  play(startTick?: number): Promise<void>
  pause(): void
  /** 停止して冒頭（introOffsetTick）へ戻す */
  stop(): void
  dispose(): void
  setPlaybackSpeed(speed: number): void
  getCurrentTick(): number
  getEngine(): MIDIPlaybackEngine
}

export function createPlaybackController(options: PlaybackControllerOptions): PlaybackController {
  const { engine, introOffsetTick, setPlayback } = options

  let currentTick = introOffsetTick
  let speed = options.playbackSpeed ?? 1
  let introFrame: number | null = null
  let disposed = false
  let lastStoreWrite = 0

  const publishTick = (tick: number, force: boolean) => {
    const now = performance.now()
    if (!force && now - lastStoreWrite < STORE_UPDATE_INTERVAL_MS) return
    lastStoreWrite = now
    setPlayback({ currentTick: tick })
  }

  const updateTick = (tick: number, force = false) => {
    currentTick = tick
    options.onTick?.(tick)
    publishTick(tick, force)
  }

  const cancelIntro = () => {
    if (introFrame !== null) {
      cancelAnimationFrame(introFrame)
      introFrame = null
    }
  }

  engine.setCallbacks(
    (tick) => updateTick(tick),
    (note) => {
      // 冒頭の休符期間では音を鳴らさない
      if (currentTick < 0) return
      options.onNoteOn?.(note)
    },
    (note) => options.onNoteOff?.(note)
  )
  engine.setPlaybackSpeed(speed)

  const runIntro = (startTick: number) => {
    const introTicks = -startTick
    const ticksPerSecond = (engine.getTempoAtTick(0) / 60) * engine.getPPQN() * speed
    const durationMs = (introTicks / ticksPerSecond) * 1000
    const startedAt = performance.now()

    const step = (now: number) => {
      if (disposed) return
      const progress = Math.min((now - startedAt) / durationMs, 1)
      if (progress < 1) {
        updateTick(startTick + introTicks * progress)
        introFrame = requestAnimationFrame(step)
      } else {
        introFrame = null
        updateTick(0, true)
        void engine.play(0)
      }
    }

    introFrame = requestAnimationFrame(step)
  }

  return {
    async play(startTick = currentTick) {
      if (disposed) return
      cancelIntro()
      currentTick = startTick
      options.onTick?.(startTick)
      lastStoreWrite = performance.now()
      setPlayback({ isPlaying: true, isPaused: false, currentTick: startTick })

      if (startTick < 0) {
        runIntro(startTick)
      } else {
        await engine.play(startTick)
      }
    },

    pause() {
      cancelIntro()
      engine.pause()
      setPlayback({ isPlaying: false, isPaused: true, currentTick })
    },

    stop() {
      cancelIntro()
      engine.stop()
      currentTick = introOffsetTick
      options.onTick?.(currentTick)
      setPlayback({ isPlaying: false, isPaused: false, currentTick })
    },

    dispose() {
      if (disposed) return
      disposed = true
      cancelIntro()
      engine.dispose()
      setPlayback({ isPlaying: false, isPaused: false })
    },

    setPlaybackSpeed(next: number) {
      speed = Number.isFinite(next) && next > 0 ? next : 1
      engine.setPlaybackSpeed(speed)
    },

    getCurrentTick: () => currentTick,
    getEngine: () => engine,
  }
}

// ビューごとの現在のコントローラ（ControlPanel から参照する）
const controllers = new Map<ViewerMode, PlaybackController>()

export function registerPlaybackController(
  mode: ViewerMode,
  controller: PlaybackController | null
): void {
  if (controller) {
    controllers.set(mode, controller)
  } else {
    controllers.delete(mode)
  }
}

export function getPlaybackController(mode: ViewerMode): PlaybackController | null {
  return controllers.get(mode) ?? null
}
