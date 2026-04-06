"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Clock, Music, Key, FileText, AlertTriangle } from "lucide-react"
import { cn, formatKeySignature } from "@/lib/utils"

interface MetaTrackDiffProps {
  existingMeta: any
  newMeta: any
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

    // テンポ情報の比較
    const existingTempo = extractTempo(existingMeta)
    const newTempo = extractTempo(newMeta)
    if (existingTempo || newTempo) {
      items.push({
        type: "tempo",
        label: "テンポ",
        existing: existingTempo || "未設定",
        new: newTempo || "未設定",
        isDifferent: existingTempo !== newTempo,
        icon: <Clock className="h-4 w-4" />,
      })
    }

    // 拍子情報の比較
    const existingTimeSignature = extractTimeSignature(existingMeta)
    const newTimeSignature = extractTimeSignature(newMeta)
    if (existingTimeSignature || newTimeSignature) {
      items.push({
        type: "time_signature",
        label: "拍子",
        existing: existingTimeSignature || "未設定",
        new: newTimeSignature || "未設定",
        isDifferent: existingTimeSignature !== newTimeSignature,
        icon: <Music className="h-4 w-4" />,
      })
    }

    // 調号情報の比較
    const existingKeySignature = extractKeySignature(existingMeta)
    const newKeySignature = extractKeySignature(newMeta)
    if (existingKeySignature || newKeySignature) {
      items.push({
        type: "key_signature",
        label: "調号",
        existing: existingKeySignature || "未設定",
        new: newKeySignature || "未設定",
        isDifferent: existingKeySignature !== newKeySignature,
        icon: <Key className="h-4 w-4" />,
      })
    }

    // トラック名の比較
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

    // イベント数の比較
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
            <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-amber-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-sm font-medium">メタトラック情報に差分があります</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                {diffs.filter((d) => d.isDifferent).length}件の項目が異なっています
              </p>
            </div>
          </>
        ) : (
          <>
            <FileText className="h-4 w-4 sm:h-5 sm:w-5 text-green-500 flex-shrink-0 mt-0.5" />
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
                <div className="text-muted-foreground flex-shrink-0">{diff.icon}</div>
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
                      "text-xs sm:text-sm p-1.5 sm:p-2 rounded bg-muted/50 break-words",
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
                      "text-xs sm:text-sm p-1.5 sm:p-2 rounded bg-muted/50 break-words",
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

// ヘルパー関数：テンポを抽出
function extractTempo(metaTrack: any): string | null {
  if (!metaTrack?.events) return null

  // set_tempo イベントを探す（meta_type="set_tempo" または type="set_tempo"）
  const tempoEvent = metaTrack.events.find(
    (e: any) => 
      e.type === "set_tempo" || 
      e.meta_type === "set_tempo" || 
      (e.type === "meta" && e.meta_type === "set_tempo")
  )

  if (!tempoEvent) return null

  // data.bpmがあればそれを使用
  if (tempoEvent.data?.bpm) {
    return `${Math.round(tempoEvent.data.bpm)} BPM`
  }

  // microseconds_per_quarter_noteから計算
  if (tempoEvent.data?.microseconds_per_quarter_note) {
    const bpm = 60000000 / tempoEvent.data.microseconds_per_quarter_note
    return `${Math.round(bpm)} BPM`
  }

  return null
}

// ヘルパー関数：拍子を抽出
function extractTimeSignature(metaTrack: any): string | null {
  if (!metaTrack?.events) return null

  const timeSignatureEvent = metaTrack.events.find(
    (e: any) => 
      e.type === "time_signature" || 
      e.meta_type === "time_signature" ||
      (e.type === "meta" && e.meta_type === "time_signature")
  )

  if (!timeSignatureEvent?.data) return null

  const numerator = timeSignatureEvent.data.numerator
  const denominator = timeSignatureEvent.data.denominator
  
  if (numerator && denominator) {
    return `${numerator}/${denominator}`
  }

  return null
}

// ヘルパー関数：調号を抽出
function extractKeySignature(metaTrack: any): string | null {
  if (!metaTrack?.events) return null

  const keySignatureEvent = metaTrack.events.find(
    (e: any) => 
      e.type === "key_signature" || 
      e.meta_type === "key_signature" ||
      (e.type === "meta" && e.meta_type === "key_signature")
  )

  if (!keySignatureEvent?.data) return null

  const keyData = keySignatureEvent.data.key
  const mode = keySignatureEvent.data.mode || "major"

  // keyが文字列の場合、formatKeySignatureを使用して整形
  if (typeof keyData === "string") {
    return formatKeySignature(keyData, mode)
  }

  // keyが数値の場合は変換（後方互換性のため）
  if (typeof keyData === "number") {
    const keyNames = ["C", "G", "D", "A", "E", "B", "F#", "C#"]
    const flatKeyNames = ["C", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"]
    
    let keyName
    if (keyData >= 0) {
      keyName = keyNames[keyData] || "C"
    } else {
      keyName = flatKeyNames[Math.abs(keyData)] || "C"
    }

    return formatKeySignature(keyName, mode)
  }

  return null
}

