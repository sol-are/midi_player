/**
 * ピアノロール／ビュアーで共有するタイムライン座標系と描画ユーティリティ
 */

import * as React from "react"
import type { MIDIFile, TimeSignature } from "@/types/midi"
import { DEFAULT_PPQN, findTimeSignature, getMaxTick, getTicksPerMeasure } from "@/lib/midi-events"

export const TICK_WIDTH = 0.05 // ピクセル/tick（zoom = 1 のとき）
export const INTRO_MEASURES = 3 // 冒頭の休符小節数
const TAIL_MEASURES = 2 // 曲末に付ける余白（小節数）
const MIN_TIMELINE_TICKS = 1000

export type NoteColorMode = "velocity" | "track" | "pitch"

export interface TimelineGeometry {
  ppqn: number
  timeSignature: TimeSignature
  ticksPerMeasure: number
  /** 余白込みのタイムライン終端 tick */
  maxTick: number
  /** 冒頭の休符分（負の tick） */
  introOffsetTicks: number
  pixelsPerTick: number
  /** 冒頭の休符分の幅（px） */
  introWidth: number
  /** タイムライン全体の幅（px） */
  timelineWidth: number
  /** tick → タイムライン座標（px） */
  tickToX: (tick: number) => number
  /** タイムライン座標（px） → tick */
  xToTick: (x: number) => number
}

export function computeTimelineGeometry(
  midi: MIDIFile | null | undefined,
  zoom: number
): TimelineGeometry {
  const ppqn = midi?.division || DEFAULT_PPQN
  const timeSignature = findTimeSignature(midi)
  const ticksPerMeasure = getTicksPerMeasure(ppqn, timeSignature)
  const maxTick = Math.max(getMaxTick(midi), MIN_TIMELINE_TICKS) + ticksPerMeasure * TAIL_MEASURES
  const introOffsetTicks = -ticksPerMeasure * INTRO_MEASURES
  const pixelsPerTick = TICK_WIDTH * zoom
  const introWidth = -introOffsetTicks * pixelsPerTick
  const timelineWidth = maxTick * pixelsPerTick + introWidth

  return {
    ppqn,
    timeSignature,
    ticksPerMeasure,
    maxTick,
    introOffsetTicks,
    pixelsPerTick,
    introWidth,
    timelineWidth,
    tickToX: (tick) => introWidth + tick * pixelsPerTick,
    xToTick: (x) => (x - introWidth) / pixelsPerTick,
  }
}

export function useTimelineGeometry(
  midi: MIDIFile | null | undefined,
  zoom: number
): TimelineGeometry {
  return React.useMemo(() => computeTimelineGeometry(midi, zoom), [midi, zoom])
}

/** クオンタイズ値（"1/8" など）を tick 数に変換する */
export function getQuantizeTicksFromValue(value: string, ppqn: number, isTriplet: boolean): number {
  const denominator = parseInt(value.split("/")[1], 10) || 4
  const baseTicks = (ppqn * 4) / denominator
  return isTriplet ? (baseTicks * 2) / 3 : baseTicks
}

export interface GridDrawOptions {
  geometry: TimelineGeometry
  /** 可視範囲の左端（タイムライン座標 px） */
  viewStartX: number
  /** 可視範囲の幅（px） */
  width: number
  height: number
  quantizeValue: string
  quantizeTriplet: boolean
  gridVisible: boolean
}

/**
 * 可視範囲 [viewStartX, viewStartX + width] の縦グリッド線（小節線・拍線・クオンタイズ線）を描く。
 * キャンバス座標 = タイムライン座標 - viewStartX。
 */
