"use client"

import * as React from "react"
import { Clock, Music2, Key, Bookmark, Activity } from "lucide-react"
import { useMIDIStore } from "@/lib/store"
import { cn, formatKeySignature, getKeySignatureName } from "@/lib/utils"

interface ViewerPanelProps {
  className?: string
  scrollLeft?: number
  pianoKeyWidth?: number
  onScroll?: (scrollLeft: number) => void
}

type ViewerTab = "tempo" | "time_signature" | "velocity" | "key_signature" | "marker"

const TABS: Array<{ id: ViewerTab; label: string; icon: React.ComponentType<any> }> = [
  { id: "tempo", label: "テンポ", icon: Clock },
  { id: "time_signature", label: "拍子", icon: Music2 },
  { id: "velocity", label: "ベロシティ", icon: Activity },
  { id: "key_signature", label: "調号", icon: Key },
  { id: "marker", label: "マーカー", icon: Bookmark },
]

const TICK_WIDTH = 0.05 // ピクセル/tick（PianoRollと同じ）
const VIEWER_HEIGHT = 120 // ビュアーの高さ
const INTRO_MEASURES = 3 // 冒頭の休符小節数（PianoRollと同じ）

export const ViewerPanel = React.forwardRef<HTMLDivElement, ViewerPanelProps>(
  function ViewerPanel(
    { className, scrollLeft = 0, pianoKeyWidth = 64, onScroll },
    ref
  ) {
    const { currentData, selectedTrackIndex, zoom, quantizeValue, quantizeTriplet, gridVisible } = useMIDIStore()
    const canvasRef = React.useRef<HTMLCanvasElement>(null)
    const scrollRef = React.useRef<HTMLDivElement>(null)
    
    // 外部refと内部refを結合
    React.useImperativeHandle(ref, () => scrollRef.current as HTMLDivElement)
  const [activeTab, setActiveTab] = React.useState<ViewerTab>("velocity")
  const [dimensions, setDimensions] = React.useState({ width: 0 })

  // 外部からのスクロール位置を反映
  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollLeft
    }
  }, [scrollLeft])

  // スクロールイベントハンドラー
  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget
      onScroll?.(target.scrollLeft)
    },
    [onScroll]
  )

  // 最大tick計算（PianoRollと同じロジック）
  const maxTick = React.useMemo(() => {
    if (!currentData?.tracks) return 1000
    const allTicks = currentData.tracks.flatMap((t: any) => t.events.map((e: any) => e.tick))
    const actualMaxTick = Math.max(...allTicks, 1000)
    const extraTicks = 480 * 4 * 2 // 2小節分の余裕
    return actualMaxTick + extraTicks
  }, [currentData])

  // 拍子記号とPPQNを取得（PianoRollと同じ）
  const { timeSignature, ppqn } = React.useMemo(() => {
    if (!currentData?.tracks) return { timeSignature: { numerator: 4, denominator: 4 }, ppqn: 480 }
    const ppqn = currentData.division || 480
    for (const track of currentData.tracks) {
      for (const event of track.events) {
        if (event.type === "meta" && event.metaType === "time_signature") {
          return {
            timeSignature: {
              numerator: event.data.numerator,
              denominator: event.data.denominator,
            },
            ppqn,
          }
        }
      }
    }
    return { timeSignature: { numerator: 4, denominator: 4 }, ppqn }
  }, [currentData])

  const ticksPerMeasure = React.useMemo(() => {
    return ppqn * timeSignature.numerator * (4 / timeSignature.denominator)
  }, [ppqn, timeSignature])

  // 冒頭の休符分のtickオフセットを計算（PianoRollと同じ）
  const introOffsetTicks = React.useMemo(() => {
    return -ticksPerMeasure * INTRO_MEASURES
  }, [ticksPerMeasure])

  // タイムライン幅を計算（イントロ分も含める、PianoRollと同じ）
  const timelineWidth = React.useMemo(() => {
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    return (maxTick * TICK_WIDTH * zoom) + introWidth
  }, [maxTick, introOffsetTicks, zoom])

  // ベロシティ描画
  const drawVelocity = (ctx: CanvasRenderingContext2D, width: number, zoom: number) => {
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    if (selectedTrackIndex === null || !currentData?.tracks?.[selectedTrackIndex]) return

    const track = currentData.tracks[selectedTrackIndex]
    const activeNotes = new Map<string, any>()

    for (const event of track.events) {
      if (event.type === "note_on" && event.velocity > 0) {
        const key = `${event.channel}-${event.note}`
        activeNotes.set(key, event)
      } else if (event.type === "note_off" || (event.type === "note_on" && event.velocity === 0)) {
        const key = `${event.channel}-${event.note}`
        const noteOn = activeNotes.get(key)

        if (noteOn) {
          // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
          const x = introWidth + noteOn.tick * TICK_WIDTH * zoom
          const barWidth = 4 // 統一された幅
          const barHeight = (noteOn.velocity / 127) * (VIEWER_HEIGHT - 30)
          const y = VIEWER_HEIGHT - 15 - barHeight

          // ノートと同じ色を取得（PianoRollのgetNoteColor関数と同じロジック）
          const colors = getNoteColor(noteOn.velocity, noteOn.note, selectedTrackIndex, "velocity")

          // グラデーション
          const gradient = ctx.createLinearGradient(x, y, x, y + barHeight)
          gradient.addColorStop(0, colors.light)
          gradient.addColorStop(1, colors.base)

          ctx.fillStyle = gradient
          ctx.fillRect(x, y, barWidth, barHeight)

          // 境界線
          ctx.strokeStyle = "rgba(0, 0, 0, 0.3)"
          ctx.lineWidth = 0.5
          ctx.strokeRect(x, y, barWidth, barHeight)

          activeNotes.delete(key)
        }
      }
    }

    // ベースライン
    ctx.strokeStyle = "#404040"
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, VIEWER_HEIGHT - 15)
    ctx.lineTo(width, VIEWER_HEIGHT - 15)
    ctx.stroke()

    // 縦軸ラベル
    ctx.fillStyle = "#808080"
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "left"
    ctx.fillText("Velocity", 5, 15)

    // 目盛り（0, 64, 127）
    ctx.fillStyle = "#808080"
    ctx.font = "9px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "right"
    ctx.fillText("127", width - 5, 25)
    ctx.fillText("64", width - 5, VIEWER_HEIGHT / 2 + 5)
    ctx.fillText("0", width - 5, VIEWER_HEIGHT - 20)
  }

  // テンポ描画
  const drawTempo = (ctx: CanvasRenderingContext2D, width: number, zoom: number) => {
    if (!currentData?.tracks?.[0]) return

    const metaTrack = currentData.tracks[0]
    const events = metaTrack.events || []
    const tempoEvents = events.filter(
      (e: any) => e.type === "set_tempo" || e.meta_type === "set_tempo" || e.metaType === "set_tempo"
    )

    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    for (const event of tempoEvents) {
      // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
      const x = introWidth + event.tick * TICK_WIDTH * zoom
      const bpm = event.data?.bpm || 120

      // 縦線
      ctx.strokeStyle = "#3b82f6"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 30)
      ctx.lineTo(x, VIEWER_HEIGHT - 10)
      ctx.stroke()

      // BPMテキスト
      ctx.fillStyle = "#60a5fa"
      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(`${Math.round(bpm)}`, x, 25)
    }

    // 縦軸ラベル
    ctx.fillStyle = "#808080"
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "left"
    ctx.fillText("BPM", 5, 15)
  }

  // 拍子描画
  const drawTimeSignature = (ctx: CanvasRenderingContext2D, width: number, zoom: number) => {
    if (!currentData?.tracks?.[0]) return

    const metaTrack = currentData.tracks[0]
    const events = metaTrack.events || []
    const timeSignatureEvents = events.filter(
      (e: any) => e.type === "time_signature" || e.meta_type === "time_signature" || e.metaType === "time_signature"
    )

    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    for (const event of timeSignatureEvents) {
      // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
      const x = introWidth + event.tick * TICK_WIDTH * zoom
      const { numerator = 4, denominator = 4 } = event.data || {}

      // 縦線
      ctx.strokeStyle = "#10b981"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 30)
      ctx.lineTo(x, VIEWER_HEIGHT - 10)
      ctx.stroke()

      // 拍子テキスト
      ctx.fillStyle = "#34d399"
      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.textAlign = "center"
      ctx.fillText(`${numerator}/${denominator}`, x, 25)
    }

    // 縦軸ラベル
    ctx.fillStyle = "#808080"
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "left"
    ctx.fillText("拍子", 5, 15)
  }

  // 調号描画
  const drawKeySignature = (ctx: CanvasRenderingContext2D, width: number, zoom: number) => {
    if (!currentData?.tracks?.[0]) return

    const metaTrack = currentData.tracks[0]
    const events = metaTrack.events || []
    const keySignatureEvents = events.filter(
      (e: any) => e.type === "key_signature" || e.meta_type === "key_signature" || e.metaType === "key_signature"
    )

    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    for (const event of keySignatureEvents) {
      // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
      const x = introWidth + event.tick * TICK_WIDTH * zoom
      const { key = "C", mode = "major" } = event.data || {}
      const displayText = formatKeySignature(key, mode)

      // 縦線
      ctx.strokeStyle = "#a855f7"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 30)
      ctx.lineTo(x, VIEWER_HEIGHT - 10)
      ctx.stroke()

      // 背景（視認性向上のため）
      const textWidth = ctx.measureText(displayText).width
      ctx.fillStyle = "rgba(168, 85, 247, 0.1)"
      ctx.fillRect(x - textWidth / 2 - 4, 14, textWidth + 8, 16)

      // 調号テキスト
      ctx.fillStyle = "#a855f7"
      ctx.font = "600 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(displayText, x, 22)
    }

    // 縦軸ラベル
    ctx.fillStyle = "#808080"
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "left"
    ctx.textBaseline = "top"
    ctx.fillText("調号", 5, 15)
  }

  // マーカー描画
  const drawMarker = (ctx: CanvasRenderingContext2D, width: number, zoom: number) => {
    if (!currentData?.tracks?.[0]) return

    const metaTrack = currentData.tracks[0]
    const events = metaTrack.events || []
    const markerEvents = events.filter(
      (e: any) => e.type === "marker" || e.meta_type === "marker" || e.metaType === "marker"
    )

    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    for (const event of markerEvents) {
      // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
      const x = introWidth + event.tick * TICK_WIDTH * zoom
      const text = event.data?.text || event.data?.name || "Marker"

      // 縦線
      ctx.strokeStyle = "#f97316"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 30)
      ctx.lineTo(x, VIEWER_HEIGHT - 10)
      ctx.stroke()

      // マーカーテキスト
      ctx.fillStyle = "#fb923c"
      ctx.font = "600 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.textAlign = "left"
      const truncatedText = text.length > 10 ? text.substring(0, 10) + "..." : text
      ctx.fillText(truncatedText, x + 3, 25)
    }

    // 縦軸ラベル
    ctx.fillStyle = "#808080"
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    ctx.textAlign = "left"
    ctx.fillText("マーカー", 5, 15)
  }

  // コンテナサイズの監視
  React.useEffect(() => {
    if (!scrollRef.current) return
    const resizeObserver = new ResizeObserver((entries) => {
      const { width } = entries[0].contentRect
      setDimensions({ width })
    })
    resizeObserver.observe(scrollRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  // キャンバス描画
  React.useEffect(() => {
    if (!canvasRef.current || !currentData) return

    let rafId: number | null = null

    const draw = () => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext("2d")
      if (!canvas || !ctx) return

      const canvasWidth = Math.max(timelineWidth, dimensions.width - pianoKeyWidth)

      const dpr = window.devicePixelRatio || 1
      canvas.width = canvasWidth * dpr
      canvas.height = VIEWER_HEIGHT * dpr
      ctx.scale(dpr, dpr)

      ctx.fillStyle = "#1a1a1a"
      ctx.fillRect(0, 0, canvasWidth, VIEWER_HEIGHT)

      drawGrid(
        ctx,
        canvasWidth,
        VIEWER_HEIGHT,
        zoom,
        ticksPerMeasure,
        ppqn,
        quantizeValue,
        quantizeTriplet,
        gridVisible,
        introOffsetTicks
      )

      switch (activeTab) {
        case "velocity":
          drawVelocity(ctx, canvasWidth, zoom)
          break
        case "tempo":
          drawTempo(ctx, canvasWidth, zoom)
          break
        case "time_signature":
          drawTimeSignature(ctx, canvasWidth, zoom)
          break
        case "key_signature":
          drawKeySignature(ctx, canvasWidth, zoom)
          break
        case "marker":
          drawMarker(ctx, canvasWidth, zoom)
          break
      }
    }

    rafId = requestAnimationFrame(draw)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  }, [
    activeTab,
    canvasRef,
    currentData,
    dimensions.width,
    drawKeySignature,
    drawMarker,
    drawTempo,
    drawTimeSignature,
    drawVelocity,
    gridVisible,
    introOffsetTicks,
    pianoKeyWidth,
    ppqn,
    quantizeTriplet,
    quantizeValue,
    selectedTrackIndex,
    ticksPerMeasure,
    timelineWidth,
    zoom,
  ])

  return (
    <div className={cn("flex flex-col bg-[#1a1a1a] border-t", className)}>
      {/* タブヘッダー */}
      <div className="flex items-center gap-1 px-2 py-1.5 bg-[#232323] border-b border-[#333333]">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-all",
                isActive
                  ? "bg-[#3a3a3a] text-white shadow-sm"
                  : "text-gray-400 hover:text-gray-200 hover:bg-[#2a2a2a]"
              )}
              title={tab.label}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* ビュアーコンテンツ */}
      <div
        ref={scrollRef}
        className="relative overflow-x-auto overflow-y-hidden"
        style={{ height: VIEWER_HEIGHT }}
        onScroll={handleScroll}
      >
        {/* 左側スペース（ピアノキー幅分）- sticky固定 */}
        <div
          className="sticky left-0 z-10 flex-shrink-0 bg-[#2a2a2a] border-r border-[#404040]"
          style={{ 
            width: pianoKeyWidth,
            height: VIEWER_HEIGHT,
            float: 'left'
          }}
        />

        {/* キャンバス */}
        <div style={{ marginLeft: pianoKeyWidth }}>
          <canvas
            ref={canvasRef}
            className="block"
            style={{
              width: Math.max(timelineWidth, dimensions.width - pianoKeyWidth),
              height: VIEWER_HEIGHT,
            }}
          />
        </div>

        {!currentData && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-500 text-sm">
            MIDIファイルを読み込んでください
          </div>
        )}
      </div>
    </div>
  )
  }
)

