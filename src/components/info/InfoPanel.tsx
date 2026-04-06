"use client"

import * as React from "react"
import { Info, Music, Clock, Hash, Layers, Edit2, Check, X, Music2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useMIDIStore } from "@/lib/store"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { cn, formatBytes, formatKeySignature, getKeySignatureName } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { CircleOfFifths } from "@/components/ui/circle-of-fifths"

export const InfoPanel = React.memo(function InfoPanel() {
  const { currentData, setCurrentData, normalizationReport } = useMIDIStore()
  const [editingTempo, setEditingTempo] = React.useState(false)
  const [tempTempo, setTempTempo] = React.useState("120")
  const [editingTimeSignature, setEditingTimeSignature] = React.useState(false)
  const [tempTimeSignature, setTempTimeSignature] = React.useState({ numerator: 4, denominator: 4 })
  const [editingKey, setEditingKey] = React.useState(false)
  const [tempKey, setTempKey] = React.useState<{ key: number; mode: "major" | "minor" }>({ key: 0, mode: "major" })

  React.useEffect(() => {
    if (currentData?.tracks?.[0]) {
      const tempoEvent = currentData.tracks[0].events.find(
        (e: any) => e.type === "set_tempo" || e.meta_type === "set_tempo"
      )
      if (tempoEvent?.data?.bpm) {
        setTempTempo(String(tempoEvent.data.bpm))
      }

      const tsEvent = currentData.tracks[0].events.find(
        (e: any) => e.type === "time_signature" || e.meta_type === "time_signature"
      )
      if (tsEvent?.data) {
        setTempTimeSignature({
          numerator: tsEvent.data.numerator || 4,
          denominator: tsEvent.data.denominator || 4,
        })
      }

      const keyEvent = currentData.tracks[0].events.find(
        (e: any) => e.type === "key_signature" || e.meta_type === "key_signature"
      )
      if (keyEvent?.data) {
        const keyValue = typeof keyEvent.data.key === 'string' 
          ? parseKeyString(keyEvent.data.key) 
          : (keyEvent.data.key || 0)
        const mode = keyEvent.data.mode === "minor" ? "minor" : "major"
        setTempKey({ key: keyValue, mode })
      }
    }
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
  const performanceTracks = tracks.filter((_: any, idx: number) => idx !== 0)
  const totalEvents = performanceTracks.reduce(
    (sum: number, track: any) => sum + (track.events?.length || 0),
    0
  )

  // テンポ情報の取得
  const tempoEvent = tracks[0]?.events?.find(
    (e: any) => e.type === "set_tempo" || e.meta_type === "set_tempo"
  )
  const currentBPM = tempoEvent?.data?.bpm || 120

  // 拍子情報の取得
  const tsEvent = tracks[0]?.events?.find(
    (e: any) => e.type === "time_signature" || e.meta_type === "time_signature"
  )
  const timeSignature = tsEvent?.data || { numerator: 4, denominator: 4 }

  // キー情報の取得
  const keyEvent = tracks[0]?.events?.find(
    (e: any) => e.type === "key_signature" || e.meta_type === "key_signature"
  )
  const keySignature = keyEvent?.data
  const keyString = keySignature ? getKeyString(keySignature.key, keySignature.mode) : null

  const handleTempoSave = () => {
    if (!currentData || !tracks[0]) return

    const newBPM = parseFloat(tempTempo)
    if (isNaN(newBPM) || newBPM < 1 || newBPM > 999) {
      alert("テンポは 1 〜 999 の範囲で入力してください")
      return
    }

    const newTracks = [...tracks]
    const tempoEventIndex = newTracks[0].events.findIndex(
      (e: any) => (e.type === "set_tempo" || e.meta_type === "set_tempo") && e.tick === 0
    )

    const newTempoEvent = {
      tick: 0,
      delta_time: 0,
      type: "set_tempo",
      meta_type: "set_tempo",
      data: {
        microseconds_per_quarter_note: Math.round(60000000 / newBPM),
        bpm: newBPM,
      },
    }

    if (tempoEventIndex >= 0) {
      newTracks[0].events[tempoEventIndex] = newTempoEvent
    } else {
      newTracks[0].events.unshift(newTempoEvent)
    }

    setCurrentData({ ...currentData, tracks: newTracks })
    setEditingTempo(false)
  }

  const handleTimeSignatureSave = () => {
    if (!currentData || !tracks[0]) return

    const newTracks = [...tracks]
    const tsEventIndex = newTracks[0].events.findIndex(
      (e: any) => (e.type === "time_signature" || e.meta_type === "time_signature") && e.tick === 0
    )

    const newTSEvent = {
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
    }

    if (tsEventIndex >= 0) {
      newTracks[0].events[tsEventIndex] = newTSEvent
    } else {
      newTracks[0].events.unshift(newTSEvent)
    }

    setCurrentData({ ...currentData, tracks: newTracks })
    setEditingTimeSignature(false)
  }

  const handleKeySave = () => {
    if (!currentData || !tracks[0]) return

    const newTracks = [...tracks]
    const keyEventIndex = newTracks[0].events.findIndex(
      (e: any) => (e.type === "key_signature" || e.meta_type === "key_signature") && e.tick === 0
    )

    // getKeyStringFromValueは"C"や"Am"の形式を返すので、調名のみを抽出
    const keyString = getKeyStringFromValue(tempKey.key, tempKey.mode)
    const keyName = keyString.endsWith("m") ? keyString.slice(0, -1) : keyString
    
    const newKeyEvent = {
      tick: 0,
      delta_time: 0,
      type: "key_signature",
      meta_type: "key_signature",
      data: {
        key: keyName,        // 調名のみ（例: "C", "A", "F#"）
        mode: tempKey.mode,  // "major" or "minor"
      },
    }

    if (keyEventIndex >= 0) {
      newTracks[0].events[keyEventIndex] = newKeyEvent
    } else {
      newTracks[0].events.unshift(newKeyEvent)
    }

    setCurrentData({ ...currentData, tracks: newTracks })
    setEditingKey(false)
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
                <div className="text-2xl font-bold text-primary">{currentBPM}</div>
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
                    setTempTimeSignature({
                      numerator: timeSignature.numerator,
                      denominator: timeSignature.denominator,
                    })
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
                  {keySignature.mode === "minor" ? "マイナー" : "メジャー"}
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
      <Dialog open={editingKey} onOpenChange={setEditingKey}>
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>調号（キー）の編集</DialogTitle>
          </DialogHeader>
          <CircleOfFifths value={tempKey} onChange={setTempKey} />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setEditingKey(false)
                // 元の値に戻す
                if (keyEvent?.data) {
                  const keyValue = typeof keyEvent.data.key === 'string' 
                    ? parseKeyString(keyEvent.data.key) 
                    : (keyEvent.data.key || 0)
                  const mode = keyEvent.data.mode === "minor" ? "minor" : "major"
                  setTempKey({ key: keyValue, mode })
                }
              }}
            >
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

// キー値から文字列に変換するヘルパー関数
function getKeyStringFromValue(keyValue: number, mode: "major" | "minor"): string {
  const keys = [
    { value: 0, major: "C", minor: "Am" },
    { value: 1, major: "G", minor: "Em" },
    { value: 2, major: "D", minor: "Bm" },
    { value: 3, major: "A", minor: "F#m" },
    { value: 4, major: "E", minor: "C#m" },
    { value: 5, major: "B", minor: "G#m" },
    { value: 6, major: "F#/Gb", minor: "D#m/Ebm" },
    { value: -5, major: "Db", minor: "Bbm" },
    { value: -4, major: "Ab", minor: "Fm" },
    { value: -3, major: "Eb", minor: "Cm" },
    { value: -2, major: "Bb", minor: "Gm" },
    { value: -1, major: "F", minor: "Dm" },
  ]
  
  const key = keys.find((k) => k.value === keyValue)
  if (!key) return mode === "major" ? "C" : "Am"
  return mode === "major" ? key.major : key.minor
}

// 文字列からキー値に変換するヘルパー関数
function parseKeyString(keyStr: string): number {
  const keyMap: Record<string, number> = {
    "C": 0, "Am": 0,
    "G": 1, "Em": 1,
    "D": 2, "Bm": 2,
    "A": 3, "F#m": 3, "Fsm": 3,
    "E": 4, "C#m": 4, "Csm": 4,
    "B": 5, "G#m": 5, "Gsm": 5,
    "F#": 6, "Fs": 6, "Gb": 6, "F#/Gb": 6,
    "D#m": 6, "Dsm": 6, "Ebm": 6, "Efm": 6, "D#m/Ebm": 6,
    "Db": -5, "Cs": -5, "C#": -5, "Bbm": -5, "Bfm": -5,
    "Ab": -4, "Fm": -4,
    "Eb": -3, "Cm": -3,
    "Bb": -2, "Bf": -2, "Gm": -2,
    "F": -1, "Dm": -1,
  }
  return keyMap[keyStr] || 0
}

// キーデータから表示文字列を取得
function getKeyString(key: any, mode: string): string {
  // keyは常に調名のみの文字列であるべき（例: "C", "B", "F#"）
  // modeは "major" or "minor"
  if (typeof key === 'string') {
    return formatKeySignature(key, mode)
  }
  
  // 数値の場合は古いロジックを使用（後方互換性のため）
  // getKeyStringFromValueは "C" or "Am" の形式を返す
  const keyStr = getKeyStringFromValue(key, mode === "minor" ? "minor" : "major")
  
  // "Am"のような形式から調名とモードを抽出
  const isMinor = keyStr.endsWith("m")
  const keyName = isMinor ? keyStr.slice(0, -1) : keyStr
  const actualMode = isMinor ? "minor" : "major"
  
  return formatKeySignature(keyName, actualMode)
}

const NormalizationDetails = React.memo(function NormalizationDetails({ report }: { report: any }) {
  const [expanded, setExpanded] = React.useState(false)

  const modifications = report.report?.modifications || report.modifications || []

  // ルールごとにグループ化
  const ruleGroups = modifications.reduce((acc: any, mod: any) => {
    const rule = mod.rule || "その他"
    if (!acc[rule]) {
      acc[rule] = []
    }
    acc[rule].push(mod)
    return acc
  }, {})

  const ruleList = Object.entries(ruleGroups).map(([rule, mods]: [string, any]) => ({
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
                      "w-2 h-2 rounded-full flex-shrink-0",
                      severity === "critical" && "bg-red-500",
                      severity === "repair" && "bg-green-500",
                      severity === "info" && "bg-blue-500"
                    )}
                  />
                  <span className="truncate">{rule}</span>
                </div>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 flex-shrink-0 ml-2">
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
