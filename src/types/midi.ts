/**
 * MIDI Data Types - 構造化JSON表現
 *
 * バックエンド（backend/services/parser.py, backend/models.py）が返す
 * snake_case のワイヤ形式をそのまま表す。フロント側で camelCase へ変換はしない。
 */

export interface MIDIFile {
  format: 0 | 1 | 2
  division: number // PPQN (ticks per quarter note)
  tracks: MIDITrack[]
  metadata: MIDIMetadata
}

export interface MIDIMetadata {
  filename?: string
  file_size?: number
  parsed_at?: string
  is_normalized?: boolean
  format_version?: string
}

export interface MIDITrack {
  /** トラックの識別子。配列位置とは独立で、削除・並び替えをしても変わらない */
  index: number
  name?: string | null
  events: MIDIEvent[]
  channel_mask: number // ビットマスク: どのチャンネルが使われているか
  instrument_name?: string | null
  program_number?: number | null
  bank_msb?: number | null
  bank_lsb?: number | null
}

export type MetaEventType =
  | "set_tempo"
  | "time_signature"
  | "key_signature"
  | "text"
  | "copyright"
  | "track_name"
  | "instrument_name"
  | "lyrics"
  | "marker"
  | "cue_point"
  | "device_name"
  | "channel_prefix"
  | "midi_port"
  | "end_of_track"
  | "smpte_offset"
  | "sequence_number"
  | "sequencer_specific"

export type ChannelEventType =
  | "note_on"
  | "note_off"
  | "control_change"
  | "program_change"
  | "pitchwheel"
  | "aftertouch"
  | "polytouch"

/**
 * `type` には mido のメッセージ型名が入る（メタイベントはメタ名そのもの）。
 * メタイベントは `meta_type` にも同じ名前が入る。
 */
export interface MIDIEvent {
  tick: number
  delta_time: number
  type: ChannelEventType | MetaEventType | "sysex" | (string & {})
  channel?: number
  note?: number
  velocity?: number
  controller?: number
  value?: number
  program?: number
  meta_type?: MetaEventType | (string & {})
  data?: Record<string, any>
}

export type KeyMode = "major" | "minor"

export interface TempoEventData {
  microseconds_per_quarter_note?: number
  bpm?: number
}

export interface TimeSignature {
  numerator: number
  denominator: number
}

export interface TimeSignatureEventData extends TimeSignature {
  clocks_per_click?: number
  notated_32nd_notes_per_beat?: number
}

export interface KeySignatureEventData {
  /** 主音のみ（"C", "F#", "Bb" など。マイナーでも "m" は付けない） */
  key: string
  mode: KeyMode
}

/**
 * 正規化レポート（backend/models.py の NormalizationReport と同形）
 */
export interface NormalizationReport {
  timestamp: string
  original_file: string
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
  total_tracks: number
  total_events: number
  duration: number // in ticks
  duration_seconds?: number | null
  events_by_type: Record<string, number>
  channel_usage: number[] // 16 elements for each MIDI channel
}

export interface ValidationResult {
  is_valid: boolean
  report: NormalizationReport
  compliance_score: number // 0.0 to 1.0
}

/**
 * 正規化設定（リクエストは camelCase で送り、バックエンド側でエイリアス解決される）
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
  /** 最初のノートが tick 0 に来るよう全体を前倒しする（演奏タイミングを変える破壊的処理なので既定は無効） */
  alignToFirstBeat: boolean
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
  alignToFirstBeat: false,
  targetPPQN: undefined,
}
