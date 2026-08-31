import { describe, expect, it } from "vitest"

import {
  computeTimelineGeometry,
  getQuantizeTicksFromValue,
  INTRO_MEASURES,
  TICK_WIDTH,
} from "@/lib/piano-roll-geometry"
import type { MIDIFile } from "@/types/midi"

const waltz: MIDIFile = {
  format: 1,
  division: 960,
  metadata: {},
  tracks: [
    {
      index: 0,
      channel_mask: 0,
      events: [
        {
          tick: 0,
          delta_time: 0,
          type: "time_signature",
          meta_type: "time_signature",
          data: { numerator: 3, denominator: 4 },
        },
      ],
    },
    {
      index: 1,
      channel_mask: 1,
      events: [
        { tick: 0, delta_time: 0, type: "note_on", channel: 0, note: 60, velocity: 100 },
        { tick: 4000, delta_time: 4000, type: "note_off", channel: 0, note: 60, velocity: 0 },
      ],
    },
  ],
}

describe("computeTimelineGeometry", () => {
  it("ファイルの PPQN と拍子から小節長とイントロ分を決める", () => {
    const geometry = computeTimelineGeometry(waltz, 1)
    expect(geometry.ppqn).toBe(960)
    expect(geometry.timeSignature).toEqual({ numerator: 3, denominator: 4 })
    expect(geometry.ticksPerMeasure).toBe(2880)
    expect(geometry.introOffsetTicks).toBe(-2880 * INTRO_MEASURES)
    expect(geometry.maxTick).toBe(4000 + 2880 * 2)
  })

  it("tickToX と xToTick は互いに逆変換で、tick 0 はイントロ幅の位置に来る", () => {
    const geometry = computeTimelineGeometry(waltz, 2)
    expect(geometry.tickToX(0)).toBeCloseTo(geometry.introWidth)
    expect(geometry.tickToX(geometry.introOffsetTicks)).toBeCloseTo(0)
    expect(geometry.xToTick(geometry.tickToX(1234))).toBeCloseTo(1234)
    expect(geometry.pixelsPerTick).toBe(TICK_WIDTH * 2)
  })

  it("データが無くても既定値で成立する", () => {
    const geometry = computeTimelineGeometry(null, 1)
    expect(geometry.ppqn).toBe(480)
    expect(geometry.ticksPerMeasure).toBe(1920)
    expect(geometry.timelineWidth).toBeGreaterThan(0)
  })
})

describe("getQuantizeTicksFromValue", () => {
  it("音価とトリプレットを tick に換算する", () => {
    expect(getQuantizeTicksFromValue("1/4", 480, false)).toBe(480)
    expect(getQuantizeTicksFromValue("1/8", 480, false)).toBe(240)
    expect(getQuantizeTicksFromValue("1/8", 480, true)).toBe(160)
    expect(getQuantizeTicksFromValue("1/16", 960, false)).toBe(240)
  })
})
