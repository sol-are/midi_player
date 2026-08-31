"use client"

import * as React from "react"
import { Info, Music, Clock, Hash, Layers, Edit2, Check, X, Music2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useMIDIStore } from "@/lib/store"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { cn, formatBytes } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { CircleOfFifths } from "@/components/ui/circle-of-fifths"
import {
  findFirstMetaEvent,
  getBpmFromEvent,
  getTimeSignatureFromEvent,
  upsertTrack0MetaEvent,
} from "@/lib/midi-events"
import { fifthsToKey, formatKeyName, keyToCircleValue } from "@/lib/key-signature"
import type { KeyMode, MIDIEvent, MIDIFile, NormalizationReport } from "@/types/midi"

type KeySelection = { key: number; mode: KeyMode }

/** 調号イベントを五度圏ダイアログの値に変換する（不明な調は C メジャー） */
function keyEventToSelection(keyEvent: MIDIEvent | undefined): KeySelection {
  const data = keyEvent?.data
  const mode: KeyMode = data?.mode === "minor" ? "minor" : "major"
  if (typeof data?.key === "string") {
    return { key: keyToCircleValue(data.key, mode) ?? 0, mode }
  }
  if (typeof data?.key === "number") {
    return { key: keyToCircleValue(fifthsToKey(data.key, mode), mode) ?? 0, mode }
  }
  return { key: 0, mode }
}

