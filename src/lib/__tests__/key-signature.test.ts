import { describe, expect, it } from "vitest"

import {
  CIRCLE_OF_FIFTHS_KEYS,
  fifthsToKey,
  formatKeyName,
  getKeyFullName,
  keyToCircleValue,
  keyToFifths,
  parseKeyName,
} from "@/lib/key-signature"

describe("parseKeyName", () => {
  it("表記ゆれを主音名に正規化する", () => {
    expect(parseKeyName("F#")).toEqual({ tonic: "F#", hasMinorSuffix: false })
    expect(parseKeyName("F♯m")).toEqual({ tonic: "F#", hasMinorSuffix: true })
    expect(parseKeyName("Bb")).toEqual({ tonic: "Bb", hasMinorSuffix: false })
    expect(parseKeyName("B♭m")).toEqual({ tonic: "Bb", hasMinorSuffix: true })
    expect(parseKeyName("Fs")).toEqual({ tonic: "F#", hasMinorSuffix: false })
    expect(parseKeyName("Efm")).toEqual({ tonic: "Eb", hasMinorSuffix: true })
    expect(parseKeyName("F#/Gb")).toEqual({ tonic: "F#", hasMinorSuffix: false })
  })

  it("不正な入力は null", () => {
    expect(parseKeyName("H")).toBeNull()
    expect(parseKeyName("")).toBeNull()
    expect(parseKeyName("C##")).toBeNull()
  })
})

describe("keyToFifths / keyToCircleValue", () => {
  it("mido が出す全ての調名を扱える（Cb, Abm, A#m を含む）", () => {
    expect(keyToFifths("Cb", "major")).toBe(-7)
    expect(keyToFifths("Ab", "minor")).toBe(-7)
    expect(keyToFifths("A#", "minor")).toBe(7)
    expect(keyToFifths("C#", "major")).toBe(7)
    expect(keyToFifths("Gb", "major")).toBe(-6)
    expect(keyToFifths("Eb", "minor")).toBe(-6)
  })

  it("末尾の m からマイナーを判定する（旧データ互換）", () => {
    expect(keyToFifths("Am", "major")).toBe(0)
    expect(keyToFifths("F#m", "major")).toBe(3)
  })

  it("五度圏ダイアログの 12 セグメントに畳み込む", () => {
    expect(keyToCircleValue("Cb", "major")).toBe(5)
    expect(keyToCircleValue("Gb", "major")).toBe(6)
    expect(keyToCircleValue("C#", "major")).toBe(-5)
    expect(keyToCircleValue("Ab", "minor")).toBe(5)
    expect(keyToCircleValue("A#", "minor")).toBe(-5)
    expect(keyToCircleValue("D", "major")).toBe(2)
    expect(keyToCircleValue("??", "major")).toBeNull()
  })
})

describe("fifthsToKey", () => {
  it("五度圏の値から主音名（マイナーでも m 無し）を返す", () => {
    expect(fifthsToKey(0, "major")).toBe("C")
    expect(fifthsToKey(0, "minor")).toBe("A")
    expect(fifthsToKey(6, "major")).toBe("F#")
    expect(fifthsToKey(6, "minor")).toBe("D#")
    expect(fifthsToKey(-5, "minor")).toBe("Bb")
    expect(fifthsToKey(-7, "major")).toBe("Cb")
  })

  it("ダイアログの全セグメントが往復できる", () => {
    for (const key of CIRCLE_OF_FIFTHS_KEYS) {
      expect(keyToCircleValue(fifthsToKey(key.value, "major"), "major")).toBe(key.value)
      expect(keyToCircleValue(fifthsToKey(key.value, "minor"), "minor")).toBe(key.value)
    }
  })
})

describe("formatKeyName / getKeyFullName", () => {
  it("♯♭表記にしてマイナーには m を付ける", () => {
    expect(formatKeyName("F#", "minor")).toBe("F♯m")
    expect(formatKeyName("Bb", "major")).toBe("B♭")
    expect(formatKeyName("Am", "minor")).toBe("Am")
    expect(getKeyFullName("Eb", "minor")).toBe("E♭ Minor")
  })
})