// グリッド描画（PianoRollと同じロジック）
function getQuantizeTicksFromValue(
  value: string,
  ppqn: number,
  isTriplet: boolean
): number {
  const denominator = parseInt(value.split("/")[1])
  const baseTicks = (ppqn * 4) / denominator
  return isTriplet ? (baseTicks * 2) / 3 : baseTicks
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  zoom: number,
  ticksPerMeasure: number,
  ppqn: number,
  quantizeValue: string,
  quantizeTriplet: boolean,
  gridVisible: boolean,
  introOffsetTicks: number
) {
  // イントロオフセットをピクセルに変換
  const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom

  if (!gridVisible) {
    const measureWidth = ticksPerMeasure * TICK_WIDTH * zoom
    // イントロ期間の小節線も含める
    for (let measureIndex = -INTRO_MEASURES; measureIndex * measureWidth < width; measureIndex++) {
      const x = introWidth + measureIndex * measureWidth
      if (x >= 0 && x <= width) {
        ctx.strokeStyle = "#555555"
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
    return
  }

  const quantizeTicks = getQuantizeTicksFromValue(quantizeValue, ppqn, quantizeTriplet)
  const gridWidth = quantizeTicks * TICK_WIDTH * zoom
  const measureWidth = ticksPerMeasure * TICK_WIDTH * zoom

  // 小節線（イントロ期間も含める）
  for (let measureIndex = -INTRO_MEASURES; measureIndex * measureWidth < width; measureIndex++) {
    const x = introWidth + measureIndex * measureWidth
    if (x >= 0 && x <= width) {
      ctx.strokeStyle = "#555555"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
  }

  // 拍線（イントロ期間も含める）
  const beatWidth = ppqn * TICK_WIDTH * zoom
  const startTick = introOffsetTicks
  const endTick = (width - introWidth) / (TICK_WIDTH * zoom)
  for (let tick = Math.floor(startTick / ppqn) * ppqn; tick <= endTick; tick += ppqn) {
    const x = introWidth + tick * TICK_WIDTH * zoom
    if (x >= 0 && x <= width) {
      const isMeasureLine = Math.abs((tick - introOffsetTicks) % ticksPerMeasure) < 1
      if (!isMeasureLine) {
        ctx.strokeStyle = "#3a3a3a"
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
  }

  // クオンタイズグリッド線（イントロ期間も含める）
  for (let tick = Math.floor(startTick / quantizeTicks) * quantizeTicks; tick <= endTick; tick += quantizeTicks) {
    const x = introWidth + tick * TICK_WIDTH * zoom
    if (x >= 0 && x <= width) {
      const isMeasureLine = Math.abs((tick - introOffsetTicks) % ticksPerMeasure) < 1
      const isBeatLine = Math.abs((tick - introOffsetTicks) % ppqn) < 1

      if (!isMeasureLine && !isBeatLine) {
        ctx.strokeStyle = quantizeTriplet ? "#2d3540" : "#2d2d2d"
        ctx.lineWidth = 0.5
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
  }
}

// ノート色計算（PianoRollと同じ）
function getNoteColor(
  velocity: number,
  note: number,
  trackIndex: number,
  mode: "velocity" | "track" | "pitch"
): { base: string; light: string } {
  if (mode === "velocity") {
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
  } else if (mode === "track") {
    const hue = (trackIndex * 137.5) % 360
    const saturation = 75
    const lightness = 50
    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 15}%)`,
    }
  } else {
    const noteInOctave = note % 12
    const hue = (noteInOctave / 12) * 360
    const saturation = 80
    const lightness = 50
    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 15}%)`,
    }
  }
}

