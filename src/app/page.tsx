"use client"

import * as React from "react"
import { MainLayout } from "@/components/layout/MainLayout"
import { FileUploader } from "@/components/uploader/FileUploader"
import { Workspace } from "@/components/workspace/Workspace"
import { useMIDIStore } from "@/lib/store"
import { useParseMIDI, useNormalizeJob } from "@/lib/api-hooks"
import { useToast } from "@/hooks/use-toast"

export default function Home() {
  const { currentData, addSession, setNormalizedData, setLoading, normalizationOptions } = useMIDIStore()
  const { toast } = useToast()
  const parseMutation = useParseMIDI()
  const normalizeJob = useNormalizeJob()

  const handleFileSelect = async (files: File[]) => {
    if (files.length === 0) return

    // 複数ファイルを処理
    for (const file of files) {
      setLoading(true)

      try {
        // パース
        const parseResult = await parseMutation.mutateAsync(file)
        addSession(parseResult.midi_data, file.name)

        toast({
          title: "読み込み成功",
          description: `${file.name} を読み込みました`,
        })

        // 自動正規化
        try {
          const normalizeResult = await normalizeJob.mutateAsync({
            midiData: parseResult.midi_data,
            options: { ...normalizationOptions },
          })
          setNormalizedData(normalizeResult.midi_data, normalizeResult.report)

          const modCount = normalizeResult.report?.modifications?.length || 0
          if (modCount > 0) {
            toast({
              title: "正規化完了",
              description: `${file.name}: ${modCount}件の修正を適用しました`,
            })
          }
        } catch (normalizeError) {
          console.error("Normalization error:", normalizeError)
          // 正規化に失敗してもオリジナルデータは表示
        }
      } catch (error) {
        console.error("Parse error:", error)
        toast({
          title: "エラー",
          description: `${file.name}: ${error instanceof Error ? error.message : "読み込みに失敗しました"}`,
          variant: "destructive",
        })
      } finally {
        setLoading(false)
      }
    }
  }

  return (
    <MainLayout>
      {!currentData ? (
        <div className="flex items-center justify-center h-full">
          <FileUploader onFileSelect={handleFileSelect} />
        </div>
      ) : (
        <Workspace />
      )}
    </MainLayout>
  )
}
