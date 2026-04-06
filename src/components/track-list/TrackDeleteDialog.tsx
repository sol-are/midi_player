"use client"

import * as React from "react"
import { AlertTriangle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface TrackDeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trackName: string
  trackIndex: number
  eventCount: number
  onConfirm: () => void
  isLoading?: boolean
}

export function TrackDeleteDialog({
  open,
  onOpenChange,
  trackName,
  trackIndex,
  eventCount,
  onConfirm,
  isLoading = false,
}: TrackDeleteDialogProps) {
  const handleConfirm = () => {
    onConfirm()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex-shrink-0 w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5 text-destructive" />
            </div>
            <DialogTitle className="text-left">トラックを削除</DialogTitle>
          </div>
          <DialogDescription className="text-left">
            以下のトラックを削除しようとしています
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-4">
          <div className="p-3 bg-muted rounded-md space-y-1">
            <div className="font-medium text-foreground">
              {trackName || `Track ${trackIndex}`}
            </div>
            <div className="text-xs text-muted-foreground">
              トラック番号: {trackIndex} | イベント数: {eventCount}
            </div>
          </div>
          <div className="text-sm font-medium text-destructive">
            この操作は取り消せません。本当に削除しますか？
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            キャンセル
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={isLoading}
          >
            {isLoading ? "削除中..." : "削除する"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

