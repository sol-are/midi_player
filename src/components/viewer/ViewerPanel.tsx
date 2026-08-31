"use client"

import * as React from "react"
import { Clock, Music2, Key, Bookmark, Activity } from "lucide-react"
import { useMIDIStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import {
  getBpmFromEvent,
  getTimeSignatureFromEvent,
  getTrackByIndex,
  isMetaEvent,
  pairNoteEvents,
  type NoteEvent,
} from "@/lib/midi-events"
import { formatKeyName } from "@/lib/key-signature"
import { drawTimelineGrid, getNoteColor, useTimelineGeometry, type TimelineGeometry } from "@/lib/piano-roll-geometry"
import type { MIDIEvent } from "@/types/midi"

interface ViewerPanelProps {
  className?: string
  scrollLeft?: number
  pianoKeyWidth?: number
  onScroll?: (scrollLeft: number) => void
}

type ViewerTab = "tempo" | "time_signature" | "velocity" | "key_signature" | "marker"

const TABS: Array<{ id: ViewerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "tempo", label: "テンポ", icon: Clock },
  { id: "time_signature", label: "拍子", icon: Music2 },
  { id: "velocity", label: "ベロシティ", icon: Activity },
  { id: "key_signature", label: "調号", icon: Key },
  { id: "marker", label: "マーカー", icon: Bookmark },
]

const VIEWER_HEIGHT = 120 // ビュアーの高さ
const LABEL_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"

/** メタイベントのレーン（テンポ・拍子・調号・マーカー）は値と色だけが違うので表で持つ */
interface MetaLane {
  metaType: string
  stroke: string
  textFill: string
  axisLabel: string
  font: string
  align: CanvasTextAlign
  /** ラベルの背景を敷く（調号のように短い文字の視認性を上げる） */
  withBackground?: boolean
  format: (event: MIDIEvent) => string
}

const META_LANES: Record<Exclude<ViewerTab, "velocity">, MetaLane> = {
  tempo: {
    metaType: "set_tempo",
    stroke: "#3b82f6",
    textFill: "#60a5fa",
    axisLabel: "BPM",
    font: `600 11px ${LABEL_FONT}`,
    align: "center",
    format: (event) => `${Math.round(getBpmFromEvent(event) ?? 120)}`,
  },
  time_signature: {
    metaType: "time_signature",
    stroke: "#10b981",
    textFill: "#34d399",
    axisLabel: "拍子",
    font: `600 11px ${LABEL_FONT}`,
    align: "center",
    format: (event) => {
      const signature = getTimeSignatureFromEvent(event)
      return signature ? `${signature.numerator}/${signature.denominator}` : "4/4"
    },
  },
  key_signature: {
    metaType: "key_signature",
    stroke: "#a855f7",
    textFill: "#a855f7",
    axisLabel: "調号",
    font: `600 12px ${LABEL_FONT}`,
    align: "center",
    withBackground: true,
    format: (event) => formatKeyName(event.data?.key ?? "C", event.data?.mode === "minor" ? "minor" : "major"),
  },
  marker: {
    metaType: "marker",
    stroke: "#f97316",
    textFill: "#fb923c",
    axisLabel: "マーカー",
    font: `600 10px ${LABEL_FONT}`,
    align: "left",
    format: (event) => {
      const text: string = event.data?.text || event.data?.name || "Marker"
      return text.length > 10 ? `${text.substring(0, 10)}...` : text
    },
  },
}

