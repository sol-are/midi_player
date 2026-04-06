import { createPlaybackDefaults, PlaybackState } from "@/lib/store/types"
import type { StoreSlice } from "@/lib/store/slices/types"

export type PlaybackSlice = {
  playback: PlaybackState
  setPlayback: (state: Partial<PlaybackState>) => void
  addActiveNote: (note: number) => void
  removeActiveNote: (note: number) => void
  clearActiveNotes: () => void
}

export const createPlaybackSlice: StoreSlice<PlaybackSlice> = (set, _get, _api) => ({
  playback: createPlaybackDefaults(),

  setPlayback: (state) =>
    set((prev) => ({
      playback: { ...prev.playback, ...state },
    })),
  addActiveNote: (note) =>
    set((state) => {
      const newActiveNotes = new Set(state.playback.activeNotes)
      newActiveNotes.add(note)
      return { playback: { ...state.playback, activeNotes: newActiveNotes } }
    }),
  removeActiveNote: (note) =>
    set((state) => {
      const newActiveNotes = new Set(state.playback.activeNotes)
      newActiveNotes.delete(note)
      return { playback: { ...state.playback, activeNotes: newActiveNotes } }
    }),
  clearActiveNotes: () =>
    set((state) => ({
      playback: { ...state.playback, activeNotes: new Set() },
    })),
})

export const getPlaybackDefaults = () => ({ playback: createPlaybackDefaults() })

