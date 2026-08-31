"use client"

import * as React from "react"
import { useDropzone, type FileRejection } from "react-dropzone"
import { Volume2, ChevronRight, Upload, Plus, GripVertical } from "lucide-react"
import { cn } from "@/lib/utils"
import { useMIDIStore } from "@/lib/store"
import { Card } from "@/components/ui/card"
import { TrackEditor } from "./TrackEditor"
import { MetaTrackMergeDialog } from "@/components/meta-track/MetaTrackMergeDialog"
import { parseMIDIFile, normalizeMIDI } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { describeFileRejections, MAX_UPLOAD_SIZE_BYTES, MIDI_ACCEPT } from "@/lib/upload"
import { rescaleTrackTicks } from "@/lib/midi-events"
import type { MIDIFile, MIDITrack } from "@/types/midi"
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

// ソート可能なトラックアイテムコンポーネント
interface SortableTrackItemProps {
  track: any
  isSelected: boolean
  isExpanded: boolean
  onToggleExpanded: (e: React.MouseEvent) => void
  onSelect: () => void
  arrayIndex: number
}

const SortableTrackItem = React.memo(function SortableTrackItem({
  track,
  isSelected,
  isExpanded,
  onToggleExpanded,
  onSelect,
  arrayIndex,
}: SortableTrackItemProps) {
  const index = track.index
  const eventCount = track.events?.length || 0

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: index.toString() })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} className="relative">
      <Card
        className={cn(
          "p-2 transition-all duration-200 hover:shadow-md group relative",
          "border border-border",
          isSelected && "ring-2 ring-primary shadow-md border-primary",
          !isSelected && "hover:bg-accent/50",
          isDragging && "opacity-50 border-dashed border-primary/50"
        )}
      >
        {/* 選択インジケーター */}
        {isSelected && (
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-l" />
        )}
        
        <div className="flex items-start gap-2">
          {/* ドラッグハンドル */}
          <button
            {...attributes}
            {...listeners}
            className={cn(
              "shrink-0 p-1 cursor-grab active:cursor-grabbing",
              "hover:bg-accent rounded transition-colors",
              "focus:outline-hidden focus:ring-2 focus:ring-primary",
              "touch-none",
              isDragging && "cursor-grabbing"
            )}
            aria-label="トラックをドラッグして並び替え"
            title="ドラッグして並び替え"
          >
            <GripVertical className={cn(
              "h-5 w-5 text-muted-foreground transition-colors",
              isDragging && "text-primary"
            )} />
          </button>

          <div 
            className="flex-1 flex items-start gap-2 cursor-pointer min-w-0"
            onClick={onSelect}
            role="button"
            tabIndex={0}
            aria-label={`トラック ${index}: ${track.name || "無題"}`}
            aria-pressed={isSelected}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onSelect()
              }
            }}
          >
            <div className={cn(
              "shrink-0 w-8 h-8 rounded flex items-center justify-center transition-colors",
              isSelected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"
            )}>
              <Volume2 className="h-4 w-4" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium truncate">
                  {track.name || `Track ${index}`}
                </h3>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground shrink-0">
                    T{index}
                  </span>
                  <button
                    onClick={onToggleExpanded}
                    className="p-1 hover:bg-accent rounded transition-colors focus:outline-hidden focus:ring-2 focus:ring-primary"
                    aria-label={isExpanded ? "折りたたむ" : "展開する"}
                    aria-expanded={isExpanded}
                  >
                    <ChevronRight
                      className={cn(
                        "h-4 w-4 transition-transform duration-200 text-muted-foreground",
                        isExpanded && "rotate-90"
                      )}
                    />
                  </button>
                </div>
              </div>

              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                <span>{eventCount}evt</span>
                {track.instrument_name && (
                  <span className="truncate">{track.instrument_name}</span>
                )}
              </div>

              {/* チャンネル情報 */}
              {track.channel_mask > 0 && (
                <div className="mt-1 flex flex-wrap gap-0.5">
                  {Array.from({ length: 16 }).map((_, ch) => {
                    if (track.channel_mask & (1 << ch)) {
                      return (
                        <span
                          key={ch}
                          className="px-1 py-0.5 text-[9px] bg-secondary rounded"
                        >
                          {ch + 1}
                        </span>
                      )
                    }
                    return null
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* トラック編集パネル */}
      {isExpanded && (
        <div className="mt-1.5 ml-2 animate-in fade-in slide-in-from-top-1 duration-300">
          <Card className="border-l-4 border-l-primary/50 shadow-xs">
            <TrackEditor trackIndex={index} />
          </Card>
        </div>
      )}
    </div>
  )
})

export const TrackList = React.memo(function TrackList() {
  const currentData = useMIDIStore((state) => state.currentData)
  const selectedTrackIndex = useMIDIStore((state) => state.selectedTrackIndex)
  const setSelectedTrack = useMIDIStore((state) => state.setSelectedTrack)
  const setCurrentData = useMIDIStore((state) => state.setCurrentData)
  const reorderTracks = useMIDIStore((state) => state.reorderTracks)
  const { toast } = useToast()
  const [isDragging, setIsDragging] = React.useState(false)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [pendingTracks, setPendingTracks] = React.useState<MIDIFile | null>(null)
  const [pendingFileName, setPendingFileName] = React.useState("")
  const [isProcessing, setIsProcessing] = React.useState(false)
  const [expandedTrackIndices, setExpandedTrackIndices] = React.useState<Set<number>>(new Set())
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const performanceTracks = React.useMemo(
    () => currentData?.tracks?.filter((_: any, idx: number) => idx !== 0) || [],
    [currentData?.tracks],
  )

  // ドラッグ＆ドロップ用のセンサー設定
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px移動したらドラッグ開始（クリックとの誤認を防ぐ）
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // ドラッグ開始時
  const handleDragStart = React.useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string)
    
    // 触覚フィードバック（サポートされている場合）
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(10)
    }
  }, [])

  // ドラッグキャンセル時
  const handleDragCancel = React.useCallback(() => {
    setActiveId(null)
  }, [])

  // ドラッグ終了時
  const handleDragEnd = React.useCallback((event: DragEndEvent) => {
    const { active, over } = event
    
    setActiveId(null)

    if (!over || active.id === over.id) {
      return
    }

    try {
      const oldIndex = performanceTracks.findIndex((track: any) => track.index.toString() === active.id)
      const newIndex = performanceTracks.findIndex((track: any) => track.index.toString() === over.id)

      if (oldIndex === -1 || newIndex === -1) {
        toast({
          title: "並び替えエラー",
          description: "トラックの位置を特定できませんでした",
          variant: "destructive",
        })
        return
      }

      const movedTrack = performanceTracks[oldIndex]
      
      // トラックを並び替えて、新しい選択インデックスを取得
      const newSelectedIndex = reorderTracks(oldIndex, newIndex)
      
      // 選択を更新（同じトラックが選択され続けるように）
      if (newSelectedIndex !== null) {
        setSelectedTrack(newSelectedIndex)
      }
      
      toast({
        title: "トラックを並び替えました",
        description: `${movedTrack.name || `Track ${movedTrack.index}`} を移動しました`,
      })
    } catch (error) {
      console.error("ドラッグ終了エラー:", error)
      toast({
        title: "並び替えエラー",
        description: `トラックの並び替えに失敗しました: ${error instanceof Error ? error.message : "不明なエラー"}`,
        variant: "destructive",
      })
    }
  }, [performanceTracks, reorderTracks, setSelectedTrack, toast])

  // トラックが削除されたら展開状態をクリーンアップ
  React.useEffect(() => {
    if (!currentData?.tracks) {
      setExpandedTrackIndices(new Set())
      return
    }

    const existingIndices = new Set(performanceTracks.map((t: any) => t.index))

    setExpandedTrackIndices((prev) => {
      const newSet = new Set<number>()
      prev.forEach((idx) => {
        if (existingIndices.has(idx)) {
          newSet.add(idx)
        }
      })
      return newSet
    })
  }, [currentData?.tracks, performanceTracks])

  const onDrop = React.useCallback(
    async (acceptedFiles: File[], rejectedFiles: FileRejection[]) => {
      setIsDragging(false)

      // 拒否されたファイルがあっても、受理されたファイルはそのまま処理する
      const rejectionMessage = describeFileRejections(rejectedFiles)
      if (rejectionMessage) {
        toast({
          title: "追加できないファイルがあります",
          description: rejectionMessage,
          variant: "destructive",
        })
      }

      if (acceptedFiles.length === 0) return

      // 最初のファイルのみ処理
      const file = acceptedFiles[0]

      try {
        setIsProcessing(true)
        
        // パース
        const parseResult = await parseMIDIFile(file)
        let newData = parseResult.midi_data

        // 正規化して統一されたフォーマットにする（既存データとの一貫性を保つため）
        try {
          const normalizeResult = await normalizeMIDI(newData, {
            convertToFormat1: true,
            separateMetaTrack: true,
            ensureEndOfTrack: true,
            sortEvents: true,
          })
          newData = normalizeResult.midi_data
          
          console.log("📊 正規化完了:", {
            filename: file.name,
            format: newData.format,
            tracks: newData.tracks?.length,
            metaTrack: {
              index: newData.tracks?.[0]?.index,
              events: newData.tracks?.[0]?.events?.length,
              name: newData.tracks?.[0]?.name,
            }
          })
        } catch (normalizeError) {
          console.error("⚠️ 正規化エラー:", normalizeError)
          // 正規化に失敗してもパース済みデータで続行
        }

        setPendingTracks(newData)
        setPendingFileName(file.name)

        // ダイアログを開く
        setDialogOpen(true)
      } catch (error) {
        console.error("Parse error:", error)
        toast({
          title: "エラー",
          description: `${file.name}: ${error instanceof Error ? error.message : "読み込みに失敗しました"}`,
          variant: "destructive",
        })
      } finally {
        setIsProcessing(false)
      }
    },
    [toast]
  )

  const handleConfirmMerge = React.useCallback(
    (useExisting: boolean) => {
      if (!pendingTracks || !currentData) return

      try {
        setIsProcessing(true)

        // PPQN が異なるファイルは tick を換算してから取り込む（換算しないと長さ・速度が変わる）
        const sessionDivision = currentData.division || 480
        const importedDivision = pendingTracks.division || 480
        const tickScale = sessionDivision / importedDivision
        const scaleTrack = (track: MIDITrack) => rescaleTrackTicks(track, tickScale)

        // 新しいトラックを抽出（Track 0以外の演奏トラック）
        // 正規化済みなのでTrack 0は確実にメタトラック
        const newPerformanceTracks = pendingTracks.tracks.filter((track) => track.index !== 0).map(scaleTrack)

        // 既存のトラック（Track 0はメタトラック、それ以降は演奏トラック）
        const existingTracks = [...currentData.tracks]
        const existingPerformanceTracks = existingTracks.filter((track) => track.index !== 0)

        // メタトラックを決定
        let metaTrack: MIDITrack
        if (useExisting) {
          metaTrack = existingTracks.find((t) => t.index === 0) || existingTracks[0]
        } else {
          metaTrack = scaleTrack(pendingTracks.tracks.find((t) => t.index === 0) || pendingTracks.tracks[0])
        }

        // メタトラックのインデックスを0に固定
        metaTrack = {
          ...metaTrack,
          index: 0,
        }

        // 新しいトラックには既存の最大インデックスの続きを割り当てる
        const existingMaxIndex = existingPerformanceTracks.reduce((max, t) => Math.max(max, t.index), 0)

        const reindexedNewTracks = newPerformanceTracks.map((track, idx) => ({
          ...track,
          index: existingMaxIndex + idx + 1,
        }))

        // トラックを結合（メタトラック + 既存の演奏トラック + 新しい演奏トラック）
        const mergedTracks = [metaTrack, ...existingPerformanceTracks, ...reindexedNewTracks]

        console.log("✅ トラックマージ完了:", {
          metaTrackEvents: metaTrack.events.length,
          existingPerformanceTracks: existingPerformanceTracks.length,
          newPerformanceTracks: reindexedNewTracks.length,
          totalTracks: mergedTracks.length,
          useExisting: useExisting,
        })

        // ストアを更新
        const updatedData = {
          ...currentData,
          tracks: mergedTracks,
        }

        setCurrentData(updatedData)

        toast({
          title: "トラック追加完了",
          description: `${pendingFileName} から ${reindexedNewTracks.length}個のトラックを追加しました`,
        })

        setDialogOpen(false)
        setPendingTracks(null)
        setPendingFileName("")
      } catch (error) {
        console.error("Merge error:", error)
        toast({
          title: "エラー",
          description: "トラックの追加に失敗しました",
          variant: "destructive",
        })
      } finally {
        setIsProcessing(false)
      }
    },
    [pendingTracks, currentData, pendingFileName, setCurrentData, toast]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    onDragEnter: () => setIsDragging(true),
    onDragLeave: () => setIsDragging(false),
    accept: MIDI_ACCEPT,
    multiple: false,
    maxSize: MAX_UPLOAD_SIZE_BYTES,
    noClick: true, // クリックでのファイル選択は無効化（トラック選択と競合するため）
  })

  if (!currentData?.tracks) {
    return <div className="p-4 text-center text-muted-foreground">トラックがありません</div>
  }

  // ドラッグ中のトラックを取得
  const activeTrack = activeId ? performanceTracks.find((track: any) => track.index.toString() === activeId) : null

  return (
    <>
      <div {...getRootProps()} className="flex-1 overflow-y-auto relative">
        <input {...getInputProps()} />

        {/* ファイルドラッグオーバーレイ */}
        {isDragActive && (
          <div className="absolute inset-0 z-50 bg-primary/10 backdrop-blur-xs border-2 border-dashed border-primary flex items-center justify-center">
            <div className="text-center p-6">
              <Upload className="h-12 w-12 text-primary mx-auto mb-3 animate-bounce" />
              <p className="text-lg font-semibold text-primary">トラックを追加</p>
              <p className="text-sm text-muted-foreground mt-1">MIDIファイルをドロップ</p>
            </div>
          </div>
        )}

        {performanceTracks.length === 0 ? (
          <div className="p-4 text-center text-muted-foreground">
            <Plus className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm">演奏トラックがありません</p>
            <p className="text-xs mt-1">MIDIファイルをドラッグ＆ドロップで追加</p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <SortableContext
              items={performanceTracks.map((track: any) => track.index.toString())}
              strategy={verticalListSortingStrategy}
            >
              <div className="flex flex-col gap-1.5 p-2">
                {performanceTracks.map((track: any, arrayIndex: number) => {
                  const index = track.index
                  const isSelected = selectedTrackIndex === index
                  const isExpanded = expandedTrackIndices.has(index)

                  const toggleExpanded = (e: React.MouseEvent) => {
                    e.stopPropagation()
                    setExpandedTrackIndices((prev) => {
                      const newSet = new Set(prev)
                      if (newSet.has(index)) {
                        newSet.delete(index)
                      } else {
                        newSet.add(index)
                      }
                      return newSet
                    })
                  }

                  return (
                    <SortableTrackItem
                      key={index}
                      track={track}
                      isSelected={isSelected}
                      isExpanded={isExpanded}
                      onToggleExpanded={toggleExpanded}
                      onSelect={() => setSelectedTrack(isSelected ? null : index)}
                      arrayIndex={arrayIndex}
                    />
                  )
                })}

                {/* DnDヒント */}
                {!isDragActive && (
                  <div className="p-3 mt-2 border-2 border-dashed border-muted-foreground/25 rounded-md text-center hover:border-primary/50 hover:bg-accent/30 transition-colors">
                    <Upload className="h-5 w-5 mx-auto mb-1 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">
                      MIDIファイルをドロップしてトラック追加
                    </p>
                  </div>
                )}
              </div>
            </SortableContext>
            
            {/* ドラッグオーバーレイ - ドラッグ中のトラックのプレビュー */}
            <DragOverlay>
              {activeTrack ? (
                <Card className="p-2 shadow-2xl ring-2 ring-primary bg-background">
                  <div className="flex items-start gap-2">
                    <button className="shrink-0 p-1 cursor-grabbing">
                      <GripVertical className="h-5 w-5 text-muted-foreground" />
                    </button>
                    <div className="flex items-start gap-2 flex-1 min-w-0">
                      <div className="shrink-0 w-8 h-8 rounded flex items-center justify-center bg-primary text-primary-foreground">
                        <Volume2 className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-medium truncate">
                          {activeTrack.name || `Track ${activeTrack.index}`}
                        </h3>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                          <span>{activeTrack.events?.length || 0}evt</span>
                          {activeTrack.instrument_name && (
                            <span className="truncate">{activeTrack.instrument_name}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>

      {/* メタトラックマージダイアログ */}
      {pendingTracks && currentData && (
        <MetaTrackMergeDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          existingMeta={currentData.tracks[0]}
          newMeta={pendingTracks.tracks[0]}
          newFileName={pendingFileName}
          onConfirm={handleConfirmMerge}
          isLoading={isProcessing}
        />
      )}
    </>
  )
})
