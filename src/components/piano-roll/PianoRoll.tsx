"use client"

import * as React from "react"
import { cn, midiNoteToName } from "@/lib/utils"
import { useMIDIStore } from "@/lib/store"
import { MIDIPlaybackEngine } from "@/lib/midi-playback"
import { getTrackByIndex, pairNoteEvents, type NoteEvent } from "@/lib/midi-events"
import {
  drawTimelineGrid,
  getNoteColor,
  useTimelineGeometry,
  type NoteColorMode,
  type TimelineGeometry,
} from "@/lib/piano-roll-geometry"
import { createPlaybackController, registerPlaybackController } from "@/lib/playback-controller"

interface PianoRollProps {
  className?: string
  onScroll?: (scrollLeft: number, scrollTop: number) => void
}

const MEASURE_RULER_HEIGHT = 24 // 小節ルーラーの高さ
const PIANO_KEY_WIDTH = 64 // 左側の鍵盤の幅

// ========================================
// 縦方向の座標系を統一（鍵盤・グリッド・ノート共通）
// ========================================

// 表示するノート範囲（88鍵: A0〜C8）
const UI_MIN_NOTE = 21 // A0
const UI_MAX_NOTE = 108 // C8
const NOTE_RANGE = UI_MAX_NOTE - UI_MIN_NOTE + 1 // 88音

// 1ノート（半音）あたりの高さ
const NOTE_HEIGHT = 16 // ピクセル

// キャンバスの高さ
const CANVAS_HEIGHT = NOTE_RANGE * NOTE_HEIGHT

// グリッド背景色
const GRID_WHITE_KEY_COLOR = "#1a1a1a" // 白鍵行（通常）
const GRID_BLACK_KEY_COLOR = "#121212" // 黒鍵行（少し暗い）
const GRID_C_ROW_COLOR = "#1c1c1c" // C音の行（わずかに明るい）

// 鍵盤背景色
const KEYBOARD_WHITE_BG = "linear-gradient(90deg, #f6f6f6 0%, #fefefe 35%, #f9f9f9 100%)"
const KEYBOARD_WHITE_BG_C = "linear-gradient(90deg, #fafafa 0%, #ffffff 35%, #fcfcfc 100%)"

// 黒鍵のサイズ比率
const BLACK_KEY_HEIGHT_PCT = 0.7 // ノート高さの70%
const BLACK_KEY_WIDTH_PCT = 0.55 // 鍵盤幅の55%

const BLACK_KEY_NOTES = [1, 3, 6, 8, 10]

// MIDIノート番号 → 行インデックス（上から何行目か）
function noteToRowIndex(note: number): number {
  return UI_MAX_NOTE - note
}

// 行インデックス → MIDIノート番号（逆変換）
function rowIndexToNote(rowIndex: number): number {
  return UI_MAX_NOTE - rowIndex
}

