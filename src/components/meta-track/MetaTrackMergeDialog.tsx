"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { MetaTrackDiff } from "./MetaTrackDiff"
import { FileMusic, FilePlus, AlertCircle } from "lucide-react"
import { cn } from "@/lib/utils"

interface MetaTrackMergeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  existingMeta: any
  newMeta: any
  newFileName: string
  onConfirm: (useExisting: boolean) => void
  isLoading?: boolean
}

export function MetaTrackMergeDialog({
  open,
  onOpenChange,
  existingMeta,
  newMeta,
  newFileName,
  onConfirm,
  isLoading = false,
}: MetaTrackMergeDialogProps) {
  const [selectedOption, setSelectedOption] = React.useState<"existing" | "new">("existing")

  const handleConfirm = () => {
    onConfirm(selectedOption === "existing")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto w-[95vw] sm:w-full">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <FileMusic className="h-4 w-4 sm:h-5 sm:w-5" />
            メタトラックの選択
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            新しいMIDIファイル「{newFileName}」を追加します。
            <br className="hidden sm:block" />
            <span className="sm:hidden"> </span>
            既存のメタトラック情報を使用するか、新しいメタトラックを使用するか選択してください。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 sm:space-y-6 py-3 sm:py-4">
          {/* オプション選択 */}
          <div className="space-y-2 sm:space-y-3">
            <Label className="text-sm sm:text-base">メタトラックを選択</Label>

            {/* 既存のメタトラックを使用 */}
            <div
              onClick={() => setSelectedOption("existing")}
              className={cn(
                "flex items-start gap-2 sm:gap-3 p-3 sm:p-4 border-2 rounded-lg cursor-pointer transition-all hover:bg-accent/50 active:scale-98",
                selectedOption === "existing"
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-muted hover:border-primary/50"
              )}
              role="button"
              tabIndex={0}
              aria-label="既存のメタトラックを使用"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  setSelectedOption("existing")
                }
              }}
            >
              <div className="flex-shrink-0 mt-0.5">
                <div
                  className={cn(
                    "w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 flex items-center justify-center transition-all",
                    selectedOption === "existing"
                      ? "border-primary bg-primary"
                      : "border-muted-foreground"
                  )}
                >
                  {selectedOption === "existing" && (
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-primary-foreground rounded-full" />
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                  <FileMusic className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary flex-shrink-0" />
                  <h4 className="font-semibold text-xs sm:text-sm">既存のメタトラックを使用</h4>
                </div>
                <p className="text-[10px] sm:text-xs text-muted-foreground leading-relaxed">
                  現在のセッションのテンポ、拍子、調号などを維持します（推奨）
                </p>
              </div>
            </div>

            {/* 新しいメタトラックを使用 */}
            <div
              onClick={() => setSelectedOption("new")}
              className={cn(
                "flex items-start gap-2 sm:gap-3 p-3 sm:p-4 border-2 rounded-lg cursor-pointer transition-all hover:bg-accent/50 active:scale-98",
                selectedOption === "new"
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-muted hover:border-primary/50"
              )}
              role="button"
              tabIndex={0}
              aria-label="新しいメタトラックを使用"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  setSelectedOption("new")
                }
              }}
            >
              <div className="flex-shrink-0 mt-0.5">
                <div
                  className={cn(
                    "w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 flex items-center justify-center transition-all",
                    selectedOption === "new"
                      ? "border-primary bg-primary"
                      : "border-muted-foreground"
                  )}
                >
                  {selectedOption === "new" && (
                    <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-primary-foreground rounded-full" />
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2 mb-1">
                  <FilePlus className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary flex-shrink-0" />
                  <h4 className="font-semibold text-xs sm:text-sm">新しいメタトラックを使用</h4>
                </div>
                <p className="text-[10px] sm:text-xs text-muted-foreground leading-relaxed">
                  追加するMIDIファイルのメタ情報（テンポ、拍子など）で置き換えます
                </p>
              </div>
            </div>
          </div>

          <Separator />

          {/* 差分表示 */}
          <div className="space-y-2">
            <Label className="text-sm sm:text-base">メタトラック情報の差分</Label>
            <MetaTrackDiff existingMeta={existingMeta} newMeta={newMeta} />
          </div>

          {/* 注意事項 */}
          <div className="flex items-start gap-2 p-2.5 sm:p-3 rounded-md bg-blue-500/10 border border-blue-500/20">
            <AlertCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-blue-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] sm:text-xs text-blue-700 dark:text-blue-400 leading-relaxed">
                <strong>ヒント:</strong>{" "}
                異なるテンポや拍子のトラックを統合する場合は、既存のメタトラックを使用することを推奨します。
                新しいメタトラックを使用すると、既存の演奏トラックとタイミングがずれる可能性があります。
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 flex-col sm:flex-row">
          <Button 
            variant="outline" 
            onClick={() => onOpenChange(false)} 
            disabled={isLoading}
            className="w-full sm:w-auto"
          >
            キャンセル
          </Button>
          <Button 
            onClick={handleConfirm} 
            disabled={isLoading}
            className="w-full sm:w-auto"
          >
            {isLoading ? "追加中..." : "トラックを追加"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

