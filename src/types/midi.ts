/**
 * MIDI Data Types - 構造化JSON表現
 */

export interface MIDIFile {
  format: 0 | 1 | 2
  division: number // PPQN (ticks per quarter note) or SMPTE
  tracks: MIDITrack[]
  metadata: MIDIMetadata
}

export interface MIDIMetadata {
  filename?: string
  fileSize?: number
  parsedAt?: string
  isNormalized: boolean
  formatVersion?: string
}

export interface MIDITrack {
  index: number
  name?: string
  events: MIDIEvent[]
  channelMask: number // ビットマスク: どのチャンネルが使われているか
  instrumentName?: string
  programNumber?: number
  bankMSB?: number
  bankLSB?: number
}

export type MIDIEvent =
  | NoteOnEvent
  | NoteOffEvent
  | ControlChangeEvent
  | ProgramChangeEvent
  | PitchBendEvent
  | MetaEvent
  | SysExEvent

export interface BaseEvent {
  tick: number
  deltaTime: number
}

export interface NoteOnEvent extends BaseEvent {
  type: "note_on"
  channel: number
  note: number
  velocity: number
}

export interface NoteOffEvent extends BaseEvent {
  type: "note_off"
  channel: number
  note: number
  velocity: number
}

export interface ControlChangeEvent extends BaseEvent {
  type: "control_change"
  channel: number
  controller: number
  value: number
}

export interface ProgramChangeEvent extends BaseEvent {
  type: "program_change"
  channel: number
  program: number
}

export interface PitchBendEvent extends BaseEvent {
  type: "pitch_bend"
  channel: number
  value: number // -8192 to 8191
}

export interface MetaEvent extends BaseEvent {
  type: "meta"
  metaType: MetaEventType
  data: any
}

export type MetaEventType =
  | "tempo"
  | "time_signature"
  | "key_signature"
  | "text"
  | "copyright"
  | "track_name"
  | "instrument_name"
  | "lyric"
  | "marker"
  | "cue_point"
  | "end_of_track"
  | "set_tempo"
  | "smpte_offset"
  | "sequence_number"

export interface SysExEvent extends BaseEvent {
  type: "sysex"
  data: Uint8Array
}

export interface TempoEvent extends MetaEvent {
  metaType: "tempo"
  data: {
    microsecondsPerQuarterNote: number
    bpm: number
  }
}

export interface TimeSignatureEvent extends MetaEvent {
  metaType: "time_signature"
  data: {
    numerator: number
    denominator: number
    clocksPerClick: number
    notesPerQuarter: number
  }
}

export interface KeySignatureEvent extends MetaEvent {
  metaType: "key_signature"
  data: {
    key: number // -7 to 7 (flats to sharps)
    scale: 0 | 1 // 0 = major, 1 = minor
  }
}

/**
 * 正規化レポート
 */
export interface NormalizationReport {
  timestamp: string
  originalFile: string
  modifications: Modification[]
  warnings: Warning[]
  recommendations: Recommendation[]
  statistics: Statistics
}

export interface Modification {
  severity: "info" | "repair" | "critical"
  location: {
    track: number
    tick?: number
    event?: string
  }
  rule: string
  description: string
  before?: any
  after?: any
}

export interface Warning {
  severity: "low" | "medium" | "high"
  location: {
    track: number
    tick?: number
  }
  message: string
  suggestion?: string
}

export interface Recommendation {
  category: string
  description: string
  impact: "low" | "medium" | "high"
}

export interface Statistics {
  totalTracks: number
  totalEvents: number
  duration: number // in ticks
  durationSeconds?: number
  eventsByType: Record<string, number>
  channelUsage: number[] // 16 elements for each MIDI channel
}

/**
 * 正規化設定
 */
export interface NormalizationOptions {
  convertToFormat1: boolean
  removeRunningStatus: boolean
  normalizeNoteOff: boolean
  ensureEndOfTrack: boolean
  sortEvents: boolean
  separateMetaTrack: boolean
  addMissingTempo: boolean
  addMissingTimeSignature: boolean
  removeRedundantEvents: boolean
  fixInvalidDeltas: boolean
  targetPPQN?: number // undefined = keep original
}

export const DEFAULT_NORMALIZATION_OPTIONS: NormalizationOptions = {
  convertToFormat1: true,
  removeRunningStatus: true,
  normalizeNoteOff: true,
  ensureEndOfTrack: true,
  sortEvents: true,
  separateMetaTrack: true,
  addMissingTempo: true,
  addMissingTimeSignature: true,
  removeRedundantEvents: true,
  fixInvalidDeltas: true,
  targetPPQN: undefined,
}
