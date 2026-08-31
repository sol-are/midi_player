import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  createPlaybackController,
  getPlaybackController,
  registerPlaybackController,
} from "@/lib/playback-controller"
import type { MIDIPlaybackEngine, NoteCallback, TickCallback } from "@/lib/midi-playback"

/** MIDIPlaybackEngine の代わり。コールバックを保持し、呼び出しを記録する */
function createFakeEngine() {
  const calls: string[] = []
  let onTick: TickCallback | null = null
  let onNoteOn: NoteCallback | null = null
  const engine = {
    setCallbacks: (tick: TickCallback, noteOn: NoteCallback) => {
      onTick = tick
      onNoteOn = noteOn
    },
    setPlaybackSpeed: (speed: number) => calls.push(`speed:${speed}`),
    getTempoAtTick: () => 120,
    getPPQN: () => 480,
    play: async (tick: number) => {
      calls.push(`play:${tick}`)
    },
    pause: () => calls.push("pause"),
    stop: () => calls.push("stop"),
    dispose: () => calls.push("dispose"),
  }
  return {
    engine: engine as unknown as MIDIPlaybackEngine,
    calls,
    emitTick: (tick: number) => onTick?.(tick),
    emitNoteOn: (note: number) =>
      onNoteOn?.({ note, velocity: 100, startTick: 0, endTick: 10, channel: 0, trackIndex: 1 }),
  }
}

describe("createPlaybackController", () => {
  let frames: FrameRequestCallback[]
  let now: number

  beforeEach(() => {
    frames = []
    now = 0
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frames.push(cb)
      return frames.length
    })
    vi.stubGlobal("cancelAnimationFrame", () => {})
    vi.spyOn(performance, "now").mockImplementation(() => now)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    registerPlaybackController("piano-roll", null)
  })

  const runFrames = (advanceMs: number) => {
    now += advanceMs
    const pending = frames.splice(0)
    pending.forEach((cb) => cb(now))
  }

  it("負の tick から再生するとカウントインの後で engine.play(0) を呼ぶ", async () => {
    const fake = createFakeEngine()
    const setPlayback = vi.fn()
    const ticks: number[] = []
    const controller = createPlaybackController({
      engine: fake.engine,
      introOffsetTick: -960,
      setPlayback,
      onTick: (tick) => ticks.push(tick),
    })

    await controller.play()
    expect(setPlayback).toHaveBeenLastCalledWith({
      isPlaying: true,
      isPaused: false,
      currentTick: -960,
    })

    // 120 BPM・PPQN 480 なら 960 tick = 1 秒。半分進めると -480 付近
    runFrames(0)
    runFrames(500)
    expect(ticks[ticks.length - 1]).toBeCloseTo(-480, 0)
    expect(fake.calls).not.toContain("play:0")

    runFrames(600)
    expect(fake.calls).toContain("play:0")
    expect(controller.getCurrentTick()).toBe(0)
  })

  it("stop は冒頭位置に戻して状態を確定させ、dispose はエンジンを破棄して再生状態を落とす", async () => {
    const fake = createFakeEngine()
    const setPlayback = vi.fn()
    const controller = createPlaybackController({
      engine: fake.engine,
      introOffsetTick: -100,
      setPlayback,
    })

    await controller.play(0)
    controller.stop()
    expect(fake.calls).toContain("stop")
    expect(controller.getCurrentTick()).toBe(-100)
    expect(setPlayback).toHaveBeenLastCalledWith({
      isPlaying: false,
      isPaused: false,
      currentTick: -100,
    })

    controller.dispose()
    expect(fake.calls).toContain("dispose")
    expect(setPlayback).toHaveBeenLastCalledWith({ isPlaying: false, isPaused: false })
  })

  it("60fps の tick は onTick に毎回渡すが、ストアへの書き込みは間引く", () => {
    const fake = createFakeEngine()
    const setPlayback = vi.fn()
    const ticks: number[] = []
    createPlaybackController({
      engine: fake.engine,
      introOffsetTick: 0,
      setPlayback,
      onTick: (t) => ticks.push(t),
    })
    setPlayback.mockClear()

    for (let i = 0; i < 30; i++) {
      now += 16
      fake.emitTick(i)
    }

    expect(ticks).toHaveLength(30)
    expect(setPlayback.mock.calls.length).toBeLessThan(10)
    expect(setPlayback.mock.calls.length).toBeGreaterThan(0)
  })

  it("カウントイン中はノートオンを無視する", () => {
    const fake = createFakeEngine()
    const onNoteOn = vi.fn()
    createPlaybackController({
      engine: fake.engine,
      introOffsetTick: -960,
      setPlayback: vi.fn(),
      onNoteOn,
    })

    fake.emitNoteOn(60)
    expect(onNoteOn).not.toHaveBeenCalled()

    fake.emitTick(10)
    fake.emitNoteOn(60)
    expect(onNoteOn).toHaveBeenCalledTimes(1)
  })

  it("ビューごとに登録・解除できる", () => {
    const fake = createFakeEngine()
    const controller = createPlaybackController({
      engine: fake.engine,
      introOffsetTick: 0,
      setPlayback: vi.fn(),
    })
    registerPlaybackController("piano-roll", controller)
    expect(getPlaybackController("piano-roll")).toBe(controller)
    expect(getPlaybackController("seemusic")).toBeNull()
    registerPlaybackController("piano-roll", null)
    expect(getPlaybackController("piano-roll")).toBeNull()
  })
})