export const ViewerPanel = React.forwardRef<HTMLDivElement, ViewerPanelProps>(function ViewerPanel(
  { className, scrollLeft = 0, pianoKeyWidth = 64, onScroll },
  ref
) {
  const currentData = useMIDIStore((state) => state.currentData)
  const selectedTrackIndex = useMIDIStore((state) => state.selectedTrackIndex)
  const zoom = useMIDIStore((state) => state.zoom)
  const quantizeValue = useMIDIStore((state) => state.quantizeValue)
  const quantizeTriplet = useMIDIStore((state) => state.quantizeTriplet)
  const gridVisible = useMIDIStore((state) => state.gridVisible)

  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => scrollRef.current as HTMLDivElement)

  const [activeTab, setActiveTab] = React.useState<ViewerTab>("velocity")
  const [dimensions, setDimensions] = React.useState({ width: 0 })
  const [viewStart, setViewStart] = React.useState(0)

  const geometry = useTimelineGeometry(currentData, zoom)
  const viewportWidth = Math.max(dimensions.width - pianoKeyWidth, 0)

  const selectedTrack = React.useMemo(
    () => getTrackByIndex(currentData, selectedTrackIndex),
    [currentData, selectedTrackIndex]
  )
  const notes = React.useMemo(
    () => (selectedTrack ? pairNoteEvents(selectedTrack.events, selectedTrack.index) : []),
    [selectedTrack]
  )

  // 外部（ピアノロール）からのスクロール位置を反映
  React.useEffect(() => {
    const element = scrollRef.current
    if (element && Math.abs(element.scrollLeft - scrollLeft) > 1) {
      element.scrollLeft = scrollLeft
    }
  }, [scrollLeft])

  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget
      setViewStart(target.scrollLeft)
      onScroll?.(target.scrollLeft)
    },
    [onScroll]
  )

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

  // キャンバス描画（可視範囲だけを描き、スクロールに追従させる）
  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !currentData || viewportWidth <= 0) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const targetWidth = Math.round(viewportWidth * dpr)
    const targetHeight = Math.round(VIEWER_HEIGHT * dpr)
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth
      canvas.height = targetHeight
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    canvas.style.transform = `translate3d(${viewStart}px, 0, 0)`

    ctx.fillStyle = "#1a1a1a"
    ctx.fillRect(0, 0, viewportWidth, VIEWER_HEIGHT)

    drawTimelineGrid(ctx, {
      geometry,
      viewStartX: viewStart,
      width: viewportWidth,
      height: VIEWER_HEIGHT,
      quantizeValue,
      quantizeTriplet,
      gridVisible,
    })

    if (activeTab === "velocity") {
      drawVelocityLane(ctx, notes, selectedTrack?.index ?? 0, geometry, viewStart, viewportWidth)
    } else {
      const metaTrackEvents = currentData.tracks?.[0]?.events ?? []
      drawMetaLane(ctx, META_LANES[activeTab], metaTrackEvents, geometry, viewStart, viewportWidth)
    }
  }, [
    activeTab,
    currentData,
    selectedTrack,
    notes,
    geometry,
    viewStart,
    viewportWidth,
    quantizeValue,
    quantizeTriplet,
    gridVisible,
  ])

  const timelineWidth = Math.max(geometry.timelineWidth, viewportWidth)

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
                  ? "bg-[#3a3a3a] text-white shadow-xs"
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
          className="sticky left-0 z-10 shrink-0 bg-[#2a2a2a] border-r border-[#404040]"
          style={{
            width: pianoKeyWidth,
            height: VIEWER_HEIGHT,
            float: "left",
          }}
        />

        {/* タイムライン（スクロール幅を決めるスペーサー） */}
        <div className="relative" style={{ marginLeft: pianoKeyWidth, width: timelineWidth, height: VIEWER_HEIGHT }}>
          <canvas
            ref={canvasRef}
            className="block absolute left-0 top-0"
            style={{ width: viewportWidth, height: VIEWER_HEIGHT, willChange: "transform" }}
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
})

function drawAxisLabel(ctx: CanvasRenderingContext2D, label: string) {
  ctx.fillStyle = "#808080"
  ctx.font = `10px ${LABEL_FONT}`
  ctx.textAlign = "left"
  ctx.textBaseline = "alphabetic"
  ctx.fillText(label, 5, 15)
}

function drawVelocityLane(
  ctx: CanvasRenderingContext2D,
  notes: NoteEvent[],
  trackIndex: number,
  geometry: TimelineGeometry,
  viewStartX: number,
  viewWidth: number
) {
  const barWidth = 4
  const baselineY = VIEWER_HEIGHT - 15

  for (const note of notes) {
    const x = geometry.tickToX(note.startTick) - viewStartX
    if (x + barWidth < 0 || x > viewWidth) continue

    const barHeight = (note.velocity / 127) * (VIEWER_HEIGHT - 30)
    const y = baselineY - barHeight
    const colors = getNoteColor(note.velocity, note.note, trackIndex, "velocity")

    const gradient = ctx.createLinearGradient(x, y, x, y + barHeight)
    gradient.addColorStop(0, colors.light)
    gradient.addColorStop(1, colors.base)
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, barWidth, barHeight)

    ctx.strokeStyle = "rgba(0, 0, 0, 0.3)"
    ctx.lineWidth = 0.5
    ctx.strokeRect(x, y, barWidth, barHeight)
  }

  // ベースライン
  ctx.strokeStyle = "#404040"
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, baselineY)
  ctx.lineTo(viewWidth, baselineY)
  ctx.stroke()

  drawAxisLabel(ctx, "Velocity")

  // 目盛り（0, 64, 127）
  ctx.fillStyle = "#808080"
  ctx.font = `9px ${LABEL_FONT}`
  ctx.textAlign = "right"
  ctx.fillText("127", viewWidth - 5, 25)
  ctx.fillText("64", viewWidth - 5, VIEWER_HEIGHT / 2 + 5)
  ctx.fillText("0", viewWidth - 5, VIEWER_HEIGHT - 20)
}

function drawMetaLane(
  ctx: CanvasRenderingContext2D,
  lane: MetaLane,
  events: MIDIEvent[],
  geometry: TimelineGeometry,
  viewStartX: number,
  viewWidth: number
) {
  for (const event of events) {
    if (!isMetaEvent(event, lane.metaType)) continue

    const x = geometry.tickToX(event.tick) - viewStartX
    if (x < -100 || x > viewWidth + 100) continue

    ctx.strokeStyle = lane.stroke
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x, 30)
    ctx.lineTo(x, VIEWER_HEIGHT - 10)
    ctx.stroke()

    const label = lane.format(event)
    ctx.font = lane.font
    ctx.textAlign = lane.align
    ctx.textBaseline = "alphabetic"

    if (lane.withBackground) {
      const textWidth = ctx.measureText(label).width
      ctx.fillStyle = "rgba(168, 85, 247, 0.1)"
      ctx.fillRect(x - textWidth / 2 - 4, 14, textWidth + 8, 16)
    }

    ctx.fillStyle = lane.textFill
    ctx.fillText(label, lane.align === "left" ? x + 3 : x, 25)
  }

  drawAxisLabel(ctx, lane.axisLabel)
}
