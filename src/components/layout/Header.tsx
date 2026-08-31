"use client"

import * as React from "react"
import { Music4, Settings, Download, FileText, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "./ThemeToggle"
import { useMIDIStore } from "@/lib/store"
import { exportMIDI, validateMIDI } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { Separator } from "@/components/ui/separator"
import { formatBytes } from "@/lib/utils"

/** ブラウザ標準のダウンロードで Blob を保存する（File System Access API 非対応時） */
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export const Header = React.memo(function Header() {
  const currentData = useMIDIStore((state) => state.currentData)
  const infoPanelVisible = useMIDIStore((state) => state.infoPanelVisible)
  const trackListVisible = useMIDIStore((state) => state.trackListVisible)
  const toggleInfoPanel = useMIDIStore((state) => state.toggleInfoPanel)
  const toggleTrackList = useMIDIStore((state) => state.toggleTrackList)
  const { toast } = useToast()
  const [isExporting, setIsExporting] = React.useState(false)

  const handleExport = async () => {
    if (!currentData) return

    setIsExporting(true)
    const startTime = Date.now()

    try {
      const originalFilename = currentData.metadata?.filename || "output.mid"
      const defaultName = originalFilename.replace(/\.midi?$/i, "") + "-normalized.mid"

      const blob = await exportMIDI(currentData)
      const trackCount = currentData.tracks?.length || 0
      let savedName = defaultName

      if ("showSaveFilePicker" in window) {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: defaultName,
            types: [
              {
                description: "MIDIファイル",
                accept: {
                  "audio/midi": [".mid", ".midi"],
                },
              },
            ],
          })

          const writable = await handle.createWritable()
          await writable.write(blob)
          await writable.close()
          savedName = handle.name
        } catch (err: any) {
          if (err?.name === "AbortError") {
            toast({
              title: "キャンセル",
              description: "保存がキャンセルされました",
            })
            return
          }
          throw err
        }
      } else {
        downloadBlob(blob, defaultName)
      }

      toast({
        title: "エクスポート完了",
        description: `${savedName} (${formatBytes(blob.size, 1)}, ${trackCount}トラック) を保存しました [${Date.now() - startTime}ms]`,
      })
    } catch (error) {
      toast({
        title: "エクスポート失敗",
        description: error instanceof Error ? error.message : "エクスポートに失敗しました",
        variant: "destructive",
      })
    } finally {
      setIsExporting(false)
    }
  }

  const handleValidate = async () => {
    if (!currentData) return

    try {
      const result = await validateMIDI(currentData)
      const warningCount = result.report?.warnings?.length ?? 0

      toast({
        title: "検証完了",
        description: `コンプライアンススコア: ${Math.round(result.compliance_score * 100)}%（警告 ${warningCount}件）`,
      })
    } catch (error) {
      toast({
        title: "検証失敗",
        description: error instanceof Error ? error.message : "検証に失敗しました",
        variant: "destructive",
      })
    }
  }

  return (
    <header className="border-b bg-card shadow-xs">
      <div className="flex items-center justify-between h-12 px-3">
        <div className="flex items-center gap-2">
          <Music4 className="h-6 w-6 text-primary" />
          <div className="flex flex-col">
            <h1 className="text-base font-bold">MIDI Player</h1>
            <span className="text-[10px] text-muted-foreground leading-none">正規化ツール v0.1</span>
          </div>
        </div>

        <nav className="flex items-center gap-1">
          {/* パネル表示切り替えボタン */}
          <Button
            variant="ghost"
            size="sm"
            aria-label={trackListVisible ? "トラックリストを非表示" : "トラックリストを表示"}
            onClick={toggleTrackList}
            disabled={!currentData}
            className="h-8 px-2"
            title={trackListVisible ? "トラックリストを非表示" : "トラックリストを表示"}
          >
            {trackListVisible ? (
              <PanelLeftClose className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            aria-label={infoPanelVisible ? "詳細情報を非表示" : "詳細情報を表示"}
            onClick={toggleInfoPanel}
            disabled={!currentData}
            className="h-8 px-2"
            title={infoPanelVisible ? "詳細情報を非表示" : "詳細情報を表示"}
          >
            {infoPanelVisible ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
          </Button>

          <Separator orientation="vertical" className="h-5 mx-1" />

          <Button
            variant="ghost"
            size="sm"
            aria-label="検証レポート"
            onClick={handleValidate}
            disabled={!currentData}
            className="h-8 px-2"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline ml-1 text-xs">レポート</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            aria-label="エクスポート"
            onClick={handleExport}
            disabled={!currentData || isExporting}
            className="h-8 px-2"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline ml-1 text-xs">{isExporting ? "書き出し中..." : "エクスポート"}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            aria-label="設定"
            className="h-8 px-2"
          >
            <Settings className="h-3.5 w-3.5" />
          </Button>

          <ThemeToggle />
        </nav>
      </div>
    </header>
  )
})