export const InfoPanel = React.memo(function InfoPanel() {
  const currentData = useMIDIStore((state) => state.currentData)
  const setCurrentData = useMIDIStore((state) => state.setCurrentData)
  const normalizationReport = useMIDIStore((state) => state.normalizationReport)

  const [editingTempo, setEditingTempo] = React.useState(false)
  const [tempTempo, setTempTempo] = React.useState("120")
  const [editingTimeSignature, setEditingTimeSignature] = React.useState(false)
  const [tempTimeSignature, setTempTimeSignature] = React.useState({ numerator: 4, denominator: 4 })
  const [editingKey, setEditingKey] = React.useState(false)
  const [tempKey, setTempKey] = React.useState<KeySelection>({ key: 0, mode: "major" })
  // ダイアログで実際にキーを選び直したときだけ保存する（開いて閉じただけで異名同音に書き換えないため）
  const [keyDirty, setKeyDirty] = React.useState(false)

  const metaTrack = currentData?.tracks?.[0]
  const tempoEvent = findFirstMetaEvent(metaTrack, "set_tempo")
  const tsEvent = findFirstMetaEvent(metaTrack, "time_signature")
  const keyEvent = findFirstMetaEvent(metaTrack, "key_signature")

  const currentBPM = tempoEvent ? (getBpmFromEvent(tempoEvent) ?? 120) : 120
  const timeSignature = getTimeSignatureFromEvent(tsEvent) ?? { numerator: 4, denominator: 4 }
  const keyMode: KeyMode = keyEvent?.data?.mode === "minor" ? "minor" : "major"
  const keyString =
    keyEvent?.data && (typeof keyEvent.data.key === "string" || typeof keyEvent.data.key === "number")
      ? formatKeyName(
          typeof keyEvent.data.key === "number" ? fifthsToKey(keyEvent.data.key, keyMode) : keyEvent.data.key,
          keyMode
        )
      : null

  React.useEffect(() => {
    setTempTempo(String(Math.round(currentBPM * 100) / 100))
    setTempTimeSignature(timeSignature)
    setTempKey(keyEventToSelection(keyEvent))
    setKeyDirty(false)
    // 表示値はイベントから導出しているので currentData が変わったときだけ同期すればよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentData])

  if (!currentData) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-muted-foreground">
        <div>
          <Info className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>MIDIファイルを読み込むと</p>
          <p>詳細情報が表示されます</p>
        </div>
      </div>
    )
  }

  const metadata = currentData.metadata || {}
  const tracks = currentData.tracks || []
  // 演奏トラックのみを対象とする（メタトラック（Track 0）を除外）
  const performanceTracks = tracks.filter((_, idx) => idx !== 0)
  const totalEvents = performanceTracks.reduce((sum, track) => sum + (track.events?.length || 0), 0)

  const saveMetaEvent = (metaType: string, event: MIDIEvent) => {
    setCurrentData(upsertTrack0MetaEvent(currentData, metaType, event))
  }

  const handleTempoSave = () => {
    const newBPM = parseFloat(tempTempo)
    if (isNaN(newBPM) || newBPM < 1 || newBPM > 999) {
      alert("テンポは 1 〜 999 の範囲で入力してください")
      return
    }

    saveMetaEvent("set_tempo", {
      tick: 0,
      delta_time: 0,
      type: "set_tempo",
      meta_type: "set_tempo",
      data: {
        microseconds_per_quarter_note: Math.round(60000000 / newBPM),
        bpm: newBPM,
      },
    })
    setEditingTempo(false)
  }

  const handleTimeSignatureSave = () => {
    saveMetaEvent("time_signature", {
      tick: 0,
      delta_time: 0,
      type: "time_signature",
      meta_type: "time_signature",
      data: {
        numerator: tempTimeSignature.numerator,
        denominator: tempTimeSignature.denominator,
        clocks_per_click: 24,
        notated_32nd_notes_per_beat: 8,
      },
    })
    setEditingTimeSignature(false)
  }

  const handleKeySave = () => {
    if (keyDirty) {
      saveMetaEvent("key_signature", {
        tick: 0,
        delta_time: 0,
        type: "key_signature",
        meta_type: "key_signature",
        data: {
          key: fifthsToKey(tempKey.key, tempKey.mode), // 主音のみ（例: "C", "A", "F#"）
          mode: tempKey.mode,
        },
      })
    }
    setEditingKey(false)
  }

  const handleKeyCancel = () => {
    setEditingKey(false)
    setTempKey(keyEventToSelection(keyEvent))
    setKeyDirty(false)
  }

  return (
    <div className="h-full overflow-y-auto p-3 space-y-3 max-h-full">
      {/* ファイル情報 */}
      <Card>
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Music className="h-4 w-4" />
            ファイル情報
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 p-3 pt-0 text-xs">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">ファイル名</span>
            <span className="font-medium truncate ml-2 text-right">
              {metadata.filename || "不明"}
            </span>
          </div>
          <Separator />
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">サイズ</span>
            <span className="font-medium">
              {metadata.file_size ? formatBytes(metadata.file_size) : "不明"}
            </span>
          </div>
          <Separator />
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">フォーマット</span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0">
              Type {currentData.format}
            </Badge>
          </div>
          <Separator />
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">PPQN</span>
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
              {currentData.division || 480}
            </Badge>
          </div>
          <Separator />
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">正規化済み</span>
              <Badge
                variant={metadata.is_normalized ? "default" : "secondary"}
                className="text-[10px] px-1.5 py-0"
              >
                {metadata.is_normalized ? "✓ はい" : "いいえ"}
              </Badge>
            </div>
            {metadata.is_normalized && normalizationReport && (
              <NormalizationDetails report={normalizationReport} />
            )}
          </div>
        </CardContent>
      </Card>

      {/* 統計情報 */}
      <Card>
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Hash className="h-4 w-4" />
            統計
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 p-3 pt-0 text-xs">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">トラック数</span>
            <span className="text-xl font-bold text-primary">{performanceTracks.length}</span>
          </div>
          <Separator />
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">イベント数</span>
            <span className="text-xl font-bold text-primary">{totalEvents.toLocaleString()}</span>
          </div>
        </CardContent>
      </Card>

      {/* テンポ */}
      <Card>
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock className="h-4 w-4" />
            テンポ
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          {!editingTempo ? (
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-primary">{Math.round(currentBPM * 100) / 100}</div>
                <div className="text-[10px] text-muted-foreground">BPM</div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingTempo(true)}
                className="h-7 text-xs"
              >
                <Edit2 className="h-3 w-3 mr-1" />
                編集
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <div>
                <Label htmlFor="tempo" className="text-xs">
                  テンポ (BPM)
                </Label>
                <Input
                  id="tempo"
                  type="number"
                  min="1"
                  max="999"
                  value={tempTempo}
                  onChange={(e) => setTempTempo(e.target.value)}
                  className="mt-1 h-8 text-sm"
                />
              </div>
              <div className="flex gap-1">
                <Button size="sm" onClick={handleTempoSave} className="flex-1 h-7 text-xs">
                  <Check className="h-3 w-3 mr-1" />
                  保存
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingTempo(false)
                    setTempTempo(String(currentBPM))
                  }}
                  className="flex-1 h-7 text-xs"
                >
                  <X className="h-3 w-3 mr-1" />
                  キャンセル
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 拍子 */}
      <Card>
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Layers className="h-4 w-4" />
            拍子
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          {!editingTimeSignature ? (
            <div className="flex items-center justify-between">
              <div className="text-2xl font-bold text-primary">
                {timeSignature.numerator}/{timeSignature.denominator}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingTimeSignature(true)}
                className="h-7 text-xs"
              >
                <Edit2 className="h-3 w-3 mr-1" />
                編集
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="numerator" className="text-xs">
                    分子
                  </Label>
                  <Input
                    id="numerator"
                    type="number"
                    min="1"
                    max="32"
                    value={tempTimeSignature.numerator}
                    onChange={(e) =>
                      setTempTimeSignature({
                        ...tempTimeSignature,
                        numerator: parseInt(e.target.value) || 4,
                      })
                    }
                    className="mt-1 h-8 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="denominator" className="text-xs">
                    分母
                  </Label>
                  <Input
                    id="denominator"
                    type="number"
                    min="1"
                    max="32"
                    value={tempTimeSignature.denominator}
                    onChange={(e) =>
                      setTempTimeSignature({
                        ...tempTimeSignature,
                        denominator: parseInt(e.target.value) || 4,
                      })
                    }
                    className="mt-1 h-8 text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" onClick={handleTimeSignatureSave} className="flex-1 h-7 text-xs">
                  <Check className="h-3 w-3 mr-1" />
                  保存
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingTimeSignature(false)
                    setTempTimeSignature(timeSignature)
                  }}
                  className="flex-1 h-7 text-xs"
                >
                  <X className="h-3 w-3 mr-1" />
                  キャンセル
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* キー情報 */}
      <Card>
        <CardHeader className="p-3 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Music2 className="h-4 w-4" />
            調号（キー）
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-2xl font-bold text-primary">
                {keyString || "未設定"}
              </div>
              {keyString && (
                <div className="text-[10px] text-muted-foreground">
                  {keyMode === "minor" ? "マイナー" : "メジャー"}
                </div>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingKey(true)}
              className="h-7 text-xs"
            >
              <Edit2 className="h-3 w-3 mr-1" />
              編集
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* キー編集ダイアログ */}
      <Dialog open={editingKey} onOpenChange={(open) => (open ? setEditingKey(true) : handleKeyCancel())}>
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>調号（キー）の編集</DialogTitle>
          </DialogHeader>
          <CircleOfFifths
            value={tempKey}
            onChange={(value) => {
              setTempKey(value)
              setKeyDirty(true)
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={handleKeyCancel}>
              <X className="h-4 w-4 mr-2" />
              キャンセル
            </Button>
            <Button onClick={handleKeySave}>
              <Check className="h-4 w-4 mr-2" />
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
})

