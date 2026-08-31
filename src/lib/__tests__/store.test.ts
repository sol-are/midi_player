import { beforeEach, describe, expect, it } from "vitest"

import { useMIDIStore } from "@/lib/store"
import type { MIDIFile, MIDITrack } from "@/types/midi"

const track = (index: number): MIDITrack => ({ index, events: [], channel_mask: 0 })

const sample = (): MIDIFile => ({
  format: 1,
  division: 480,
  metadata: {},
  tracks: [track(0), track(1), track(2), track(3)],
})

describe("session slice", () => {
  beforeEach(() => {
    useMIDIStore.getState().reset()
  })

  it("loadFile はワークスペースと選択状態をリセットする", () => {
    const store = useMIDIStore.getState()
    store.setSelectedTrack(2)
    store.setPlayback({ isPlaying: true, currentTick: 500 })

    store.loadFile(sample())

    const state = useMIDIStore.getState()
    expect(state.currentData?.tracks).toHaveLength(4)
    expect(state.selectedTrackIndex).toBeNull()
    expect(state.playback.isPlaying).toBe(false)
    expect(state.normalizationReport).toBeNull()
  })

  it("deleteTrack は track.index で削除し、選択中なら選択を外す", () => {
    const store = useMIDIStore.getState()
    store.loadFile(sample())
    store.setSelectedTrack(2)

    store.deleteTrack(2)

    const state = useMIDIStore.getState()
    expect(state.currentData?.tracks.map((t) => t.index)).toEqual([0, 1, 3])
    expect(state.selectedTrackIndex).toBeNull()
    expect(() => state.deleteTrack(0)).toThrow()
    expect(() => state.deleteTrack(99)).toThrow()
  })

  it("reorderTracks はメタトラックを先頭に固定したまま演奏トラックを並び替える", () => {
    const store = useMIDIStore.getState()
    store.loadFile(sample())

    const moved = store.reorderTracks(2, 0)

    expect(moved).toBe(3)
    expect(useMIDIStore.getState().currentData?.tracks.map((t) => t.index)).toEqual([0, 3, 1, 2])
  })
})
