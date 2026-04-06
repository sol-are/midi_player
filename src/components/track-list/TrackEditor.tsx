"use client"

import * as React from "react"
import { Edit2, Check, X, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useMIDIStore } from "@/lib/store"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { TrackDeleteDialog } from "./TrackDeleteDialog"
import { useToast } from "@/hooks/use-toast"

interface TrackEditorProps {
  trackIndex: number
}

export function TrackEditor({ trackIndex }: TrackEditorProps) {
  const { currentData, setCurrentData, deleteTrack } = useMIDIStore()
  const { toast } = useToast()
  const [isEditing, setIsEditing] = React.useState(false)
  const [tempName, setTempName] = React.useState("")
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)

  const track = currentData?.tracks?.find((t: any) => t.index === trackIndex)

  React.useEffect(() => {
    if (track?.name) {
      setTempName(track.name)
    }
  }, [track])

  if (!track) return null

  const handleSave = () => {
    if (!currentData) {
      toast({
        title: "エラー",
        description: "データが見つかりません",
        variant: "destructive",
      })
      return
    }

    try {
      const newTracks = [...currentData.tracks]
      const trackArrayIndex = newTracks.findIndex((t: any) => t.index === trackIndex)
      
      if (trackArrayIndex === -1) {
        toast({
          title: "エラー",
          description: "トラックが見つかりません",
          variant: "destructive",
        })
        return
      }

      // トラック名を更新
      newTracks[trackArrayIndex] = {
        ...newTracks[trackArrayIndex],
        name: tempName,
      }

      // track_nameメタイベントも更新
      const trackNameEventIndex = newTracks[trackArrayIndex].events.findIndex(
        (e: any) => e.type === "track_name" || e.meta_type === "track_name"
      )

      const newTrackNameEvent = {
        tick: 0,
        delta_time: 0,
        type: "track_name",
        meta_type: "track_name",
        data: {
          name: tempName,
        },
      }

      if (trackNameEventIndex >= 0) {
        newTracks[trackArrayIndex].events[trackNameEventIndex] = newTrackNameEvent
      } else {
        newTracks[trackArrayIndex].events.unshift(newTrackNameEvent)
      }

      setCurrentData({ ...currentData, tracks: newTracks })
      setIsEditing(false)
      
      toast({
        title: "保存しました",
        description: "トラック名を更新しました",
      })
    } catch (error) {
      console.error("Failed to save track name:", error)
      toast({
        title: "エラー",
        description: "保存に失敗しました",
        variant: "destructive",
      })
    }
  }

  const handleDelete = () => {
    try {
      deleteTrack(trackIndex)
      toast({
        title: "トラックを削除しました",
        description: `${track.name || `Track ${trackIndex}`} を削除しました`,
      })
    } catch (error) {
      console.error("Failed to delete track:", error)
      toast({
        title: "エラー",
        description: "トラックの削除に失敗しました",
        variant: "destructive",
      })
    }
  }

  return (
    <div className="p-4 space-y-4">
      <div>
        <Label>トラック名</Label>
        {!isEditing ? (
          <div className="flex items-center gap-2 mt-2">
            <div className="flex-1 px-3 py-2 bg-secondary rounded-md">
              {track.name || `Track ${trackIndex}`}
            </div>
            <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              <Edit2 className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="space-y-2 mt-2">
            <Input
              value={tempName}
              onChange={(e) => setTempName(e.target.value)}
              placeholder="トラック名を入力"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSave} className="flex-1">
                <Check className="h-4 w-4 mr-2" />
                保存
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setIsEditing(false)
                  setTempName(track.name || "")
                }}
                className="flex-1"
              >
                <X className="h-4 w-4 mr-2" />
                キャンセル
              </Button>
            </div>
          </div>
        )}
      </div>

      <Separator />

      <div className="space-y-2">
        <Label>イベント数</Label>
        <div className="text-2xl font-bold text-primary">{track.events?.length || 0}</div>
      </div>

      {track.program_number !== undefined && (
        <>
          <Separator />
          <div className="space-y-2">
            <Label>プログラム番号</Label>
            <div className="text-xl font-semibold">{track.program_number}</div>
          </div>
        </>
      )}

      {track.instrument_name && (
        <>
          <Separator />
          <div className="space-y-2">
            <Label>楽器名</Label>
            <div className="text-sm">{track.instrument_name}</div>
          </div>
        </>
      )}

      {track.channel_mask > 0 && (
        <>
          <Separator />
          <div className="space-y-2">
            <Label>使用チャンネル</Label>
            <div className="flex flex-wrap gap-1 mt-2">
              {Array.from({ length: 16 }).map((_, ch) => {
                if (track.channel_mask & (1 << ch)) {
                  return (
                    <span
                      key={ch}
                      className="px-2 py-1 text-xs bg-primary text-primary-foreground rounded"
                    >
                      Ch{ch + 1}
                    </span>
                  )
                }
                return null
              })}
            </div>
          </div>
        </>
      )}

      <Separator />

      {/* 削除ボタン */}
      <div className="pt-2">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => setDeleteDialogOpen(true)}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          トラックを削除
        </Button>
      </div>

      {/* 削除確認ダイアログ */}
      <TrackDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        trackName={track.name || ""}
        trackIndex={trackIndex}
        eventCount={track.events?.length || 0}
        onConfirm={handleDelete}
      />
    </div>
  )
}
