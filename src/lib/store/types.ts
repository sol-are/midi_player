import { NormalizationOptions, DEFAULT_NORMALIZATION_OPTIONS } from "@/types/midi"

export interface MIDISession {
  id: string
  filename: string
  originalData: any
  normalizedData: any | null
  normalizationReport: any | null
  validationReport: any | null
}

export type NoteColorMode = "velocity" | "track" | "pitch"

export type ViewerMode = "piano-roll" | "seemusic"

export interface PlaybackState {
  isPlaying: boolean
  isPaused: boolean
  currentTick: number
  duration: number
  activeNotes: Set<number>
}

export type QuantizeValue =
  | "1/1"
  | "1/2"
  | "1/4"
  | "1/8"
  | "1/16"
  | "1/32"
  | "1/64"

export const createPlaybackDefaults = (): PlaybackState => ({
  isPlaying: false,
  isPaused: false,
  currentTick: 0,
  duration: 0,
  activeNotes: new Set(),
})

export const createNormalizationOptions = () => ({ ...DEFAULT_NORMALIZATION_OPTIONS })


