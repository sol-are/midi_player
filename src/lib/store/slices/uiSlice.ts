import type { NoteColorMode, QuantizeValue, ViewerMode } from "@/lib/store/types"
import type { StoreSlice } from "@/lib/store/slices/types"

const createUIDefaults = () => ({
  /** 選択中トラックの track.index（配列位置ではない） */
  selectedTrackIndex: null as number | null,
  zoom: 1.0,
  noteColorMode: "velocity" as NoteColorMode,
  quantizeValue: "1/8" as QuantizeValue,
  quantizeTriplet: false,
  gridVisible: true,
  infoPanelVisible: true,
  trackListVisible: true,
  viewerMode: "piano-roll" as ViewerMode,
  seeMusicPlaybackSpeed: 1.0,
  seeMusicShowNoteNames: true,
})

export type UISlice = ReturnType<typeof createUIDefaults> & {
  setSelectedTrack: (index: number | null) => void
  setZoom: (zoom: number) => void
  setNoteColorMode: (mode: NoteColorMode) => void
  setQuantizeValue: (value: QuantizeValue) => void
  setQuantizeTriplet: (enabled: boolean) => void
  toggleGridVisible: () => void
  toggleInfoPanel: () => void
  toggleTrackList: () => void
  setViewerMode: (mode: ViewerMode) => void
  setSeeMusicPlaybackSpeed: (speed: number) => void
  setSeeMusicShowNoteNames: (value: boolean) => void
  toggleSeeMusicNoteNames: () => void
}

export const createUISlice: StoreSlice<UISlice> = (set) => ({
  ...createUIDefaults(),

  setSelectedTrack: (index) => set({ selectedTrackIndex: index }),
  setZoom: (zoom) => set({ zoom: Math.max(0.1, Math.min(10, zoom)) }),
  setNoteColorMode: (mode) => set({ noteColorMode: mode }),
  setQuantizeValue: (value) => set({ quantizeValue: value }),
  setQuantizeTriplet: (enabled) => set({ quantizeTriplet: enabled }),
  toggleGridVisible: () => set((state) => ({ gridVisible: !state.gridVisible })),
  toggleInfoPanel: () => set((state) => ({ infoPanelVisible: !state.infoPanelVisible })),
  toggleTrackList: () => set((state) => ({ trackListVisible: !state.trackListVisible })),
  setViewerMode: (mode) => set({ viewerMode: mode }),
  setSeeMusicPlaybackSpeed: (speed) =>
    set({
      seeMusicPlaybackSpeed: Math.min(2.0, Math.max(0.5, Number.isFinite(speed) ? speed : 1.0)),
    }),
  setSeeMusicShowNoteNames: (value) => set({ seeMusicShowNoteNames: value }),
  toggleSeeMusicNoteNames: () => set((state) => ({ seeMusicShowNoteNames: !state.seeMusicShowNoteNames })),
})

export const getUIDefaults = () => createUIDefaults()
