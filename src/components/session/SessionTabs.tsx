"use client"

import * as React from "react"
import { X, FileMusic } from "lucide-react"
import { useMIDIStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export const SessionTabs = React.memo(function SessionTabs() {
  const { sessions, activeSessionId, setActiveSession, removeSession } = useMIDIStore()

  if (sessions.length === 0) {
    return null
  }

  return (
    <div className="flex items-center gap-1 px-2 py-1 bg-muted/20 border-b overflow-x-auto">
      {sessions.map((session) => {
        const isActive = session.id === activeSessionId

        return (
          <div
            key={session.id}
            className={cn(
              "flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors cursor-pointer group",
              isActive ? "bg-background border border-border shadow-sm" : "hover:bg-muted/50"
            )}
            onClick={() => setActiveSession(session.id)}
          >
            <FileMusic className="h-3 w-3 text-muted-foreground flex-shrink-0" />
            <span className="truncate max-w-[120px]">{session.filename}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-3.5 w-3.5 p-0 hover:bg-destructive/20 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={(e) => {
                e.stopPropagation()
                removeSession(session.id)
              }}
            >
              <X className="h-2.5 w-2.5" />
            </Button>
          </div>
        )
      })}

      {sessions.length > 1 && (
        <div className="text-[10px] text-muted-foreground ml-2 flex-shrink-0">
          {sessions.length}個
        </div>
      )}
    </div>
  )
})
