"use client"

import * as React from "react"
import { Music4, Settings, Download, FileText, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "./ThemeToggle"
import { useMIDIStore } from "@/lib/store"
import { exportMIDI, validateMIDI } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { Separator } from "@/components/ui/separator"

export const Header = React.memo(function Header() {
  const { 
    currentData, 
    setExporting, 
    setValidationReport,
    infoPanelVisible,
    trackListVisible,
    toggleInfoPanel,
    toggleTrackList
  } = useMIDIStore()
  const { toast } = useToast()

  const handleExport = async () => {
    if (!currentData) return

    setExporting(true)
    const startTime = Date.now()
    
    try {
      // デフォルトのファイル名を生成
      const originalFilename = currentData.metadata?.filename || "output.mid"
      const defaultName = originalFilename.replace(/\.mid$/i, "-normalized.mid")

      const blob = await exportMIDI(currentData)

      // File System Access APIをサポートしているか確認
      if ('showSaveFilePicker' in window) {
        try {
          // Finderダイアログを表示して保存先を選択
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: defaultName,
            types: [
              {
                description: 'MIDIファイル',
                accept: {
                  'audio/midi': ['.mid', '.midi'],
                },
              },
            ],
          })

          const writable = await handle.createWritable()
          await writable.write(blob)
          await writable.close()

          const duration = Date.now() - startTime
          const trackCount = currentData.tracks?.length || 0
          const fileSize = blob.size

          toast({
            title: "エクスポート完了",
            description: `${handle.name} (${(fileSize / 1024).toFixed(1)} KB, ${trackCount}トラック) を保存しました [${duration}ms]`,
          })
        } catch (err: any) {
          // ユーザーがキャンセルした場合
          if (err.name === 'AbortError') {
            toast({
              title: "キャンセル",
              description: "保存がキャンセルされました",
            })
          } else {
            throw err
          }
        }
      } else {
        // File System Access APIが利用できない場合は従来のダウンロード方法
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = defaultName
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)

        const duration = Date.now() - startTime
        const trackCount = currentData.tracks?.length || 0
        const fileSize = blob.size

        toast({
          title: "エクスポート完了",
          description: `${defaultName} (${(fileSize / 1024).toFixed(1)} KB, ${trackCount}トラック) を保存しました [${duration}ms]`,
        })
      }
    } catch (error) {
      toast({
        title: "エクスポート失敗",
        description: error instanceof Error ? error.message : "エクスポートに失敗しました",
        variant: "destructive",
      })
    } finally {
      setExporting(false)
    }
  }

  const handleValidate = async () => {
    if (!currentData) return

    try {
      const report = await validateMIDI(currentData)
      setValidationReport(report)

      toast({
        title: "検証完了",
        description: `コンプライアンススコア: ${Math.round(report.compliance_score * 100)}%`,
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
    <header className="border-b bg-card shadow-sm">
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
            disabled={!currentData}
            className="h-8 px-2"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline ml-1 text-xs">エクスポート</span>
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
