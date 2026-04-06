"use client"

import * as React from "react"
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { useMIDIStore } from "@/lib/store"

export function ReportPanel() {
  const { normalizationReport, validationReport } = useMIDIStore()

  const report = normalizationReport || validationReport

  if (!report) {
    return <div className="p-8 text-center text-muted-foreground">レポートがありません</div>
  }

  const modifications = report.report?.modifications || report.modifications || []
  const warnings = report.report?.warnings || report.warnings || []
  const recommendations = report.report?.recommendations || report.recommendations || []
  const statistics = report.report?.statistics || report.statistics

  return (
    <div className="space-y-6 p-6 overflow-y-auto">
      {/* サマリー */}
      <Card>
        <CardHeader>
          <CardTitle>サマリー</CardTitle>
          <CardDescription>
            {report.report?.original_file || report.original_file || "ファイル名不明"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatItem label="トラック数" value={statistics?.total_tracks || 0} />
            <StatItem label="イベント数" value={statistics?.total_events || 0} />
            <StatItem label="修正" value={modifications.length} />
            <StatItem label="警告" value={warnings.length} />
          </div>

          {report.compliance_score !== undefined && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">コンプライアンススコア</span>
                <span className="text-2xl font-bold text-primary">
                  {Math.round(report.compliance_score * 100)}%
                </span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all"
                  style={{ width: `${report.compliance_score * 100}%` }}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 修正内容 */}
      {modifications.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-600" />
              修正内容
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {modifications.map((mod: any, i: number) => (
                <ModificationItem key={i} modification={mod} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 警告 */}
      {warnings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-yellow-600" />
              警告
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {warnings.map((warn: any, i: number) => (
                <WarningItem key={i} warning={warn} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 推奨事項 */}
      {recommendations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="h-5 w-5 text-blue-600" />
              推奨事項
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {recommendations.map((rec: any, i: number) => (
                <RecommendationItem key={i} recommendation={rec} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function StatItem({ label, value }: { label: string; value: number }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold">{value.toLocaleString()}</p>
    </div>
  )
}

function ModificationItem({ modification }: { modification: any }) {
  const severityColors: Record<string, string> = {
    info: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
    repair: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
    critical: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300",
  }
  const severityColor = severityColors[modification.severity] || "bg-gray-100 text-gray-700"

  return (
    <div className="border rounded-lg p-3 space-y-2">
      <div className="flex items-start gap-2">
        <span className={cn("px-2 py-1 text-xs rounded-md font-medium", severityColor)}>
          {modification.severity}
        </span>
        <div className="flex-1">
          <p className="text-sm font-medium">{modification.rule}</p>
          <p className="text-sm text-muted-foreground mt-1">{modification.description}</p>
          {modification.location && (
            <p className="text-xs text-muted-foreground mt-1">
              Track {modification.location.track}
              {modification.location.tick !== undefined && ` @ tick ${modification.location.tick}`}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function WarningItem({ warning }: { warning: any }) {
  const severityColors: Record<string, string> = {
    low: "text-yellow-600",
    medium: "text-orange-600",
    high: "text-red-600",
  }
  const severityColor = severityColors[warning.severity] || "text-gray-600"

  return (
    <div className="border rounded-lg p-3 space-y-2">
      <div className="flex items-start gap-2">
        <AlertCircle className={cn("h-5 w-5 flex-shrink-0", severityColor)} />
        <div className="flex-1">
          <p className="text-sm font-medium">{warning.message}</p>
          {warning.suggestion && (
            <p className="text-sm text-muted-foreground mt-1">💡 {warning.suggestion}</p>
          )}
          {warning.location && (
            <p className="text-xs text-muted-foreground mt-1">
              Track {warning.location.track}
              {warning.location.tick !== undefined && ` @ tick ${warning.location.tick}`}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

function RecommendationItem({ recommendation }: { recommendation: any }) {
  return (
    <div className="border rounded-lg p-3">
      <div className="flex items-start gap-2">
        <Info className="h-5 w-5 text-blue-600 flex-shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-medium">{recommendation.category}</p>
          <p className="text-sm text-muted-foreground mt-1">{recommendation.description}</p>
          <span className="inline-block mt-2 px-2 py-1 text-xs bg-secondary rounded-md">
            影響度: {recommendation.impact}
          </span>
        </div>
      </div>
    </div>
  )
}
