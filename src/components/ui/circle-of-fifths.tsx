"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

// キーの定義（MIDI標準に従う: -7から7）
// 五度圏の順序: C → G → D → A → E → B → F♯/G♭ → D♭ → A♭ → E♭ → B♭ → F → C
const KEYS = [
  { value: 0, majorName: "C", minorName: "Am", angle: 0 },
  { value: 1, majorName: "G", minorName: "Em", angle: 30 },
  { value: 2, majorName: "D", minorName: "Bm", angle: 60 },
  { value: 3, majorName: "A", minorName: "F♯m", angle: 90 },
  { value: 4, majorName: "E", minorName: "C♯m", angle: 120 },
  { value: 5, majorName: "B", minorName: "G♯m", angle: 150 },
  { value: 6, majorName: "F♯/G♭", minorName: "D♯m/E♭m", angle: 180 },
  { value: -5, majorName: "D♭", minorName: "B♭m", angle: 210 },
  { value: -4, majorName: "A♭", minorName: "Fm", angle: 240 },
  { value: -3, majorName: "E♭", minorName: "Cm", angle: 270 },
  { value: -2, majorName: "B♭", minorName: "Gm", angle: 300 },
  { value: -1, majorName: "F", minorName: "Dm", angle: 330 },
]

interface CircleOfFifthsProps {
  value: { key: number; mode: "major" | "minor" }
  onChange: (value: { key: number; mode: "major" | "minor" }) => void
}

