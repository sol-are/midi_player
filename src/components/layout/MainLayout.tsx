"use client"

import * as React from "react"
import { Header } from "./Header"
import { Toaster } from "@/components/ui/toaster"
import { cn } from "@/lib/utils"

interface MainLayoutProps {
  children: React.ReactNode
  className?: string
}

export function MainLayout({ children, className }: MainLayoutProps) {
  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-background">
      <Header />
      <main className={cn("flex-1 overflow-hidden", className)}>{children}</main>
      <Toaster />
    </div>
  )
}