const NormalizationDetails = React.memo(function NormalizationDetails({ report }: { report: NormalizationReport }) {
  const [expanded, setExpanded] = React.useState(false)

  const modifications = report.modifications || []

  // ルールごとにグループ化
  const ruleGroups = modifications.reduce<Record<string, typeof modifications>>((acc, mod) => {
    const rule = mod.rule || "その他"
    if (!acc[rule]) {
      acc[rule] = []
    }
    acc[rule].push(mod)
    return acc
  }, {})

  const ruleList = Object.entries(ruleGroups).map(([rule, mods]) => ({
    rule,
    count: mods.length,
    severity: mods[0]?.severity || "info",
  }))

  const downloadReport = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `normalization-report-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-2 mt-2">
      <Button
        variant="outline"
        size="sm"
        className="w-full text-xs"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "詳細を隠す" : "正規化の詳細を表示"}
      </Button>

      {expanded && (
        <div className="space-y-2 p-3 bg-muted/30 rounded-md max-h-60 overflow-y-auto">
          <div className="text-xs font-medium mb-2">適用されたルール</div>
          <div className="space-y-1">
            {ruleList.map(({ rule, count, severity }) => (
              <div key={rule} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div
                    className={cn(
                      "w-2 h-2 rounded-full shrink-0",
                      severity === "critical" && "bg-red-500",
                      severity === "repair" && "bg-green-500",
                      severity === "info" && "bg-blue-500"
                    )}
                  />
                  <span className="truncate">{rule}</span>
                </div>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0 ml-2">
                  {count}件
                </Badge>
              </div>
            ))}
          </div>

          <Separator className="my-2" />

          <Button variant="outline" size="sm" className="w-full text-xs" onClick={downloadReport}>
            レポートをダウンロード (JSON)
          </Button>
        </div>
      )}
    </div>
  )
})