export function drawTimelineGrid(ctx: CanvasRenderingContext2D, options: GridDrawOptions): void {
  const { geometry, viewStartX, width, height, quantizeValue, quantizeTriplet, gridVisible } =
    options
  const { ticksPerMeasure, ppqn, introOffsetTicks } = geometry

  const firstMeasure = Math.max(
    -INTRO_MEASURES,
    Math.floor(geometry.xToTick(viewStartX) / ticksPerMeasure) - 1
  )
  const lastMeasure = Math.ceil(geometry.xToTick(viewStartX + width) / ticksPerMeasure) + 1

  const strokeVertical = (tick: number, color: string, lineWidth: number) => {
    const x = geometry.tickToX(tick) - viewStartX
    if (x < -1 || x > width + 1) return
    ctx.strokeStyle = color
    ctx.lineWidth = lineWidth
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }

  const isOnGrid = (offset: number, step: number) =>
    Math.abs(offset % step) < 1 || Math.abs((offset % step) - step) < 1

  const quantizeTicks = getQuantizeTicksFromValue(quantizeValue, ppqn, quantizeTriplet)

  for (let measure = firstMeasure; measure <= lastMeasure; measure++) {
    const measureStart = measure * ticksPerMeasure
    if (measureStart < introOffsetTicks) continue

    strokeVertical(measureStart, "#555555", 2)
    if (!gridVisible) continue

    // 拍線（四分音符ごと）
    for (let tick = measureStart + ppqn; tick < measureStart + ticksPerMeasure - 1; tick += ppqn) {
      strokeVertical(tick, "#3a3a3a", 1)
    }

    // クオンタイズ線（小節線・拍線と重なるものは除く）
    for (
      let tick = measureStart + quantizeTicks;
      tick < measureStart + ticksPerMeasure - 1;
      tick += quantizeTicks
    ) {
      if (isOnGrid(tick - measureStart, ppqn)) continue
      strokeVertical(tick, quantizeTriplet ? "#2d3540" : "#2d2d2d", 0.5)
    }
  }
}

/** ノート色（DAW ビュー共通の Logic Pro 風パレット） */
export function getNoteColor(
  velocity: number,
  note: number,
  trackIndex: number,
  mode: NoteColorMode
): { base: string; light: string } {
  if (mode === "velocity") {
    // 8段階のベロシティカラーグラデーション: 濃い青/紫 → 青 → シアン → 緑 → 黄緑 → 黄色 → オレンジ → 赤
    const normalized = velocity / 127
    let hue: number
    let saturation: number
    let lightness: number

    if (normalized < 0.125) {
      hue = 270
      saturation = 75
      lightness = 40 + normalized * 80
    } else if (normalized < 0.25) {
      const t = (normalized - 0.125) / 0.125
      hue = 270 - t * 30
      saturation = 75 + t * 10
      lightness = 50
    } else if (normalized < 0.375) {
      const t = (normalized - 0.25) / 0.125
      hue = 240 - t * 60
      saturation = 85
      lightness = 50 + t * 5
    } else if (normalized < 0.5) {
      const t = (normalized - 0.375) / 0.125
      hue = 180 - t * 40
      saturation = 85 - t * 10
      lightness = 55
    } else if (normalized < 0.625) {
      const t = (normalized - 0.5) / 0.125
      hue = 140 - t * 50
      saturation = 75 + t * 10
      lightness = 55 - t * 5
    } else if (normalized < 0.75) {
      const t = (normalized - 0.625) / 0.125
      hue = 90 - t * 30
      saturation = 85 + t * 10
      lightness = 50 + t * 5
    } else if (normalized < 0.875) {
      const t = (normalized - 0.75) / 0.125
      hue = 60 - t * 30
      saturation = 95
      lightness = 55 - t * 5
    } else {
      const t = (normalized - 0.875) / 0.125
      hue = 30 - t * 30
      saturation = 95 + t * 5
      lightness = 50 - t * 5
    }

    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 10}%)`,
    }
  }

  if (mode === "track") {
    // ゴールデンアングルで色相を分散
    const hue = (trackIndex * 137.5) % 360
    return {
      base: `hsl(${hue}, 75%, 50%)`,
      light: `hsl(${hue}, 75%, 65%)`,
    }
  }

  const hue = ((note % 12) / 12) * 360
  return {
    base: `hsl(${hue}, 80%, 50%)`,
    light: `hsl(${hue}, 80%, 65%)`,
  }
}
