"use client"

import * as React from "react"
import { useDropzone, type FileRejection } from "react-dropzone"
import { Upload, FileMusic, AlertCircle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { describeFileRejections, MAX_UPLOAD_SIZE_BYTES, MIDI_ACCEPT } from "@/lib/upload"

interface FileUploaderProps {
  onFileSelect?: (files: File[]) => void
}

export function FileUploader({ onFileSelect }: FileUploaderProps) {
  const [error, setError] = React.useState<string | null>(null)

  const onDrop = React.useCallback(
    (acceptedFiles: File[], rejectedFiles: FileRejection[]) => {
      // 拒否されたファイルがあっても、受理されたファイルはそのまま読み込む
      setError(describeFileRejections(rejectedFiles))

      if (acceptedFiles.length > 0) {
        onFileSelect?.(acceptedFiles)
      }
    },
    [onFileSelect]
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: MIDI_ACCEPT,
    multiple: true,
    maxSize: MAX_UPLOAD_SIZE_BYTES,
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
        <div {...rootProps} className="flex flex-col items-center justify-center gap-4 text-center focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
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

          <div aria-live="polite" className="min-h-6">
            {error && (
              <div className="flex items-center gap-2 text-destructive bg-destructive/10 px-4 py-2 rounded-md">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="text-sm whitespace-pre-line text-left">{error}</span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
