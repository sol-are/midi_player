"use client"

import * as React from "react"
import { Play, Pause, SkipBack, ZoomIn, ZoomOut, Palette, Grid3x3, Music, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useMIDIStore, NoteColorMode, QuantizeValue, ViewerMode } from "@/lib/store"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { getPlaybackController } from "@/lib/playback-controller"
import { cn } from "@/lib/utils"

export const ControlPanel = React.memo(function ControlPanel() {
  const zoom = useMIDIStore((state) => state.zoom)
  const setZoom = useMIDIStore((state) => state.setZoom)
  const noteColorMode = useMIDIStore((state) => state.noteColorMode)
  const setNoteColorMode = useMIDIStore((state) => state.setNoteColorMode)
  const quantizeValue = useMIDIStore((state) => state.quantizeValue)
  const quantizeTriplet = useMIDIStore((state) => state.quantizeTriplet)
  const gridVisible = useMIDIStore((state) => state.gridVisible)
  const setQuantizeValue = useMIDIStore((state) => state.setQuantizeValue)
  const setQuantizeTriplet = useMIDIStore((state) => state.setQuantizeTriplet)
  const toggleGridVisible = useMIDIStore((state) => state.toggleGridVisible)
  const viewerMode = useMIDIStore((state) => state.viewerMode)
  const setViewerMode = useMIDIStore((state) => state.setViewerMode)
  const isPlaying = useMIDIStore((state) => state.playback.isPlaying)
  const hasData = useMIDIStore((state) => state.currentData !== null)
  const seeMusicShowNoteNames = useMIDIStore((state) => state.seeMusicShowNoteNames)
  const toggleSeeMusicNoteNames = useMIDIStore((state) => state.toggleSeeMusicNoteNames)

  const handleZoomIn = React.useCallback(() => setZoom(zoom * 1.2), [zoom, setZoom])
  const handleZoomOut = React.useCallback(() => setZoom(zoom / 1.2), [zoom, setZoom])

  const handleReset = React.useCallback(() => {
    const controller = getPlaybackController(viewerMode)

    if (controller) {
      controller.stop()
    } else if (viewerMode === "piano-roll") {
      // DAWモードで再生エンジンが無い場合はズームリセット
      setZoom(1.0)
    }
  }, [viewerMode, setZoom])

  const handlePlayPause = React.useCallback(async () => {
    const controller = getPlaybackController(viewerMode)
    if (!controller) return

    if (isPlaying) {
      controller.pause()
    } else {
      await controller.play()
    }
  }, [viewerMode, isPlaying])

  const colorModeLabels: Record<NoteColorMode, string> = {
    velocity: 'ベロシティ',
    track: 'トラック',
    pitch: 'ピッチ'
  }

  const quantizeValues: QuantizeValue[] = ["1/1", "1/2", "1/4", "1/8", "1/16", "1/32", "1/64"]

  const viewerModes: Array<{
    value: ViewerMode
    label: string
    caption: string
    icon: React.ComponentType<{ className?: string }>
  }> = [
    { value: "piano-roll", label: "DAW", caption: "Logicスタイル", icon: Music },
    { value: "seemusic", label: "seeMusic", caption: "ビジュアル演出", icon: Sparkles },
  ]

  return (
    <div className="border-b border-white/10 bg-[#0f1116]/85 backdrop-blur-xl">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center gap-0.5 rounded-full bg-white/5 px-0.5 py-0.5 shadow-inner shadow-black/40 ring-1 ring-white/10">
            {viewerModes.map((mode) => {
              const Icon = mode.icon
              const isActive = viewerMode === mode.value
              return (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => setViewerMode(mode.value)}
                  className={cn(
                    "group flex items-center gap-1.5 rounded-full px-3 py-1.5 text-left transition-all duration-200",
                    isActive
                      ? "bg-linear-to-r from-sky-500/80 via-indigo-500/80 to-purple-500/80 text-white shadow-md shadow-sky-500/30"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  )}
                  title={mode.caption}
                >
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-200",
                      isActive ? "scale-110 drop-shadow-[0_0_8px_rgba(56,189,248,0.6)]" : "opacity-80"
                    )}
                  />
                  <span className="text-xs font-semibold tracking-tight">
                    {mode.label}
                  </span>
                </button>
              )
            })}
            <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/5" />
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleReset}
              aria-label="最初に戻る"
              disabled={!hasData}
              className="h-7 w-7 rounded-full bg-white/5 text-slate-200 shadow-inner shadow-black/30 transition hover:bg-white/10 disabled:opacity-40"
              title={viewerMode === "piano-roll" ? "最初に戻る / ズームリセット" : "最初に戻る"}
            >
              <SkipBack className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handlePlayPause}
              aria-label={isPlaying ? "一時停止" : "再生"}
              disabled={!hasData}
              className={cn(
                "h-8 w-8 rounded-full bg-white/5 text-slate-200 shadow-inner shadow-black/30 transition hover:bg-white/10 disabled:opacity-40",
                isPlaying && "bg-sky-500/25 text-white hover:bg-sky-500/30"
              )}
              title={viewerMode === "piano-roll" ? "MIDI再生 (Logic Pro風)" : "MIDI再生 (seeMusic風)"}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewerMode === "piano-roll" && (
            <div className="flex items-center gap-1.5 rounded-lg border border-white/5 bg-white/5 px-2 py-1 shadow-inner shadow-black/20 backdrop-blur-sm">
              <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-400">
                GRID
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 rounded-md border border-white/10 bg-black/30 px-2 font-mono text-xs text-slate-100 transition hover:bg-white/10 focus-visible:ring-0 focus-visible:ring-offset-0"
                  >
                    {quantizeValue}
                    {quantizeTriplet ? "T" : ""}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-[100px] border border-white/10 bg-[#12131a]/95 p-1 text-slate-100 backdrop-blur-xl">
                  {quantizeValues.map((value) => {
                    const isSelected = value === quantizeValue
                    return (
                      <DropdownMenuItem
                        key={value}
                        onClick={() => setQuantizeValue(value)}
                        className={cn(
                          "rounded-md px-2 py-1 text-xs font-mono uppercase tracking-wide transition focus-visible:ring-0 focus-visible:ring-offset-0",
                          isSelected
                            ? "bg-sky-500/20 text-sky-100"
                            : "hover:bg-sky-500/10 hover:text-sky-100"
                        )}
                      >
                        {value}
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setQuantizeTriplet(!quantizeTriplet)}
                aria-label="トリプレット"
                className={cn(
                  "h-6 w-6 rounded-md text-xs font-bold transition",
                  quantizeTriplet
                    ? "bg-sky-500/25 text-sky-100 hover:bg-sky-500/30"
                    : "bg-black/20 text-slate-300 hover:bg-white/10"
                )}
              >
                T
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleGridVisible}
                aria-label="グリッド表示"
                className={cn(
                  "h-6 w-6 rounded-md transition",
                  gridVisible
                    ? "bg-sky-500/25 text-sky-100 hover:bg-sky-500/30"
                    : "bg-black/20 text-slate-300 hover:bg-white/10"
                )}
              >
                <Grid3x3 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          <div className="flex items-center gap-1.5 rounded-lg border border-white/5 bg-white/5 px-2 py-1 shadow-inner shadow-black/20 backdrop-blur-sm">
            <Palette className="h-3.5 w-3.5 text-slate-400" />
            <div className="flex items-center gap-0.5 rounded-md bg-black/20 p-0.5">
              {(['velocity', 'track', 'pitch'] as NoteColorMode[]).map((mode) => (
                <Button
                  key={mode}
                  variant="ghost"
                  size="sm"
                  onClick={() => setNoteColorMode(mode)}
                  className={cn(
                    "h-6 px-2 text-[11px] transition",
                    noteColorMode === mode
                      ? "bg-sky-500/25 text-sky-100 hover:bg-sky-500/30"
                      : "text-slate-200 hover:bg-white/10"
                  )}
                >
                  {colorModeLabels[mode]}
                </Button>
              ))}
            </div>
          </div>

          {viewerMode === "seemusic" && (
            <div className="flex items-center gap-1.5 rounded-lg border border-purple-500/20 bg-purple-500/10 px-2 py-1 text-purple-100 shadow-inner shadow-purple-900/30 backdrop-blur-sm">
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleSeeMusicNoteNames}
                className={cn(
                  "h-6 rounded-md px-2 text-[11px] font-medium transition",
                  seeMusicShowNoteNames
                    ? "bg-purple-500/30 text-white hover:bg-purple-500/40"
                    : "bg-black/20 text-purple-200 hover:bg-black/30"
                )}
              >
                {seeMusicShowNoteNames ? "♪ ノート名 ON" : "ノート名 OFF"}
              </Button>
            </div>
          )}

          <div className="flex items-center gap-1.5 rounded-lg border border-white/5 bg-white/5 px-2 py-1 shadow-inner shadow-black/20 backdrop-blur-sm">
            <span className="min-w-[40px] text-right font-mono text-xs text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleZoomOut}
              aria-label="ズームアウト"
              className="h-6 w-6 rounded-md bg-black/20 text-slate-200 transition hover:bg-white/10"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleZoomIn}
              aria-label="ズームイン"
              className="h-6 w-6 rounded-md bg-black/20 text-slate-200 transition hover:bg-white/10"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
})