export function CircleOfFifths({ value, onChange }: CircleOfFifthsProps) {
  const handleKeySelect = (keyValue: number, mode: "major" | "minor") => {
    onChange({ key: keyValue, mode })
  }

  // 円の中心と半径
  const centerX = 250
  const centerY = 250
  const outerRadius = 200  // 外側（メジャー）
  const middleRadius = 150 // 中間（境界線）
  const innerRadius = 100  // 内側（マイナー）

  // 選択されているキーのインデックスを取得
  const selectedKey = KEYS.find((k) => k.value === value.key)

  return (
    <div className="flex flex-col items-center gap-4 p-4 w-full">
      {/* 五度圏 */}
      <div className="relative w-full max-w-[500px] aspect-square">
        <svg width="100%" height="100%" viewBox="0 0 500 500" className="drop-shadow-lg">
          {/* 背景のグラデーション */}
          <defs>
            <radialGradient id="circleGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" style={{ stopColor: "hsl(var(--background))", stopOpacity: 1 }} />
              <stop offset="100%" style={{ stopColor: "hsl(var(--muted))", stopOpacity: 0.3 }} />
            </radialGradient>
            <filter id="shadow">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.1" />
            </filter>
          </defs>

          {/* 背景円 */}
          <circle
            cx={centerX}
            cy={centerY}
            r={outerRadius}
            fill="url(#circleGradient)"
            stroke="hsl(var(--border))"
            strokeWidth="2.5"
            opacity="0.4"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r={middleRadius}
            fill="none"
            stroke="hsl(var(--border))"
            strokeWidth="2.5"
            opacity="0.6"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r={innerRadius}
            fill="none"
            stroke="hsl(var(--border))"
            strokeWidth="2"
            opacity="0.4"
          />
          
          {/* 放射状の分割線 */}
          {KEYS.map((key) => {
            const angleRad = ((key.angle - 90) * Math.PI) / 180
            const innerX = centerX + innerRadius * Math.cos(angleRad)
            const innerY = centerY + innerRadius * Math.sin(angleRad)
            const outerX = centerX + outerRadius * Math.cos(angleRad)
            const outerY = centerY + outerRadius * Math.sin(angleRad)
            
            return (
              <line
                key={`divider-${key.value}`}
                x1={innerX}
                y1={innerY}
                x2={outerX}
                y2={outerY}
                stroke="hsl(var(--border))"
                strokeWidth="0.5"
                opacity="0.25"
              />
            )
          })}

          {/* 外側の円：メジャーキー */}
          {KEYS.map((key) => {
            const isMajorSelected = selectedKey?.value === key.value && value.mode === "major"
            const angleRad = ((key.angle - 90) * Math.PI) / 180
            // テキストはセグメントの中央に配置（angle + 15度）
            const textAngleRad = ((key.angle + 15 - 90) * Math.PI) / 180
            const textRadius = (outerRadius + middleRadius) / 2
            const x = centerX + textRadius * Math.cos(textAngleRad)
            const y = centerY + textRadius * Math.sin(textAngleRad)
            
            // セグメントの描画用（開始角度）
            const outerX = centerX + outerRadius * Math.cos(angleRad)
            const outerY = centerY + outerRadius * Math.sin(angleRad)
            const middleX = centerX + middleRadius * Math.cos(angleRad)
            const middleY = centerY + middleRadius * Math.sin(angleRad)
            
            // セグメントの描画用（終了角度）
            const angleStep = 30
            const nextAngleRad = (((key.angle + angleStep) - 90) * Math.PI) / 180
            const outerX2 = centerX + outerRadius * Math.cos(nextAngleRad)
            const outerY2 = centerY + outerRadius * Math.sin(nextAngleRad)
            const middleX2 = centerX + middleRadius * Math.cos(nextAngleRad)
            const middleY2 = centerY + middleRadius * Math.sin(nextAngleRad)

            return (
              <g key={`major-${key.value}`}>
                {/* セグメント（選択時の背景） */}
                {isMajorSelected && (
                  <path
                    d={`M ${middleX} ${middleY} L ${outerX} ${outerY} A ${outerRadius} ${outerRadius} 0 0 1 ${outerX2} ${outerY2} L ${middleX2} ${middleY2} A ${middleRadius} ${middleRadius} 0 0 0 ${middleX} ${middleY} Z`}
                    fill="hsl(var(--primary))"
                    opacity="0.95"
                    stroke="hsl(var(--primary))"
                    strokeWidth="1"
                    className="cursor-pointer transition-all"
                    onClick={() => handleKeySelect(key.value, "major")}
                  />
                )}
                
                {/* クリック可能なエリア（透明） */}
                <path
                  d={`M ${middleX} ${middleY} L ${outerX} ${outerY} A ${outerRadius} ${outerRadius} 0 0 1 ${outerX2} ${outerY2} L ${middleX2} ${middleY2} A ${middleRadius} ${middleRadius} 0 0 0 ${middleX} ${middleY} Z`}
                  fill="transparent"
                  stroke="hsl(var(--border))"
                  strokeWidth="0.5"
                  opacity="0.3"
                  className="cursor-pointer hover:fill-[hsl(var(--primary))] hover:opacity-30 transition-all"
                  onClick={() => handleKeySelect(key.value, "major")}
                />

                {/* テキスト */}
                {key.majorName.includes('/') ? (
                  // 複合表記の場合は2行に分ける
                  <>
                    <text
                      x={x}
                      y={y - 6}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={cn(
                        "font-bold cursor-pointer select-none transition-all pointer-events-none",
                        isMajorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--foreground))]"
                      )}
                      style={{ 
                        fontSize: "13px",
                        fontFamily: "system-ui, -apple-system, sans-serif"
                      }}
                    >
                      {key.majorName.split('/')[0]}
                    </text>
                    <text
                      x={x}
                      y={y + 8}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={cn(
                        "font-bold cursor-pointer select-none transition-all pointer-events-none",
                        isMajorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--foreground))]"
                      )}
                      style={{ 
                        fontSize: "13px",
                        fontFamily: "system-ui, -apple-system, sans-serif"
                      }}
                    >
                      {key.majorName.split('/')[1]}
                    </text>
                  </>
                ) : (
                  <text
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className={cn(
                      "font-bold cursor-pointer select-none transition-all pointer-events-none",
                      isMajorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--foreground))]"
                    )}
                    style={{ 
                      fontSize: "18px",
                      fontFamily: "system-ui, -apple-system, sans-serif"
                    }}
                  >
                    {key.majorName}
                  </text>
                )}
              </g>
            )
          })}

          {/* 内側の円：マイナーキー */}
          {KEYS.map((key) => {
            const isMinorSelected = selectedKey?.value === key.value && value.mode === "minor"
            const angleRad = ((key.angle - 90) * Math.PI) / 180
            // テキストはセグメントの中央に配置（angle + 15度）
            const textAngleRad = ((key.angle + 15 - 90) * Math.PI) / 180
            const textRadius = (middleRadius + innerRadius) / 2
            const x = centerX + textRadius * Math.cos(textAngleRad)
            const y = centerY + textRadius * Math.sin(textAngleRad)
            
            // セグメントの描画用（開始角度）
            const middleX = centerX + middleRadius * Math.cos(angleRad)
            const middleY = centerY + middleRadius * Math.sin(angleRad)
            const innerX = centerX + innerRadius * Math.cos(angleRad)
            const innerY = centerY + innerRadius * Math.sin(angleRad)
            
            // セグメントの描画用（終了角度）
            const angleStep = 30
            const nextAngleRad = (((key.angle + angleStep) - 90) * Math.PI) / 180
            const middleX2 = centerX + middleRadius * Math.cos(nextAngleRad)
            const middleY2 = centerY + middleRadius * Math.sin(nextAngleRad)
            const innerX2 = centerX + innerRadius * Math.cos(nextAngleRad)
            const innerY2 = centerY + innerRadius * Math.sin(nextAngleRad)

            return (
              <g key={`minor-${key.value}`}>
                {/* セグメント（選択時の背景） */}
                {isMinorSelected && (
                  <path
                    d={`M ${innerX} ${innerY} L ${middleX} ${middleY} A ${middleRadius} ${middleRadius} 0 0 1 ${middleX2} ${middleY2} L ${innerX2} ${innerY2} A ${innerRadius} ${innerRadius} 0 0 0 ${innerX} ${innerY} Z`}
                    fill="hsl(var(--primary))"
                    opacity="0.95"
                    stroke="hsl(var(--primary))"
                    strokeWidth="1"
                    className="cursor-pointer transition-all"
                    onClick={() => handleKeySelect(key.value, "minor")}
                  />
                )}
                
                {/* クリック可能なエリア（透明） */}
                <path
                  d={`M ${innerX} ${innerY} L ${middleX} ${middleY} A ${middleRadius} ${middleRadius} 0 0 1 ${middleX2} ${middleY2} L ${innerX2} ${innerY2} A ${innerRadius} ${innerRadius} 0 0 0 ${innerX} ${innerY} Z`}
                  fill="transparent"
                  stroke="hsl(var(--border))"
                  strokeWidth="0.5"
                  opacity="0.3"
                  className="cursor-pointer hover:fill-[hsl(var(--primary))] hover:opacity-30 transition-all"
                  onClick={() => handleKeySelect(key.value, "minor")}
                />

                {/* テキスト */}
                {key.minorName.includes('/') ? (
                  // 複合表記の場合は2行に分ける
                  <>
                    <text
                      x={x}
                      y={y - 5}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={cn(
                        "font-semibold cursor-pointer select-none transition-all pointer-events-none",
                        isMinorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--muted-foreground))]"
                      )}
                      style={{ 
                        fontSize: "10px",
                        fontFamily: "system-ui, -apple-system, sans-serif"
                      }}
                    >
                      {key.minorName.split('/')[0]}
                    </text>
                    <text
                      x={x}
                      y={y + 6}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={cn(
                        "font-semibold cursor-pointer select-none transition-all pointer-events-none",
                        isMinorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--muted-foreground))]"
                      )}
                      style={{ 
                        fontSize: "10px",
                        fontFamily: "system-ui, -apple-system, sans-serif"
                      }}
                    >
                      {key.minorName.split('/')[1]}
                    </text>
                  </>
                ) : (
                  <text
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className={cn(
                      "font-semibold cursor-pointer select-none transition-all pointer-events-none",
                      isMinorSelected ? "fill-[hsl(var(--primary-foreground))]" : "fill-[hsl(var(--muted-foreground))]"
                    )}
                    style={{ 
                      fontSize: "14px",
                      fontFamily: "system-ui, -apple-system, sans-serif"
                    }}
                  >
                    {key.minorName}
                  </text>
                )}
              </g>
            )
          })}

          {/* 中央のラベル */}
          <circle
            cx={centerX}
            cy={centerY}
            r="85"
            fill="hsl(var(--background))"
            stroke="hsl(var(--primary))"
            strokeWidth="3"
            opacity="0.98"
            filter="url(#shadow)"
          />
          {(() => {
            const displayName = selectedKey 
              ? (value.mode === "major" ? selectedKey.majorName : selectedKey.minorName)
              : "?"
            const isCompound = displayName.includes('/')
            
            return isCompound ? (
              <>
                <text
                  x={centerX}
                  y={centerY - 18}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-bold fill-[hsl(var(--primary))]"
                  style={{ fontSize: "32px", fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {displayName.split('/')[0]}
                </text>
                <text
                  x={centerX}
                  y={centerY + 6}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-bold fill-[hsl(var(--primary))]"
                  style={{ fontSize: "32px", fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {displayName.split('/')[1]}
                </text>
                <text
                  x={centerX}
                  y={centerY + 34}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-medium fill-[hsl(var(--muted-foreground))]"
                  style={{ fontSize: "11px", fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {selectedKey ? (value.mode === "major" ? "Major" : "Minor") : ""}
                </text>
              </>
            ) : (
              <>
                <text
                  x={centerX}
                  y={centerY - 8}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-bold fill-[hsl(var(--primary))]"
                  style={{ fontSize: "48px", fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {displayName}
                </text>
                <text
                  x={centerX}
                  y={centerY + 30}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-medium fill-[hsl(var(--muted-foreground))]"
                  style={{ fontSize: "13px", fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {selectedKey ? (value.mode === "major" ? "Major" : "Minor") : ""}
                </text>
              </>
            )
          })()}
        </svg>
      </div>
    </div>
  )
}

