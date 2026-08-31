"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Clock, Music, Key, FileText, AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import { findFirstMetaEvent, getBpmFromEvent, getTimeSignatureFromEvent } from "@/lib/midi-events"
import { fifthsToKey, formatKeyName } from "@/lib/key-signature"
import type { MIDITrack } from "@/types/midi"

interface MetaTrackDiffProps {
  existingMeta: MIDITrack | null | undefined
  newMeta: MIDITrack | null | undefined
}

interface DiffItem {
  type: "tempo" | "time_signature" | "key_signature" | "track_name" | "other"
  label: string
  existing: string
  new: string
  isDifferent: boolean
  icon: React.ReactNode
}

export function MetaTrackDiff({ existingMeta, newMeta }: MetaTrackDiffProps) {
  const diffs = React.useMemo(() => {
    const items: DiffItem[] = []

    const pushIfAny = (
      type: DiffItem["type"],
      label: string,
      icon: React.ReactNode,
      existing: string | null,
      next: string | null
    ) => {
      if (!existing && !next) return
      items.push({
        type,
        label,
        existing: existing || "未設定",
        new: next || "未設定",
        isDifferent: existing !== next,
        icon,
      })
    }

    pushIfAny("tempo", "テンポ", <Clock className="h-4 w-4" />, extractTempo(existingMeta), extractTempo(newMeta))
    pushIfAny(
      "time_signature",
      "拍子",
      <Music className="h-4 w-4" />,
      extractTimeSignature(existingMeta),
      extractTimeSignature(newMeta)
    )
    pushIfAny(
      "key_signature",
      "調号",
      <Key className="h-4 w-4" />,
      extractKeySignature(existingMeta),
      extractKeySignature(newMeta)
    )

    const existingTrackName = existingMeta?.name || "未設定"
    const newTrackName = newMeta?.name || "未設定"
    items.push({
      type: "track_name",
      label: "トラック名",
      existing: existingTrackName,
      new: newTrackName,
      isDifferent: existingTrackName !== newTrackName,
      icon: <FileText className="h-4 w-4" />,
    })

    const existingEventCount = existingMeta?.events?.length || 0
    const newEventCount = newMeta?.events?.length || 0
    items.push({
      type: "other",
      label: "イベント数",
      existing: `${existingEventCount}個`,
      new: `${newEventCount}個`,
      isDifferent: existingEventCount !== newEventCount,
      icon: <FileText className="h-4 w-4" />,
    })

    return items
  }, [existingMeta, newMeta])

  const hasDifferences = diffs.some((diff) => diff.isDifferent)

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* 差分概要 */}
      <div className="flex items-start gap-2 p-2.5 sm:p-3 rounded-md bg-muted/50">
        {hasDifferences ? (
          <>
            <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-sm font-medium">メタトラック情報に差分があります</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                {diffs.filter((d) => d.isDifferent).length}件の項目が異なっています
              </p>
            </div>
          </>
        ) : (
          <>
            <FileText className="h-4 w-4 sm:h-5 sm:w-5 text-green-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-sm font-medium">メタトラック情報は同じです</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                主要な情報に違いはありません
              </p>
            </div>
          </>
        )}
      </div>

      {/* 差分詳細 */}
      <div className="space-y-2 sm:space-y-3">
        {diffs.map((diff, index) => (
          <Card
            key={index}
            className={cn(
              "p-3 sm:p-4 transition-colors",
              diff.isDifferent && "border-amber-500/50 bg-amber-500/5"
            )}
          >
            <div className="space-y-2 sm:space-y-3">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div className="text-muted-foreground shrink-0">{diff.icon}</div>
                <h4 className="text-xs sm:text-sm font-semibold">{diff.label}</h4>
                {diff.isDifferent && (
                  <Badge
                    variant="outline"
                    className="ml-auto text-[10px] sm:text-xs border-amber-500 text-amber-700 px-1.5 sm:px-2"
                  >
                    変更あり
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {/* 既存の値 */}
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] sm:text-xs text-muted-foreground font-medium">既存</div>
                  <div
                    className={cn(
                      "text-xs sm:text-sm p-1.5 sm:p-2 rounded bg-muted/50 wrap-break-word",
                      diff.isDifferent && "line-through opacity-60"
                    )}
                  >
                    {diff.existing}
                  </div>
                </div>

                {/* 新しい値 */}
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] sm:text-xs text-muted-foreground font-medium">新規</div>
                  <div
                    className={cn(
                      "text-xs sm:text-sm p-1.5 sm:p-2 rounded bg-muted/50 wrap-break-word",
                      diff.isDifferent && "bg-amber-500/10 font-medium"
                    )}
                  >
                    {diff.new}
                  </div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

function extractTempo(metaTrack: MIDITrack | null | undefined): string | null {
  const tempoEvent = findFirstMetaEvent(metaTrack, "set_tempo")
  if (!tempoEvent) return null
  const bpm = getBpmFromEvent(tempoEvent)
  return bpm === null ? null : `${Math.round(bpm)} BPM`
}

function extractTimeSignature(metaTrack: MIDITrack | null | undefined): string | null {
  const signature = getTimeSignatureFromEvent(findFirstMetaEvent(metaTrack, "time_signature"))
  return signature ? `${signature.numerator}/${signature.denominator}` : null
}

function extractKeySignature(metaTrack: MIDITrack | null | undefined): string | null {
  const keyEvent = findFirstMetaEvent(metaTrack, "key_signature")
  if (!keyEvent?.data) return null

  const mode = keyEvent.data.mode === "minor" ? "minor" : "major"
  const keyData = keyEvent.data.key

  if (typeof keyData === "string") {
    return formatKeyName(keyData, mode)
  }
  // 数値（五度圏の値）で入っている古いデータにも対応
  if (typeof keyData === "number") {
    return formatKeyName(fifthsToKey(keyData, mode), mode)
  }

  return null
}
