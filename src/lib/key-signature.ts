/**
 * 調号（キー）の表現を一箇所にまとめる。
 *
 * - 五度圏の値: 正がシャープの数、負がフラットの数（MIDI の key signature と同じ -7〜7）
 * - 主音名: "C" "F#" "Bb" のように mido が受け付ける綴り。マイナーでも "m" は付けない
 * - 表示名: ♯ / ♭ を使った文字列
 */

import type { KeyMode } from "@/types/midi"

const MAJOR_BY_FIFTHS: Record<number, string> = {
  [-7]: "Cb",
  [-6]: "Gb",
  [-5]: "Db",
  [-4]: "Ab",
  [-3]: "Eb",
  [-2]: "Bb",
  [-1]: "F",
  0: "C",
  1: "G",
  2: "D",
  3: "A",
  4: "E",
  5: "B",
  6: "F#",
  7: "C#",
}

const MINOR_BY_FIFTHS: Record<number, string> = {
  [-7]: "Ab",
  [-6]: "Eb",
  [-5]: "Bb",
  [-4]: "F",
  [-3]: "C",
  [-2]: "G",
  [-1]: "D",
  0: "A",
  1: "E",
  2: "B",
  3: "F#",
  4: "C#",
  5: "G#",
  6: "D#",
  7: "A#",
}

const invert = (table: Record<number, string>): Record<string, number> =>
  Object.fromEntries(Object.entries(table).map(([value, name]) => [name, Number(value)]))

const FIFTHS_BY_MAJOR = invert(MAJOR_BY_FIFTHS)
const FIFTHS_BY_MINOR = invert(MINOR_BY_FIFTHS)

export interface CircleKey {
  /** 五度圏の値（-5〜6。異名同音は一つのセグメントにまとめる） */
  value: number
  angle: number
  majorName: string
  minorName: string
}

/** 五度圏ダイアログの 12 セグメント */
export const CIRCLE_OF_FIFTHS_KEYS: CircleKey[] = [
  { value: 0, angle: 0, majorName: "C", minorName: "Am" },
  { value: 1, angle: 30, majorName: "G", minorName: "Em" },
  { value: 2, angle: 60, majorName: "D", minorName: "Bm" },
  { value: 3, angle: 90, majorName: "A", minorName: "F♯m" },
  { value: 4, angle: 120, majorName: "E", minorName: "C♯m" },
  { value: 5, angle: 150, majorName: "B", minorName: "G♯m" },
  { value: 6, angle: 180, majorName: "F♯/G♭", minorName: "D♯m/E♭m" },
  { value: -5, angle: 210, majorName: "D♭", minorName: "B♭m" },
  { value: -4, angle: 240, majorName: "A♭", minorName: "Fm" },
  { value: -3, angle: 270, majorName: "E♭", minorName: "Cm" },
  { value: -2, angle: 300, majorName: "B♭", minorName: "Gm" },
  { value: -1, angle: 330, majorName: "F", minorName: "Dm" },
]

/**
 * 表記ゆれ（♯♭、"Fs"/"Bf"、"F#/Gb"、末尾の "m"）を吸収して主音名に正規化する。
 */
export function parseKeyName(raw: string): { tonic: string; hasMinorSuffix: boolean } | null {
  if (typeof raw !== "string") return null
  let text = raw.trim().split("/")[0].trim()
  if (!text) return null

  let hasMinorSuffix = false
  if (text.length > 1 && text.endsWith("m")) {
    hasMinorSuffix = true
    text = text.slice(0, -1)
  }

  const letter = text[0].toUpperCase()
  if (!"ABCDEFG".includes(letter)) return null

  const accidentalRaw = text.slice(1)
  let accidental = ""
  if (accidentalRaw === "#" || accidentalRaw === "♯" || accidentalRaw === "s") {
    accidental = "#"
  } else if (
    accidentalRaw === "b" ||
    accidentalRaw === "♭" ||
    accidentalRaw === "f" ||
    accidentalRaw === "-"
  ) {
    accidental = "b"
  } else if (accidentalRaw !== "") {
    return null
  }

  return { tonic: `${letter}${accidental}`, hasMinorSuffix }
}

/** 主音名 + モード → 五度圏の値（-7〜7）。不明なら null */
export function keyToFifths(key: string, mode: KeyMode): number | null {
  const parsed = parseKeyName(key)
  if (!parsed) return null
  const table = mode === "minor" || parsed.hasMinorSuffix ? FIFTHS_BY_MINOR : FIFTHS_BY_MAJOR
  const value = table[parsed.tonic]
  return value === undefined ? null : value
}

/**
 * 五度圏ダイアログのセグメント値（-5〜6）に畳み込む。
 * Cb(-7)→B(5)、Gb(-6)→F#(6)、C#(7)→Db(-5) のように異名同音をまとめる。
 */
export function keyToCircleValue(key: string, mode: KeyMode): number | null {
  const fifths = keyToFifths(key, mode)
  if (fifths === null) return null
  if (fifths > 6) return fifths - 12
  if (fifths < -5) return fifths + 12
  return fifths
}

/** 五度圏の値（-7〜7）→ 主音名（mode に応じたもの） */
export function fifthsToKey(value: number, mode: KeyMode): string {
  const table = mode === "minor" ? MINOR_BY_FIFTHS : MAJOR_BY_FIFTHS
  return table[value] ?? (mode === "minor" ? "A" : "C")
}

/** 主音名を ♯♭ 表記にし、マイナーなら "m" を付ける（例: "F#" + minor → "F♯m"） */
export function formatKeyName(key: string, mode: KeyMode): string {
  const parsed = parseKeyName(key)
  const tonic = parsed ? parsed.tonic : key
  const formatted = tonic.replace("#", "♯").replace("b", "♭")
  return mode === "minor" ? `${formatted}m` : formatted
}

/** 表示用のフルネーム（例: "F♯ Minor"） */
export function getKeyFullName(key: string, mode: KeyMode): string {
  const parsed = parseKeyName(key)
  const tonic = parsed ? parsed.tonic : key
  const formatted = tonic.replace("#", "♯").replace("b", "♭")
  return `${formatted} ${mode === "minor" ? "Minor" : "Major"}`
}
