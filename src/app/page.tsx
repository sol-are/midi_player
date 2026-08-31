"use client"

import * as React from "react"
import { MainLayout } from "@/components/layout/MainLayout"
import { FileUploader } from "@/components/uploader/FileUploader"
import { Workspace } from "@/components/workspace/Workspace"
import { useMIDIStore } from "@/lib/store"
import { useParseMIDI, useNormalizeJob } from "@/lib/api-hooks"
import { useToast } from "@/hooks/use-toast"

export default function Home() {
  const currentData = useMIDIStore((state) => state.currentData)
  const loadFile = useMIDIStore((state) => state.loadFile)
  const setNormalizedData = useMIDIStore((state) => state.setNormalizedData)
  const normalizationOptions = useMIDIStore((state) => state.normalizationOptions)
  const { toast } = useToast()
  const parseMutation = useParseMIDI()
  const normalizeJob = useNormalizeJob()

  const handleFileSelect = async (files: File[]) => {
    for (const file of files) {
      try {
        const parseResult = await parseMutation.mutateAsync(file)
        loadFile(parseResult.midi_data)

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
          toast({
            title: "正規化に失敗しました",
            description: `${file.name}: ${normalizeError instanceof Error ? normalizeError.message : "元のデータを表示します"}`,
            variant: "destructive",
          })
        }
      } catch (error) {
        console.error("Parse error:", error)
        toast({
          title: "エラー",
          description: `${file.name}: ${error instanceof Error ? error.message : "読み込みに失敗しました"}`,
          variant: "destructive",
        })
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
