"use client"

import * as React from "react"
import { useDropzone, type FileRejection } from "react-dropzone"
import { Upload, FileMusic, AlertCircle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn, formatBytes } from "@/lib/utils"

interface FileUploaderProps {
  onFileSelect?: (files: File[]) => void
}

export function FileUploader({ onFileSelect }: FileUploaderProps) {
  const [error, setError] = React.useState<string | null>(null)

  const onDrop = React.useCallback(
    (acceptedFiles: File[], rejectedFiles: FileRejection[]) => {
      setError(null)

      if (rejectedFiles.length > 0) {
        setError("MIDIファイル (.mid, .midi) のみアップロード可能です")
        return
      }

      if (acceptedFiles.length > 0) {
        onFileSelect?.(acceptedFiles)
        console.log(
          "Accepted files:",
          acceptedFiles.map((f) => ({
            name: f.name,
            size: formatBytes(f.size),
            type: f.type,
          }))
        )
      }
    },
    [onFileSelect]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "audio/midi": [".mid", ".midi"],
      "audio/x-midi": [".mid", ".midi"],
    },
    multiple: true,
    maxSize: 50 * 1024 * 1024, // 50MB
  })

  const rootProps = getRootProps({
    role: "button",
    tabIndex: 0,
    "aria-label": "MIDIファイルをアップロード",
    "aria-describedby": "uploader-instructions",
    "aria-busy": isDragActive,
  })

  return (
    <Card
      className={cn(
        "w-full max-w-2xl border-2 border-dashed transition-colors cursor-pointer",
        isDragActive
          ? "border-primary bg-primary/5"
          : "border-muted-foreground/25 hover:border-primary/50"
      )}
    >
      <CardContent className="p-12">
        <div {...rootProps} className="flex flex-col items-center justify-center gap-4 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
          <input {...getInputProps()} aria-label="MIDIファイルを選択" />

          <div className="rounded-full bg-primary/10 p-6">
            {isDragActive ? (
              <Upload className="h-12 w-12 text-primary animate-bounce" />
            ) : (
              <FileMusic className="h-12 w-12 text-primary" />
            )}
          </div>

          <div className="space-y-2" id="uploader-instructions">
            <h3 className="text-2xl font-semibold">
              {isDragActive ? "ここにドロップ..." : "MIDIファイルをアップロード"}
            </h3>
            <p className="text-muted-foreground">
              ドラッグ＆ドロップ、またはクリックしてファイルを選択
            </p>
            <p className="text-sm text-muted-foreground">
              対応形式: .mid, .midi（最大 50MB、複数ファイル対応）
            </p>
          </div>

          <div aria-live="polite" className="min-h-[1.5rem]">
            {error && (
              <div className="flex items-center gap-2 text-destructive bg-destructive/10 px-4 py-2 rounded-md">
                <AlertCircle className="h-4 w-4" />
                <span className="text-sm">{error}</span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
