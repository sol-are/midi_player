import { createNormalizationOptions } from "@/lib/store/types"
import type { NormalizationOptions, NormalizationReport } from "@/types/midi"
import { getPlaybackDefaults } from "./playbackSlice"
import { getSessionSliceDefaults } from "./sessionSlice"
import { getUIDefaults } from "./uiSlice"
import type { StoreSlice } from "@/lib/store/slices/types"

const createSystemDefaults = () => ({
  normalizationReport: null as NormalizationReport | null,
  normalizationOptions: createNormalizationOptions(),
})

export type SystemSlice = ReturnType<typeof createSystemDefaults> & {
  setNormalizationReport: (report: NormalizationReport | null) => void
  setNormalizationOptions: (options: Partial<NormalizationOptions>) => void
  reset: () => void
}

export const createSystemSlice: StoreSlice<SystemSlice> = (set) => ({
  ...createSystemDefaults(),

  setNormalizationReport: (report) => set({ normalizationReport: report }),
  setNormalizationOptions: (options) =>
    set((state) => ({
      normalizationOptions: { ...state.normalizationOptions, ...options },
    })),
  reset: () =>
    set({
      ...getSessionSliceDefaults(),
      ...getUIDefaults(),
      ...getPlaybackDefaults(),
      ...createSystemDefaults(),
    }),
})

export const getSystemDefaults = () => createSystemDefaults()
