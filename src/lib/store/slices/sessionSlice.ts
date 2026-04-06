import type { MIDISession } from "@/lib/store/types"
import type { StoreSlice } from "@/lib/store/slices/types"

const createSessionDefaults = () => ({
  sessions: [] as MIDISession[],
  activeSessionId: null as string | null,
  originalData: null as any,
  normalizedData: null as any,
  currentData: null as any,
})

export type SessionSlice = ReturnType<typeof createSessionDefaults> & {
  addSession: (data: any, filename: string) => string
  removeSession: (sessionId: string) => void
  setActiveSession: (sessionId: string) => void
  setOriginalData: (data: any) => void
  setNormalizedData: (data: any, report: any) => void
  setCurrentData: (data: any) => void
  addTracksToSession: (updatedData: any) => void
  deleteTrack: (trackIndex: number) => void
  reorderTracks: (fromIndex: number, toIndex: number) => number | null
}

export const createSessionSlice: StoreSlice<SessionSlice> = (set, get, _api) => ({
  ...createSessionDefaults(),

  addSession: (data, filename) => {
    const id = `session-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
    const session: MIDISession = {
      id,
      filename,
      originalData: data,
      normalizedData: null,
      normalizationReport: null,
      validationReport: null,
    }

    set((state) => ({
      sessions: [...state.sessions, session],
      activeSessionId: id,
      originalData: data,
      currentData: data,
      normalizedData: null,
      normalizationReport: null,
      validationReport: null,
    }))

    return id
  },

  removeSession: (sessionId) => {
    set((state) => {
      const newSessions = state.sessions.filter((s: MIDISession) => s.id !== sessionId)
      const isActiveRemoved = state.activeSessionId === sessionId
      const newActiveId = isActiveRemoved && newSessions.length > 0 ? newSessions[0].id : null
      const newActiveSession = newSessions.find((s: MIDISession) => s.id === newActiveId)

      return {
        sessions: newSessions,
        activeSessionId: newActiveId,
        originalData: newActiveSession?.originalData || null,
        normalizedData: newActiveSession?.normalizedData || null,
        currentData: newActiveSession?.normalizedData || newActiveSession?.originalData || null,
        normalizationReport: newActiveSession?.normalizationReport || null,
        validationReport: newActiveSession?.validationReport || null,
      }
    })
  },

  setActiveSession: (sessionId) => {
    const state = get()
    const session = state.sessions.find((s: MIDISession) => s.id === sessionId)
    if (session) {
      set({
        activeSessionId: sessionId,
        originalData: session.originalData,
        normalizedData: session.normalizedData,
        currentData: session.normalizedData || session.originalData,
        normalizationReport: session.normalizationReport,
        validationReport: session.validationReport,
      })
    }
  },

  setOriginalData: (data) => set({ originalData: data, currentData: data }),

  setNormalizedData: (data, report) => {
    const state = get()
    if (state.activeSessionId) {
      const updatedSessions = state.sessions.map((session: MIDISession) =>
        session.id === state.activeSessionId ? { ...session, normalizedData: data, normalizationReport: report } : session,
      )
      set({
        sessions: updatedSessions,
        normalizedData: data,
        currentData: data,
        normalizationReport: report,
      })
    } else {
      set({
        normalizedData: data,
        currentData: data,
        normalizationReport: report,
      })
    }
  },

  setCurrentData: (data) => set({ currentData: data }),

  addTracksToSession: (updatedData) => {
    const state = get()
    set({ currentData: updatedData })

    if (state.activeSessionId) {
      const updatedSessions = state.sessions.map((session: MIDISession) =>
        session.id === state.activeSessionId ? { ...session, normalizedData: updatedData } : session,
      )
      set({
        sessions: updatedSessions,
        normalizedData: updatedData,
      })
    } else {
      set({
        normalizedData: updatedData,
      })
    }
  },

  deleteTrack: (trackIndex) => {
    const state = get()
    const currentData = state.currentData
    if (!currentData?.tracks) {
      throw new Error("トラックデータがありません")
    }

    if (trackIndex === 0) {
      throw new Error("メタトラックは削除できません")
    }

    const filteredTracks = currentData.tracks.filter((track: any) => track.index !== trackIndex)
    if (filteredTracks.length === currentData.tracks.length) {
      throw new Error(`トラック ${trackIndex} が見つかりません`)
    }

    const updatedData = {
      ...currentData,
      tracks: filteredTracks,
    }

    get().addTracksToSession(updatedData)
  },

  reorderTracks: (fromIndex, toIndex) => {
    const state = get()
    const currentData = state.currentData
    const tracks = currentData?.tracks

    if (!tracks) {
      return null
    }

    const metaTrack = tracks.find((track: any) => track.index === 0) ?? tracks[0]
    const performanceTracks = tracks.filter((track: any) => track !== metaTrack)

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
    const updatedData = {
      ...currentData,
      tracks: updatedTracks,
    }

    get().addTracksToSession(updatedData)

    return movedTrack?.index ?? null
  },
})

export const getSessionSliceDefaults = () => createSessionDefaults()