/** 左側の鍵盤。静的なので再レンダーを避けるためにメモ化する */
const PianoKeyboard = React.memo(function PianoKeyboard() {
  return (
    <div
      className="sticky left-0 z-20 w-16"
      style={{
        height: CANVAS_HEIGHT,
        backgroundColor: "#2a2a2a",
        borderRight: "1px solid #404040",
      }}
    >
      <div className="relative w-full" style={{ height: CANVAS_HEIGHT, overflow: "hidden" }}>
        {Array.from({ length: NOTE_RANGE }).map((_, rowIndex) => {
          const note = rowIndexToNote(rowIndex)
          const noteInOctave = note % 12
          const isBlackKey = BLACK_KEY_NOTES.includes(noteInOctave)
          const isC = noteInOctave === 0
          const top = rowIndex * NOTE_HEIGHT
          const whiteBg = isC ? KEYBOARD_WHITE_BG_C : KEYBOARD_WHITE_BG
          const blackKeyHeight = NOTE_HEIGHT * BLACK_KEY_HEIGHT_PCT

          return (
            <div key={note} className="absolute inset-x-0" style={{ top, height: NOTE_HEIGHT, overflow: "hidden" }}>
              {/* 白鍵背景 */}
              <div
                className="absolute inset-0"
                style={{ background: whiteBg, boxShadow: "inset 0 0 2px rgba(0,0,0,0.08)" }}
              />

              {/* 黒鍵 */}
              {isBlackKey && (
                <div
                  className="absolute left-0 pointer-events-none"
                  style={{
                    top: (NOTE_HEIGHT - blackKeyHeight) / 2,
                    height: blackKeyHeight,
                    width: `${BLACK_KEY_WIDTH_PCT * 100}%`,
                    background: "linear-gradient(90deg, #111 0%, #222 60%, #333 100%)",
                    boxShadow: "inset -2px 0 4px rgba(0,0,0,0.6), 0 1px 1px rgba(0,0,0,0.7)",
                    borderRight: "1px solid rgba(0,0,0,0.9)",
                    borderRadius: "0 0 3px 0",
                    zIndex: 2,
                  }}
                />
              )}

              {/* Cラベル */}
              {isC && (
                <span
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-semibold"
                  style={{
                    color: "#999",
                    textShadow: "0 0.5px 1px rgba(255,255,255,0.9)",
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    zIndex: 3,
                  }}
                >
                  {midiNoteToName(note)}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
})

export const PianoRoll = React.forwardRef<HTMLDivElement, PianoRollProps>(function PianoRoll(
  { className, onScroll },
  ref
) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => containerRef.current as HTMLDivElement)

  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const rulerCanvasRef = React.useRef<HTMLCanvasElement>(null)
  const rulerPlayheadRef = React.useRef<HTMLDivElement>(null)
  const mainPlayheadRef = React.useRef<HTMLDivElement>(null)

  const currentData = useMIDIStore((state) => state.currentData)
  const selectedTrackIndex = useMIDIStore((state) => state.selectedTrackIndex)
  const zoom = useMIDIStore((state) => state.zoom)
  const noteColorMode = useMIDIStore((state) => state.noteColorMode)
  const quantizeValue = useMIDIStore((state) => state.quantizeValue)
  const quantizeTriplet = useMIDIStore((state) => state.quantizeTriplet)
  const gridVisible = useMIDIStore((state) => state.gridVisible)
  const isPlaying = useMIDIStore((state) => state.playback.isPlaying)
  const isPaused = useMIDIStore((state) => state.playback.isPaused)
  // ストア上の tick は間引かれている（描画は 60fps の currentTickRef を使う）
  const storeTick = useMIDIStore((state) => state.playback.currentTick)
  const setPlayback = useMIDIStore((state) => state.setPlayback)

  const [dimensions, setDimensions] = React.useState({ width: 0, height: 0 })
  const [scrollLeft, setScrollLeft] = React.useState(0)
  const currentTickRef = React.useRef<number>(0)

  const geometry = useTimelineGeometry(currentData, zoom)
  const viewportWidth = Math.max(dimensions.width - PIANO_KEY_WIDTH, 0)

  const selectedTrack = React.useMemo(
    () => getTrackByIndex(currentData, selectedTrackIndex),
    [currentData, selectedTrackIndex]
  )
  const notes = React.useMemo(
    () => (selectedTrack ? pairNoteEvents(selectedTrack.events, selectedTrack.index) : []),
    [selectedTrack]
  )

  // 再生エンジンのセットアップ（選択トラックのノートのみ再生）
  React.useEffect(() => {
    if (!currentData || !selectedTrack) return

    const engine = new MIDIPlaybackEngine()
    engine.loadMIDIData(currentData, notes)

    const controller = createPlaybackController({
      engine,
      introOffsetTick: geometry.introOffsetTicks,
      setPlayback,
      onTick: (tick) => {
        currentTickRef.current = tick
      },
    })

    currentTickRef.current = geometry.introOffsetTicks
    setPlayback({
      currentTick: geometry.introOffsetTicks,
      duration: geometry.maxTick,
      isPlaying: false,
      isPaused: false,
    })
    registerPlaybackController("piano-roll", controller)

    return () => {
      registerPlaybackController("piano-roll", null)
      controller.dispose()
    }
  }, [currentData, selectedTrack, notes, geometry.introOffsetTicks, geometry.maxTick, setPlayback])

  // 自動スクロール（Logic Pro風）: プレイヘッドが画面中央付近に来るようにする
  React.useEffect(() => {
    const container = containerRef.current
    if (!container || !isPlaying || viewportWidth <= 0) return

    const playheadX = geometry.tickToX(storeTick)
    const targetScrollLeft = playheadX - viewportWidth / 2

    if (Math.abs(targetScrollLeft - container.scrollLeft) > viewportWidth / 4) {
      container.scrollTo({ left: Math.max(0, targetScrollLeft), behavior: "smooth" })
    }
  }, [storeTick, isPlaying, geometry, viewportWidth])

  // コンテナサイズの監視
  React.useEffect(() => {
    if (!containerRef.current) return

    const resizeObserver = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })

    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget
      setScrollLeft(target.scrollLeft)
      onScroll?.(target.scrollLeft, target.scrollTop)
    },
    [onScroll]
  )

  // 小節ルーラーの描画（可視範囲のみ）
  React.useEffect(() => {
    const canvas = rulerCanvasRef.current
    if (!canvas || !currentData || viewportWidth <= 0) return

    let rafId: number | null = requestAnimationFrame(() => {
      rafId = null
      const ctx = canvas.getContext("2d")
      if (!ctx) return

      const dpr = window.devicePixelRatio || 1
      canvas.width = viewportWidth * dpr
      canvas.height = MEASURE_RULER_HEIGHT * dpr
      ctx.scale(dpr, dpr)

      const gradient = ctx.createLinearGradient(0, 0, 0, MEASURE_RULER_HEIGHT)
      gradient.addColorStop(0, "#323232")
      gradient.addColorStop(1, "#2a2a2a")
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, viewportWidth, MEASURE_RULER_HEIGHT)

      const { ticksPerMeasure } = geometry
      const firstVisibleMeasure = Math.floor(geometry.xToTick(scrollLeft) / ticksPerMeasure)
      const lastVisibleMeasure = Math.ceil(geometry.xToTick(scrollLeft + viewportWidth) / ticksPerMeasure) + 1

      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.fillStyle = "#b0b0b0"
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"

      for (let i = firstVisibleMeasure; i <= lastVisibleMeasure; i++) {
        const x = geometry.tickToX(i * ticksPerMeasure) - scrollLeft

        ctx.strokeStyle = "#505050"
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, MEASURE_RULER_HEIGHT)
        ctx.stroke()

        // イントロ期間は -3, -2, -1、本編は 1, 2, 3... と表示
        ctx.fillText(i < 0 ? `${i}` : `${i + 1}`, x + 6, MEASURE_RULER_HEIGHT / 2)
      }

      ctx.strokeStyle = "#404040"
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, MEASURE_RULER_HEIGHT - 0.5)
      ctx.lineTo(viewportWidth, MEASURE_RULER_HEIGHT - 0.5)
      ctx.stroke()
    })

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  }, [currentData, geometry, viewportWidth, scrollLeft])

  // ルーラーのプレイヘッド（CSS transform・60fps）
  React.useEffect(() => {
    const playheadElement = rulerPlayheadRef.current
    if (!playheadElement) return

    const timeDisplayElement = playheadElement.querySelector(".time-display") as HTMLElement | null
    let rafId: number | null = null
    let lastTick = Number.NaN
    let lastTimeText = ""
    const { ticksPerMeasure, timeSignature } = geometry
    const ticksPerBeat = ticksPerMeasure / timeSignature.numerator

    const update = () => {
      const currentTick = currentTickRef.current

      if (currentTick !== lastTick) {
        lastTick = currentTick
        const playheadX = geometry.tickToX(currentTick) - scrollLeft
        playheadElement.style.transform = `translate3d(${playheadX}px, 0, 0)`

        const isVisible = playheadX >= -20 && playheadX <= viewportWidth + 20
        playheadElement.style.opacity = isVisible ? "1" : "0"

        if (isVisible && timeDisplayElement) {
          let timeText = "-"
          if (currentTick >= 0) {
            const currentMeasure = Math.floor(currentTick / ticksPerMeasure) + 1
            const currentBeat = Math.floor((currentTick % ticksPerMeasure) / ticksPerBeat) + 1
            timeText = `${currentMeasure}.${currentBeat}`
          }
          if (timeText !== lastTimeText) {
            timeDisplayElement.textContent = timeText
            lastTimeText = timeText
          }
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(update)
      }
    }

    rafId = requestAnimationFrame(update)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  }, [geometry, viewportWidth, scrollLeft, isPlaying, isPaused])

  // 静的なピアノロールの描画（グリッドとノート）。可視範囲だけを描き、スクロールに追従させる
  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !currentData || viewportWidth <= 0) return

    const ctx = canvas.getContext("2d", { alpha: false })
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const targetWidth = Math.round(viewportWidth * dpr)
    const targetHeight = Math.round(CANVAS_HEIGHT * dpr)
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth
      canvas.height = targetHeight
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    canvas.style.transform = `translate3d(${scrollLeft}px, 0, 0)`

    drawRowBackgrounds(ctx, viewportWidth)
    drawTimelineGrid(ctx, {
      geometry,
      viewStartX: scrollLeft,
      width: viewportWidth,
      height: CANVAS_HEIGHT,
      quantizeValue,
      quantizeTriplet,
      gridVisible,
    })

    if (selectedTrack) {
      drawNotes(ctx, notes, geometry, scrollLeft, viewportWidth, noteColorMode)
    }
  }, [
    currentData,
    selectedTrack,
    notes,
    geometry,
    scrollLeft,
    viewportWidth,
    noteColorMode,
    quantizeValue,
    quantizeTriplet,
    gridVisible,
  ])

  // メインプレイヘッド（CSS transform・60fps）
  React.useEffect(() => {
    const playheadElement = mainPlayheadRef.current
    if (!playheadElement) return

    let rafId: number | null = null
    let lastTick = Number.NaN

    const update = () => {
      const currentTick = currentTickRef.current
      if (currentTick !== lastTick) {
        lastTick = currentTick
        playheadElement.style.transform = `translate3d(${geometry.tickToX(currentTick)}px, 0, 0)`
        playheadElement.style.opacity = "1"
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(update)
      }
    }

    rafId = requestAnimationFrame(update)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  }, [geometry, isPlaying, isPaused])

  const timelineWidth = Math.max(geometry.timelineWidth, viewportWidth)

  return (
    <div
      className={cn("relative overflow-auto", className)}
      ref={containerRef}
      onScroll={handleScroll}
      style={{ backgroundColor: "#1a1a1a" }}
    >
      {/* 小節ルーラー（上部） */}
      <div className="sticky top-0 left-0 z-30 flex" style={{ height: MEASURE_RULER_HEIGHT }}>
        {/* 左上コーナー（ピアノキー幅分のスペース） */}
        <div
          className="w-16 border-r shrink-0"
          style={{
            background: "linear-gradient(180deg, #323232 0%, #2a2a2a 100%)",
            borderColor: "#404040",
          }}
        />

        <div className="flex-1 relative">
          <canvas
            ref={rulerCanvasRef}
            className="block"
            style={{ width: viewportWidth, height: MEASURE_RULER_HEIGHT }}
          />

          {/* ルーラープレイヘッド */}
          <div
            ref={rulerPlayheadRef}
            className="absolute pointer-events-none"
            style={{
              top: 0,
              left: 0,
              width: 0,
              height: MEASURE_RULER_HEIGHT,
              willChange: "transform",
              transition: "opacity 0.15s ease",
              opacity: 1,
            }}
          >
            {/* 三角形 */}
            <div
              style={{
                position: "absolute",
                bottom: 0,
                left: -7,
                width: 0,
                height: 0,
                borderLeft: "6px solid transparent",
                borderRight: "6px solid transparent",
                borderBottom: "8px solid #ff3b30",
              }}
            />
            {/* 時間表示 */}
            <div
              className="time-display absolute"
              style={{
                bottom: 11,
                left: -1,
                transform: "translateX(-50%)",
                fontSize: "10px",
                fontWeight: 600,
                color: "#ff3b30",
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                whiteSpace: "nowrap",
                textShadow: "0 1px 2px rgba(0,0,0,0.8)",
              }}
            >
              -
            </div>
          </div>
        </div>
      </div>

      {/* ピアノキー（左側） */}
      <PianoKeyboard />

      {/* タイムライン（スクロール幅を決めるスペーサー）。キャンバスは可視範囲の幅だけ確保して追従させる */}
      <div
        className="absolute left-16"
        style={{ top: MEASURE_RULER_HEIGHT, width: timelineWidth, height: CANVAS_HEIGHT }}
      >
        <canvas
          ref={canvasRef}
          className="block absolute left-0 top-0"
          style={{ width: viewportWidth, height: CANVAS_HEIGHT, willChange: "transform" }}
        />

        {/* メインプレイヘッド */}
        <div
          ref={mainPlayheadRef}
          className="absolute top-0 pointer-events-none"
          style={{
            left: -2,
            width: 2,
            height: CANVAS_HEIGHT,
            backgroundColor: "#ff3b30",
            boxShadow: "0 0 4px rgba(255, 59, 48, 0.8)",
            willChange: "transform",
            transition: "opacity 0.15s ease",
            opacity: 1,
          }}
        />
      </div>

      {!currentData && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ color: "#888888" }}>
          MIDIファイルを読み込んでください
        </div>
      )}
    </div>
  )
})

