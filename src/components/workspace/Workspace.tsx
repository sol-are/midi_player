"use client"

import * as React from "react"
import { PianoRoll } from "@/components/piano-roll/PianoRoll"
import { SeeMusicPianoRoll } from "@/components/piano-roll/SeeMusicPianoRoll"
import { TrackList } from "@/components/track-list/TrackList"
import { ControlPanel } from "@/components/controls/ControlPanel"
import { InfoPanel } from "@/components/info/InfoPanel"
import { ViewerPanel } from "@/components/viewer/ViewerPanel"
import { useMIDIStore } from "@/lib/store"
import { Button } from "@/components/ui/button"
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react"

export function Workspace() {
  const currentData = useMIDIStore((state) => state.currentData)
  const infoPanelVisible = useMIDIStore((state) => state.infoPanelVisible)
  const trackListVisible = useMIDIStore((state) => state.trackListVisible)
  const viewerMode = useMIDIStore((state) => state.viewerMode)
  const toggleInfoPanel = useMIDIStore((state) => state.toggleInfoPanel)
  const toggleTrackList = useMIDIStore((state) => state.toggleTrackList)
  const [scrollLeft, setScrollLeft] = React.useState(0)
  const pianoRollRef = React.useRef<HTMLDivElement>(null)
  const viewerRef = React.useRef<HTMLDivElement>(null)
  const deferredData = React.useDeferredValue(currentData)
  const trackCount = React.useMemo(() => Math.max((deferredData?.tracks?.length || 1) - 1, 0), [deferredData])

  const handlePianoRollScroll = React.useCallback((left: number, _top: number) => {
    setScrollLeft(left)
    // ビュアーも同期（無限ループ防止のため、値が違う場合のみ更新）
    if (viewerRef.current && Math.abs(viewerRef.current.scrollLeft - left) > 1) {
      viewerRef.current.scrollLeft = left
    }
  }, [])

  const handleViewerScroll = React.useCallback((left: number) => {
    setScrollLeft(left)
    // ピアノロールも同期（無限ループ防止のため、値が違う場合のみ更新）
    if (pianoRollRef.current && Math.abs(pianoRollRef.current.scrollLeft - left) > 1) {
      pianoRollRef.current.scrollLeft = left
    }
  }, [])

  return (
    <div className="flex flex-col h-full">
      {/* セッションタブ - 非表示 */}
      {/* <SessionTabs /> */}

      <div className="flex flex-1 overflow-hidden">
        {/* 左パネル: 演奏トラックリスト */}
        {trackListVisible && (
          <aside
            className="w-48 border-r bg-card overflow-hidden flex flex-col transition-all duration-200"
            id="tracklist-panel"
          >
            <div className="p-3 border-b flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">演奏トラック</h2>
                <p className="text-xs text-muted-foreground mt-1" aria-live="polite">
                  {trackCount} トラック
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleTrackList}
                className="h-7 w-7 shrink-0"
                title="トラックリストを非表示"
                aria-controls="tracklist-panel"
                aria-expanded={trackListVisible}
              >
                <PanelLeftClose className="h-4 w-4" />
              </Button>
            </div>
            <TrackList />
          </aside>
        )}

        {/* トラックリスト開閉ボタン（非表示時） */}
        {!trackListVisible && (
          <div className="border-r bg-card flex flex-col">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTrackList}
              className="h-10 w-10 m-2"
              title="トラックリストを表示"
              aria-controls="tracklist-panel"
              aria-expanded={false}
            >
              <PanelLeftOpen className="h-5 w-5" />
            </Button>
          </div>
        )}

        {/* 中央: ピアノロール + ビュアー */}
        <main className="flex-1 flex flex-col overflow-hidden transition-all duration-200">
          {/* コントロールパネル */}
          <div className="border-b p-2 bg-card">
            <ControlPanel />
          </div>

          {/* 表示モード切り替え */}
          {viewerMode === "piano-roll" ? (
            <>
              {/* 従来のピアノロール（Logic Proスタイル） */}
              <PianoRoll 
                className="flex-1" 
                onScroll={handlePianoRollScroll} 
                ref={pianoRollRef}
              />

              {/* ビュアーパネル（ピアノロール下部） */}
              {deferredData && (
                <ViewerPanel 
                  scrollLeft={scrollLeft} 
                  pianoKeyWidth={64} 
                  onScroll={handleViewerScroll}
                  ref={viewerRef}
                />
              )}
            </>
          ) : (
            /* seeMusicスタイル（ウォーターフォール） */
            <SeeMusicPianoRoll className="flex-1" />
          )}
        </main>

        {/* 詳細情報パネル開閉ボタン（非表示時） */}
        {!infoPanelVisible && (
          <div className="border-l bg-card flex flex-col">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleInfoPanel}
              className="h-10 w-10 m-2"
              title="詳細情報を表示"
              aria-controls="info-panel"
              aria-expanded={false}
            >
              <PanelRightOpen className="h-5 w-5" />
            </Button>
          </div>
        )}

        {/* 右パネル: 詳細情報 */}
        {infoPanelVisible && (
          <aside
            className="w-56 border-l bg-card overflow-hidden flex flex-col transition-all duration-200"
            id="info-panel"
          >
            <div className="p-3 border-b flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold">詳細情報</h2>
                <p className="text-xs text-muted-foreground mt-1 truncate">MIDI情報と編集</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleInfoPanel}
                className="h-7 w-7 shrink-0"
                title="詳細情報を非表示"
                aria-controls="info-panel"
                aria-expanded={infoPanelVisible}
              >
                <PanelRightClose className="h-4 w-4" />
              </Button>
            </div>
            <InfoPanel />
          </aside>
        )}
      </div>
    </div>
  )
}
