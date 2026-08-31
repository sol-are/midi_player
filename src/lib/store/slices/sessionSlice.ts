import type { MIDIFile, MIDITrack, NormalizationReport } from "@/types/midi"
import { createPlaybackDefaults } from "@/lib/store/types"
import type { StoreSlice } from "@/lib/store/slices/types"

const createSessionDefaults = () => ({
  currentData: null as MIDIFile | null,
})

export type SessionSlice = ReturnType<typeof createSessionDefaults> & {
  /** ファイルを読み込んでワークスペースを差し替える */
  loadFile: (data: MIDIFile) => void
  setNormalizedData: (data: MIDIFile, report: NormalizationReport | null) => void
  setCurrentData: (data: MIDIFile) => void
  deleteTrack: (trackIndex: number) => void
  /** 演奏トラック（Track 0 以外）の並び替え。移動したトラックの index を返す */
  reorderTracks: (fromIndex: number, toIndex: number) => number | null
}

export const createSessionSlice: StoreSlice<SessionSlice> = (set, get) => ({
  ...createSessionDefaults(),

  loadFile: (data) =>
    set({
      currentData: data,
      normalizationReport: null,
      selectedTrackIndex: null,
      playback: createPlaybackDefaults(),
    }),

  setNormalizedData: (data, report) => set({ currentData: data, normalizationReport: report }),

  setCurrentData: (data) => set({ currentData: data }),

  deleteTrack: (trackIndex) => {
    const { currentData, selectedTrackIndex } = get()
    if (!currentData?.tracks) {
      throw new Error("トラックデータがありません")
    }

    if (trackIndex === 0) {
      throw new Error("メタトラックは削除できません")
    }

    const filteredTracks = currentData.tracks.filter((track) => track.index !== trackIndex)
    if (filteredTracks.length === currentData.tracks.length) {
      throw new Error(`トラック ${trackIndex} が見つかりません`)
    }

    set({
      currentData: { ...currentData, tracks: filteredTracks },
      selectedTrackIndex: selectedTrackIndex === trackIndex ? null : selectedTrackIndex,
    })
  },

  reorderTracks: (fromIndex, toIndex) => {
    const { currentData } = get()
    const tracks = currentData?.tracks

    if (!currentData || !tracks) {
      return null
    }

    const metaTrack = tracks.find((track) => track.index === 0) ?? tracks[0]
    const performanceTracks = tracks.filter((track: MIDITrack) => track !== metaTrack)

    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= performanceTracks.length ||
      toIndex >= performanceTracks.length
    ) {
      throw new Error("並び替え対象のインデックスが不正です")
    }

    const updatedPerformance = [...performanceTracks]
    const [movedTrack] = updatedPerformance.splice(fromIndex, 1)
    updatedPerformance.splice(toIndex, 0, movedTrack)

    const updatedTracks = metaTrack ? [metaTrack, ...updatedPerformance] : updatedPerformance
    set({ currentData: { ...currentData, tracks: updatedTracks } })

    return movedTrack?.index ?? null
  },
})

export const getSessionSliceDefaults = () => createSessionDefaults()
