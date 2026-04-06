import { createNormalizationOptions } from "@/lib/store/types"
import type { NormalizationOptions } from "@/types/midi"
import { getPlaybackDefaults } from "./playbackSlice"
import { getSessionSliceDefaults } from "./sessionSlice"
import { getUIDefaults } from "./uiSlice"
import type { StoreSlice } from "@/lib/store/slices/types"

const createSystemDefaults = () => ({
  normalizationReport: null as any,
  validationReport: null as any,
  normalizationOptions: createNormalizationOptions(),
  isLoading: false,
  isNormalizing: false,
  isExporting: false,
})

export type SystemSlice = ReturnType<typeof createSystemDefaults> & {
  setNormalizationReport: (report: any) => void
  setValidationReport: (report: any) => void
  setNormalizationOptions: (options: Partial<NormalizationOptions>) => void
  setLoading: (loading: boolean) => void
  setNormalizing: (normalizing: boolean) => void
  setExporting: (exporting: boolean) => void
  reset: () => void
}

export const createSystemSlice: StoreSlice<SystemSlice> = (set, _get, _api) => ({
  ...createSystemDefaults(),

  setNormalizationReport: (report) => set({ normalizationReport: report }),
  setValidationReport: (report) => set({ validationReport: report }),
  setNormalizationOptions: (options) =>
    set((state) => ({
      normalizationOptions: { ...state.normalizationOptions, ...options },
    })),
  setLoading: (loading) => set({ isLoading: loading }),
  setNormalizing: (normalizing) => set({ isNormalizing: normalizing }),
  setExporting: (exporting) => set({ isExporting: exporting }),
  reset: () =>
    set({
      ...getSessionSliceDefaults(),
      ...getUIDefaults(),
      ...getPlaybackDefaults(),
      ...createSystemDefaults(),
    }),
})

export const getSystemDefaults = () => createSystemDefaults()