/** 行背景（白鍵/黒鍵/C）と行の仕切り線 */
function drawRowBackgrounds(ctx: CanvasRenderingContext2D, width: number) {
  for (let rowIndex = 0; rowIndex < NOTE_RANGE; rowIndex++) {
    const y = rowIndex * NOTE_HEIGHT
    const noteInOctave = rowIndexToNote(rowIndex) % 12
    const isBlackKey = BLACK_KEY_NOTES.includes(noteInOctave)
    const isC = noteInOctave === 0

    ctx.fillStyle = isC ? GRID_C_ROW_COLOR : isBlackKey ? GRID_BLACK_KEY_COLOR : GRID_WHITE_KEY_COLOR
    ctx.fillRect(0, y, width, NOTE_HEIGHT)
  }

  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)"
  ctx.lineWidth = 0.5
  for (let rowIndex = 0; rowIndex <= NOTE_RANGE; rowIndex++) {
    const y = rowIndex * NOTE_HEIGHT + 0.5 // アンチエイリアス対策で 0.5 オフセット
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
}

/** 可視範囲内のノートを Logic Pro 風に描く */
function drawNotes(
  ctx: CanvasRenderingContext2D,
  notes: NoteEvent[],
  geometry: TimelineGeometry,
  viewStartX: number,
  viewWidth: number,
  colorMode: NoteColorMode
) {
  for (const note of notes) {
    const x = geometry.tickToX(note.startTick) - viewStartX
    const width = Math.max((note.endTick - note.startTick) * geometry.pixelsPerTick, 2)
    if (x + width < 0 || x > viewWidth) continue

    const y = noteToRowIndex(note.note) * NOTE_HEIGHT
    const height = NOTE_HEIGHT
    const colors = getNoteColor(note.velocity, note.note, note.trackIndex, colorMode)

    // メインカラーのグラデーション
    const gradient = ctx.createLinearGradient(x, y, x, y + height)
    gradient.addColorStop(0, colors.light)
    gradient.addColorStop(0.4, colors.base)
    gradient.addColorStop(1, colors.base)
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, width, height)

    // 上部ハイライト（光沢）
    const highlightGradient = ctx.createLinearGradient(x, y, x, y + height * 0.35)
    highlightGradient.addColorStop(0, "rgba(255, 255, 255, 0.35)")
    highlightGradient.addColorStop(0.5, "rgba(255, 255, 255, 0.15)")
    highlightGradient.addColorStop(1, "rgba(255, 255, 255, 0)")
    ctx.fillStyle = highlightGradient
    ctx.fillRect(x, y, width, height * 0.35)

    // 下部の影（立体感）
    const shadowGradient = ctx.createLinearGradient(x, y + height * 0.7, x, y + height)
    shadowGradient.addColorStop(0, "rgba(0, 0, 0, 0)")
    shadowGradient.addColorStop(1, "rgba(0, 0, 0, 0.2)")
    ctx.fillStyle = shadowGradient
    ctx.fillRect(x, y + height * 0.7, width, height * 0.3)

    // 境界線
    ctx.strokeStyle = "rgba(0, 0, 0, 0.4)"
    ctx.lineWidth = 0.5
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)

    // 内側の明るいフレーム
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)"
    ctx.lineWidth = 0.5
    ctx.strokeRect(x + 1, y + 1, width - 2, 1)
  }
}
