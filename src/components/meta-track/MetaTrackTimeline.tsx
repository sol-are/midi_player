"use client"

import * as React from "react"
import { Clock, Music2, Key, Bookmark } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useMIDIStore } from "@/lib/store"
import { cn, formatKeySignature, getKeySignatureName } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"

interface MetaEvent {
  tick: number
  type: string
  data: any
}

interface MetaTrackTimelineProps {
  className?: string
  scrollLeft?: number
}

const TICK_WIDTH = 0.05 // ピクセル/tick（PianoRollと同じ）
const INTRO_MEASURES = 3 // 冒頭の休符小節数（PianoRollと同じ）

export const MetaTrackTimeline = React.memo(function MetaTrackTimeline({
  className,
  scrollLeft = 0,
}: MetaTrackTimelineProps) {
  const { currentData, zoom } = useMIDIStore()
  const scrollRef = React.useRef<HTMLDivElement>(null)

  // 外部からのスクロール位置を反映
  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollLeft
    }
  }, [scrollLeft])

  const metaTrack = currentData?.tracks?.[0]
  const events = metaTrack?.events || []

  // メタイベントの分類
  const tempoEvents = events.filter((e: any) => 
    e.type === "set_tempo" || e.meta_type === "set_tempo"
  )
  const timeSignatureEvents = events.filter((e: any) => 
    e.type === "time_signature" || e.meta_type === "time_signature"
  )
  const keySignatureEvents = events.filter((e: any) => 
    e.type === "key_signature" || e.meta_type === "key_signature"
  )
  const markerEvents = events.filter((e: any) => 
    e.type === "marker" || e.meta_type === "marker"
  )

  // 拍子記号とPPQNを取得（PianoRollと同じロジック）
  const { timeSignature, ppqn } = React.useMemo(() => {
    if (!currentData?.tracks) {
      return { timeSignature: { numerator: 4, denominator: 4 }, ppqn: 480 }
    }

    const derivedPpqn = currentData.division || 480

    for (const track of currentData.tracks) {
      for (const event of track.events) {
        if (event.type === "meta" && event.metaType === "time_signature") {
          return {
            timeSignature: {
              numerator: event.data.numerator,
              denominator: event.data.denominator,
            },
            ppqn: derivedPpqn,
          }
        }
      }
    }

    return { timeSignature: { numerator: 4, denominator: 4 }, ppqn: derivedPpqn }
  }, [currentData])

  // 1小節のtick数を計算（PianoRollと同じ）
  const ticksPerMeasure = React.useMemo(() => {
    // 1拍のtick数 × 拍子の分子
    return ppqn * timeSignature.numerator * (4 / timeSignature.denominator)
  }, [ppqn, timeSignature])

  // 冒頭の休符分のtickオフセットを計算（PianoRollと同じ）
  const introOffsetTicks = React.useMemo(() => {
    return -ticksPerMeasure * INTRO_MEASURES
  }, [ticksPerMeasure])

  // 最大tick（タイムラインの長さ）+ 表示に余裕を持たせる
  const maxTick = React.useMemo(() => {
    const allTicks = currentData.tracks.flatMap((t: any) => 
      t.events.map((e: any) => e.tick)
    )
    const actualMaxTick = Math.max(...allTicks, 1000)
    // 2小節分の余裕を追加（PPQNを480と仮定）
    const extraTicks = 480 * 4 * 2 // PPQN * 4拍 * 2小節
    return actualMaxTick + extraTicks
  }, [currentData])

  const TICK_TO_PX = TICK_WIDTH * zoom
  // タイムライン幅を計算（イントロ分も含める、PianoRollと同じ）
  const timelineWidth = React.useMemo(() => {
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    return (maxTick * TICK_WIDTH * zoom) + introWidth
  }, [maxTick, introOffsetTicks, zoom])

  if (!metaTrack) {
    return null
  }

  return (
    <div className={cn("bg-card", className)}>
      <div className="flex items-center gap-2 px-3 py-2 border-b">
        <Music2 className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">グローバルタイムライン</span>
      </div>
      <div className="overflow-hidden" ref={scrollRef}>
        <div style={{ width: timelineWidth, minHeight: 120 }} className="pl-16">
          {/* テンポマップ */}
          <div className="border-b">
            <div className="flex items-center gap-1 px-2 py-1 bg-muted/20">
              <Clock className="h-3 w-3 text-muted-foreground" />
              <span className="text-[10px] font-medium">テンポ</span>
            </div>
            <div className="relative h-8 px-2 py-1">
              {tempoEvents.map((event: any, idx: number) => {
                // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
                const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
                const x = introWidth + event.tick * TICK_TO_PX
                const bpm = event.data?.bpm || 120
                return (
                  <div
                    key={idx}
                    className="absolute flex flex-col items-start group cursor-pointer"
                    style={{ left: x, top: 0 }}
                    title={`Tick ${event.tick}: ${bpm} BPM`}
                  >
                    <div className="h-6 w-px bg-blue-500 group-hover:bg-blue-600 transition-colors" />
                    <div className="text-[9px] font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap -ml-2">
                      {Math.round(bpm)}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* 拍子トラック */}
          <div className="border-b">
            <div className="flex items-center gap-1 px-2 py-1 bg-muted/20">
              <Music2 className="h-3 w-3 text-muted-foreground" />
              <span className="text-[10px] font-medium">拍子</span>
            </div>
            <div className="relative h-8 px-2 py-1">
              {timeSignatureEvents.map((event: any, idx: number) => {
                // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
                const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
                const x = introWidth + event.tick * TICK_TO_PX
                const { numerator = 4, denominator = 4 } = event.data || {}
                return (
                  <div
                    key={idx}
                    className="absolute flex flex-col items-start group cursor-pointer"
                    style={{ left: x, top: 0 }}
                    title={`Tick ${event.tick}: ${numerator}/${denominator}`}
                  >
                    <div className="h-6 w-px bg-green-500 group-hover:bg-green-600 transition-colors" />
                    <div className="text-[9px] font-medium text-green-600 dark:text-green-400 whitespace-nowrap -ml-2">
                      {numerator}/{denominator}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* キーシグネチャレーン */}
          <div className="border-b">
            <div className="flex items-center gap-1 px-2 py-1 bg-muted/20">
              <Key className="h-3 w-3 text-muted-foreground" />
              <span className="text-[10px] font-medium">調号</span>
            </div>
            <div className="relative h-10 px-2 py-1 overflow-visible">
              {keySignatureEvents.map((event: any, idx: number) => {
                // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
                const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
                const x = introWidth + event.tick * TICK_TO_PX
                const { key = "C", mode = "major" } = event.data || {}
                const displayText = formatKeySignature(key, mode)
                const fullName = getKeySignatureName(key, mode)
                
                return (
                  <div
                    key={idx}
                    className="absolute flex flex-col items-center group cursor-pointer z-10"
                    style={{ left: Math.max(0, x - 12), top: 0 }}
                    title={`Tick ${event.tick}: ${fullName}`}
                  >
                    <div className="h-7 w-px bg-purple-500 group-hover:bg-purple-600 transition-colors shadow-sm" />
                    <div className="text-[10px] font-semibold text-purple-700 dark:text-purple-300 whitespace-nowrap mt-0.5 px-1.5 py-0.5 bg-purple-50 dark:bg-purple-950/50 rounded group-hover:bg-purple-100 dark:group-hover:bg-purple-900/50 transition-colors shadow-sm">
                      {displayText}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* マーカートラック */}
          <div>
            <div className="flex items-center gap-1 px-2 py-1 bg-muted/20">
              <Bookmark className="h-3 w-3 text-muted-foreground" />
              <span className="text-[10px] font-medium">マーカー</span>
            </div>
            <div className="relative h-8 px-2 py-1">
              {markerEvents.map((event: any, idx: number) => {
                // イントロオフセットを考慮してX座標を計算（PianoRollと同じ）
                const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
                const x = introWidth + event.tick * TICK_TO_PX
                const text = event.data?.text || event.data?.name || "Marker"
                return (
                  <div
                    key={idx}
                    className="absolute flex flex-col items-start group cursor-pointer"
                    style={{ left: x, top: 0 }}
                    title={`Tick ${event.tick}: ${text}`}
                  >
                    <div className="h-6 w-px bg-orange-500 group-hover:bg-orange-600 transition-colors" />
                    <div className="text-[9px] font-medium text-orange-600 dark:text-orange-400 whitespace-nowrap max-w-[80px] truncate -ml-2">
                      {text}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})




