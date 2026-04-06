"use client"

import * as React from "react"
import { cn, midiNoteToName } from "@/lib/utils"
import { useMIDIStore } from "@/lib/store"
import { MIDIPlaybackEngine, NoteEvent } from "@/lib/midi-playback"

interface PianoRollProps {
  className?: string
  onScroll?: (scrollLeft: number, scrollTop: number) => void
}

// グローバルエンジンインスタンス（SeeMusicと同じパターン）
let globalDAWEngine: MIDIPlaybackEngine | null = null
let globalDAWIntroOffsetTick: number = 0
let globalDAWIntroTimerRef: { current: number | null } = { current: null }
let globalDAWCurrentTickRef: { current: number } = { current: 0 }
let globalDAWSetPlayback: ((state: any) => void) | null = null
let globalDAWTicksPerMeasure: number = 1920
let globalDAWTimeSignature: { numerator: number; denominator: number } = { numerator: 4, denominator: 4 }

// イントロ期間を処理してからMIDI再生を開始する関数（DAW用）
const playDAWWithIntro = async (startTick: number, baseTempo: number) => {
  if (!globalDAWEngine || !globalDAWSetPlayback) return
  
  // イントロ期間をクリア
  if (globalDAWIntroTimerRef.current) {
    cancelAnimationFrame(globalDAWIntroTimerRef.current)
    globalDAWIntroTimerRef.current = null
  }
  
  if (startTick < 0) {
    // 負のtickから開始：イントロ期間を手動でアニメーション
    globalDAWCurrentTickRef.current = startTick
    globalDAWSetPlayback({ currentTick: startTick, isPlaying: true, isPaused: false })
    
    const startTime = performance.now()
    const introTicks = Math.abs(startTick)
    const ppqn = 480 // PPQN=480と仮定
    const ticksPerSecond = (baseTempo / 60) * ppqn
    const introDuration = (introTicks / ticksPerSecond) * 1000 // ミリ秒
    
    const animateIntro = (currentTime: number) => {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / introDuration, 1.0)
      const currentTick = startTick + introTicks * progress
      
      globalDAWCurrentTickRef.current = currentTick
      globalDAWSetPlayback?.({ currentTick })
      
      if (progress < 1.0) {
        globalDAWIntroTimerRef.current = requestAnimationFrame(animateIntro)
      } else {
        // イントロ終了、実際のMIDI再生を開始
        globalDAWIntroTimerRef.current = null
        globalDAWEngine?.play(0)
      }
    }
    
    globalDAWIntroTimerRef.current = requestAnimationFrame(animateIntro)
  } else {
    // 0以上のtickから開始：通常の再生
    await globalDAWEngine.play(startTick)
  }
}

export function getDAWEngine(): MIDIPlaybackEngine | null {
  if (!globalDAWEngine) return null
  // カスタムplayメソッドでラップしたエンジンを返す
  return {
    ...globalDAWEngine,
    play: async (startTick: number = 0) => {
      const baseTempo = globalDAWEngine?.getBaseTempo() || 120
      await playDAWWithIntro(startTick, baseTempo)
    },
    stop: () => {
      if (globalDAWIntroTimerRef.current) {
        cancelAnimationFrame(globalDAWIntroTimerRef.current)
        globalDAWIntroTimerRef.current = null
      }
      globalDAWEngine?.stop()
      if (globalDAWSetPlayback) {
        globalDAWSetPlayback({ currentTick: globalDAWIntroOffsetTick, isPlaying: false, isPaused: false })
      }
    },
    pause: () => {
      if (globalDAWIntroTimerRef.current) {
        cancelAnimationFrame(globalDAWIntroTimerRef.current)
        globalDAWIntroTimerRef.current = null
      }
      globalDAWEngine?.pause()
    }
  } as MIDIPlaybackEngine
}

function setDAWEngine(engine: MIDIPlaybackEngine | null) {
  globalDAWEngine = engine
}

const TICK_WIDTH = 0.05 // ピクセル/tick（初期値）
const MEASURE_RULER_HEIGHT = 24 // 小節ルーラーの高さ
const INTRO_MEASURES = 3 // 冒頭の休符小節数

// ========================================
// 縦方向の座標系を統一（鍵盤・グリッド・ノート共通）
// ========================================

// 表示するノート範囲（88鍵: A0〜C8）
const UI_MIN_NOTE = 21  // A0
const UI_MAX_NOTE = 108 // C8
const NOTE_RANGE = UI_MAX_NOTE - UI_MIN_NOTE + 1 // 88音

// 1ノート（半音）あたりの高さ
const NOTE_HEIGHT = 16 // ピクセル

// キャンバスの高さ
const CANVAS_HEIGHT = NOTE_RANGE * NOTE_HEIGHT

// グリッド背景色
const GRID_WHITE_KEY_COLOR = "#1a1a1a" // 白鍵行（通常）
const GRID_BLACK_KEY_COLOR = "#121212" // 黒鍵行（少し暗い）
const GRID_C_ROW_COLOR = "#1c1c1c"     // C音の行（わずかに明るい）

// 鍵盤背景色
const KEYBOARD_WHITE_BG = "linear-gradient(90deg, #f6f6f6 0%, #fefefe 35%, #f9f9f9 100%)"
const KEYBOARD_WHITE_BG_C = "linear-gradient(90deg, #fafafa 0%, #ffffff 35%, #fcfcfc 100%)"

// 黒鍵のサイズ比率
const BLACK_KEY_HEIGHT_PCT = 0.7  // ノート高さの70%
const BLACK_KEY_WIDTH_PCT = 0.55  // 鍵盤幅の55%

// ========================================
// 座標変換 helper 関数
// ========================================

// MIDIノート番号 → 行インデックス（上から何行目か）
// UI_MAX_NOTE が 0行目（一番上）、UI_MIN_NOTE が NOTE_RANGE-1 行目（一番下）
function noteToRowIndex(note: number): number {
  return UI_MAX_NOTE - note
}

// 行インデックス → MIDIノート番号（逆変換）
function rowIndexToNote(rowIndex: number): number {
  return UI_MAX_NOTE - rowIndex
}

export const PianoRoll = React.forwardRef<HTMLDivElement, PianoRollProps>(
  function PianoRoll(
    { className, onScroll },
    ref
  ) {
    const containerRef = React.useRef<HTMLDivElement>(null)
    
    // 外部refと内部refを結合
    React.useImperativeHandle(ref, () => containerRef.current as HTMLDivElement)
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const rulerCanvasRef = React.useRef<HTMLCanvasElement>(null)
  const rulerPlayheadRef = React.useRef<HTMLDivElement>(null)
  const mainPlayheadRef = React.useRef<HTMLDivElement>(null)

  const { 
    currentData, 
    selectedTrackIndex, 
    zoom, 
    noteColorMode,
    quantizeValue,
    quantizeTriplet,
    gridVisible,
    playback,
    setPlayback,
    addActiveNote,
    removeActiveNote,
    clearActiveNotes,
  } = useMIDIStore()

  const [dimensions, setDimensions] = React.useState({ width: 0, height: 0 })
  const [scrollPosition, setScrollPosition] = React.useState({ left: 0, top: 0 })
  const [autoScroll, setAutoScroll] = React.useState(true) // Logic Pro風の自動スクロール
  
  const engineRef = React.useRef<MIDIPlaybackEngine | null>(null)
  const currentTickRef = React.useRef<number>(0)
  const introTimerRef = React.useRef<number | null>(null)

  // MIDIデータの最大tickを計算（表示に余裕を持たせる）
  const maxTick = React.useMemo(() => {
    if (!currentData?.tracks) return 1000
    const allTicks = currentData.tracks.flatMap((t: any) => t.events.map((e: any) => e.tick))
    const actualMaxTick = Math.max(...allTicks, 1000)
    // 2小節分の余裕を追加（PPQNを480と仮定）
    const extraTicks = 480 * 4 * 2 // PPQN * 4拍 * 2小節
    return actualMaxTick + extraTicks
  }, [currentData])

  // 拍子記号とPPQNを取得
  const { timeSignature, ppqn } = React.useMemo(() => {
    if (!currentData?.tracks) return { timeSignature: { numerator: 4, denominator: 4 }, ppqn: 480 }

    // PPQNを取得
    const ppqn = currentData.division || 480

    // time_signatureイベントを探す
    for (const track of currentData.tracks) {
      for (const event of track.events) {
        if (event.type === "meta" && event.metaType === "time_signature") {
          return {
            timeSignature: {
              numerator: event.data.numerator,
              denominator: event.data.denominator,
            },
            ppqn,
          }
        }
      }
    }

    // デフォルト: 4/4拍子
    return { timeSignature: { numerator: 4, denominator: 4 }, ppqn }
  }, [currentData])

  // 1小節のtick数を計算
  const ticksPerMeasure = React.useMemo(() => {
    // 1拍のtick数 × 拍子の分子
    return ppqn * timeSignature.numerator * (4 / timeSignature.denominator)
  }, [ppqn, timeSignature])

  // 冒頭の休符分のtickオフセットを計算
  const introOffsetTicks = React.useMemo(() => {
    return -ticksPerMeasure * INTRO_MEASURES
  }, [ticksPerMeasure])

  // タイムライン幅を計算（イントロ分も含める）
  const timelineWidth = React.useMemo(() => {
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    return (maxTick * TICK_WIDTH * zoom) + introWidth
  }, [maxTick, introOffsetTicks, zoom])
  
  // currentTickRefを更新
  React.useEffect(() => {
    currentTickRef.current = playback.currentTick
  }, [playback.currentTick])

  // 再生エンジンのセットアップ
  React.useEffect(() => {
    if (!currentData || selectedTrackIndex === null) {
      if (engineRef.current) {
        engineRef.current.stop()
        engineRef.current = null
        setDAWEngine(null)
      }
      return
    }

    // 選択されたトラックのノートイベントのみを抽出
    const notes: NoteEvent[] = []
    const track = currentData.tracks?.[selectedTrackIndex]
    
    if (track) {
      const activeNotes = new Map<string, any>()
      
      track.events.forEach((event: any) => {
        if (event.type === "note_on" && event.velocity > 0) {
          const key = `${event.channel}-${event.note}`
          activeNotes.set(key, { ...event, trackIndex: selectedTrackIndex })
        } else if (event.type === "note_off" || (event.type === "note_on" && event.velocity === 0)) {
          const key = `${event.channel}-${event.note}`
          const noteOn = activeNotes.get(key)
          
          if (noteOn) {
            notes.push({
              note: noteOn.note,
              velocity: noteOn.velocity,
              startTick: noteOn.tick,
              endTick: event.tick,
              channel: noteOn.channel,
              trackIndex: selectedTrackIndex,
            })
            activeNotes.delete(key)
          }
        }
      })
    }

    // エンジンを初期化
    const engine = new MIDIPlaybackEngine()
    engine.loadMIDIData(currentData, notes)
    
    // コールバックを設定
    engine.setCallbacks(
      (tick) => {
        // イントロ期間中は負のtickをそのまま使用
        setPlayback({
          currentTick: tick,
          duration: maxTick,
        })
      },
      (note, velocity) => {
        // 負のtick（冒頭の休符期間）では音を鳴らさない
        const currentTick = currentTickRef.current
        if (currentTick < 0) return
        addActiveNote(note)
      },
      (note) => {
        removeActiveNote(note)
      }
    )
    
    // 初期位置をイントロオフセットに設定
    setPlayback({ currentTick: introOffsetTicks })
    
    // グローバル変数を設定（イントロ処理用）
    globalDAWIntroOffsetTick = introOffsetTicks
    globalDAWCurrentTickRef = currentTickRef
    globalDAWSetPlayback = setPlayback
    globalDAWTicksPerMeasure = ticksPerMeasure
    globalDAWTimeSignature = timeSignature
    
    engineRef.current = engine
    setDAWEngine(engine)

    return () => {
      // イントロタイマーをクリア
      if (introTimerRef.current) {
        cancelAnimationFrame(introTimerRef.current)
        introTimerRef.current = null
      }
      if (globalDAWIntroTimerRef.current) {
        cancelAnimationFrame(globalDAWIntroTimerRef.current)
        globalDAWIntroTimerRef.current = null
      }
      engine.stop()
      engineRef.current = null
      setDAWEngine(null)
      clearActiveNotes()
    }
  }, [currentData, selectedTrackIndex, maxTick, introOffsetTicks, setPlayback, addActiveNote, removeActiveNote, clearActiveNotes])
  
  // 自動スクロール機能（Logic Pro風）
  React.useEffect(() => {
    if (!containerRef.current || !playback.isPlaying || !autoScroll) return
    
    // イントロオフセットを考慮してX座標を計算
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
    const currentTickX = introWidth + playback.currentTick * TICK_WIDTH * zoom
    const viewportWidth = dimensions.width - 64 // 64px = ピアノキー幅
    const scrollLeft = containerRef.current.scrollLeft
    
    // プレイヘッドが画面中央付近に来るようにスクロール
    const targetScrollLeft = currentTickX - viewportWidth / 2
    
    // スムーズなスクロール
    if (Math.abs(targetScrollLeft - scrollLeft) > viewportWidth / 4) {
      containerRef.current.scrollTo({
        left: Math.max(0, targetScrollLeft),
        behavior: 'smooth',
      })
    }
  }, [playback.currentTick, playback.isPlaying, autoScroll, zoom, dimensions.width, introOffsetTicks])

  // コンテナサイズの監視
  React.useEffect(() => {
    if (!containerRef.current) return

    const resizeObserver = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setDimensions({ width, height })
    })

    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  // スクロールイベント
  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget
      setScrollPosition({ left: target.scrollLeft, top: target.scrollTop })
      onScroll?.(target.scrollLeft, target.scrollTop)
    },
    [onScroll]
  )

  // 小節ルーラーの描画（requestAnimationFrameで最適化）
  React.useEffect(() => {
    if (!rulerCanvasRef.current || !currentData) return

    let rafId: number | null = null

    const drawRuler = () => {
      const canvas = rulerCanvasRef.current
      const ctx = canvas?.getContext("2d")
      if (!canvas || !ctx) return

      const viewportWidth = dimensions.width - 64 // 64px = ピアノキー幅

      // DPR対応
      const dpr = window.devicePixelRatio || 1
      canvas.width = viewportWidth * dpr
      canvas.height = MEASURE_RULER_HEIGHT * dpr
      ctx.scale(dpr, dpr)

      // 背景（Logic Proスタイル）
      const gradient = ctx.createLinearGradient(0, 0, 0, MEASURE_RULER_HEIGHT)
      gradient.addColorStop(0, "#323232")
      gradient.addColorStop(1, "#2a2a2a")
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, viewportWidth, MEASURE_RULER_HEIGHT)

      // 小節番号を描画（可視範囲のみ）
      const measureWidth = ticksPerMeasure * TICK_WIDTH * zoom
      const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom
      const scrollOffset = scrollPosition.left
      
      // 可視範囲の小節を計算（イントロ分を考慮）
      const firstVisibleMeasure = Math.floor((scrollOffset - introWidth) / measureWidth)
      const lastVisibleMeasure = Math.ceil((scrollOffset + viewportWidth - introWidth) / measureWidth) + 1

      // Logic Proスタイルのフォント
      ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      ctx.fillStyle = "#b0b0b0"
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"

      for (let i = firstVisibleMeasure; i <= lastVisibleMeasure; i++) {
        // イントロ分を考慮してX座標を計算
        const x = introWidth + i * measureWidth - scrollOffset

        // 小節の境界線（Logic Proスタイル）
        ctx.strokeStyle = "#505050"
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, MEASURE_RULER_HEIGHT)
        ctx.stroke()

        // 小節番号（Logic Proスタイル）- イントロ期間は-3, -2, -1として表示
        if (i < 0) {
          // イントロ期間：-3, -2, -1として表示
          ctx.fillText(`${i}`, x + 6, MEASURE_RULER_HEIGHT / 2)
        } else {
          // 通常の小節：1, 2, 3...として表示
          ctx.fillText(`${i + 1}`, x + 6, MEASURE_RULER_HEIGHT / 2)
        }
      }
      
      // 下部の境界線
      ctx.strokeStyle = "#404040"
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, MEASURE_RULER_HEIGHT - 0.5)
      ctx.lineTo(viewportWidth, MEASURE_RULER_HEIGHT - 0.5)
      ctx.stroke()
    }

    rafId = requestAnimationFrame(drawRuler)

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
      }
    }
  }, [currentData, zoom, dimensions, timelineWidth, ticksPerMeasure, maxTick, scrollPosition.left, introOffsetTicks])

  // ルーラーのプレイヘッド（CSS transform最適化版・高速化）
  React.useEffect(() => {
    if (!rulerPlayheadRef.current) return

    const playheadElement = rulerPlayheadRef.current
    const timeDisplayElement = playheadElement.querySelector('.time-display') as HTMLElement | null
    let rafId: number | null = null
    let lastTick = -1
    let lastTimeText = ''
    let lastFrameTime = 0
    const frameInterval = 1000 / 60 // 60fpsに戻す（transformはGPUで処理されるため）

    // 可視範囲の計算値をキャッシュ
    const viewportWidth = dimensions.width - 64
    const zoomFactor = TICK_WIDTH * zoom
    const scrollOffset = scrollPosition.left
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom

    const update = (currentTime: number) => {
      // フレームレート制限
      if (currentTime - lastFrameTime < frameInterval) {
        if (playback.isPlaying) {
          rafId = requestAnimationFrame(update)
        }
        return
      }
      lastFrameTime = currentTime

      const currentTick = currentTickRef.current
      
      // tick変化がない場合はスキップ（ただし再生中は継続）
      if (currentTick === lastTick && !playback.isPlaying) {
        rafId = requestAnimationFrame(update)
        return
      }
      lastTick = currentTick

      // イントロオフセットを考慮してX座標を計算
      const playheadX = introWidth + currentTick * zoomFactor - scrollOffset

      // CSS transformで移動（再描画なし・GPU加速）
      playheadElement.style.transform = `translate3d(${playheadX}px, 0, 0)`
      
      // 可視範囲外の場合は非表示
      const isVisible = playheadX >= -20 && playheadX <= viewportWidth + 20
      playheadElement.style.opacity = isVisible ? '1' : '0'

      // 時間表示は可視の場合のみ更新（テキスト更新はコストが高い）
      if (isVisible && timeDisplayElement) {
        // 負のtickの場合はイントロ期間として「-」を表示
        if (currentTick < 0) {
          const timeText = "-"
          
          if (timeText !== lastTimeText) {
            timeDisplayElement.textContent = timeText
            lastTimeText = timeText
          }
        } else {
          const currentMeasure = Math.floor(currentTick / ticksPerMeasure) + 1
          const tickInMeasure = currentTick % ticksPerMeasure
          const currentBeat = Math.floor(tickInMeasure / (ticksPerMeasure / timeSignature.numerator)) + 1
          const timeText = `${currentMeasure}.${currentBeat}`
          
          // テキストが変わった場合のみ更新
          if (timeText !== lastTimeText) {
            timeDisplayElement.textContent = timeText
            lastTimeText = timeText
          }
        }
      }

      if (playback.isPlaying) {
        rafId = requestAnimationFrame(update)
      }
    }

    rafId = requestAnimationFrame(update)

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
      }
    }
  }, [
    dimensions.width,
    zoom,
    ticksPerMeasure,
    scrollPosition.left,
    timeSignature.numerator,
    playback.isPlaying,
    playback.isPaused,
    introOffsetTicks,
  ])

  // 静的なピアノロールの描画（ノートとグリッド）- activeNotes除外
  React.useEffect(() => {
    if (!canvasRef.current || !currentData) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext("2d", { alpha: false })
    if (!ctx) return

    const canvasHeight = CANVAS_HEIGHT
    const canvasWidth = Math.max(timelineWidth, dimensions.width - 64)

    // DPR対応
    const dpr = window.devicePixelRatio || 1
    canvas.width = canvasWidth * dpr
    canvas.height = canvasHeight * dpr
    
    // transformを必ずリセットしてからscaleする
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(dpr, dpr)

    // グリッド描画（背景色も含む）- イントロ分を考慮
    drawGrid(ctx, canvasWidth, canvasHeight, zoom, ticksPerMeasure, ppqn, quantizeValue, quantizeTriplet, gridVisible, introOffsetTicks)

    // ノート描画 - イントロ分を考慮
    if (selectedTrackIndex !== null && currentData.tracks?.[selectedTrackIndex]) {
      const track = currentData.tracks[selectedTrackIndex]
      drawNotes(ctx, track.events, zoom, noteColorMode, selectedTrackIndex, introOffsetTicks)
    }
  }, [
    currentData,
    selectedTrackIndex,
    zoom,
    dimensions.width,
    dimensions.height,
    timelineWidth,
    ticksPerMeasure,
    ppqn,
    noteColorMode,
    quantizeValue,
    quantizeTriplet,
    gridVisible,
    introOffsetTicks,
  ])
  
  // メインプレイヘッド（CSS transform最適化版・高速化）
  React.useEffect(() => {
    if (!mainPlayheadRef.current) return

    const playheadElement = mainPlayheadRef.current
    let rafId: number | null = null
    let lastTick = -1
    let lastFrameTime = 0
    const frameInterval = 1000 / 60 // 60fpsに戻す（transformはGPUで処理される）

    // zoom値をキャッシュ
    const zoomFactor = TICK_WIDTH * zoom
    const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom

    const update = (currentTime: number) => {
      // フレームレート制限
      if (currentTime - lastFrameTime < frameInterval) {
        if (playback.isPlaying) {
          rafId = requestAnimationFrame(update)
        }
        return
      }
      lastFrameTime = currentTime

      const currentTick = currentTickRef.current
      
      // tick変化がない場合はスキップ（ただし再生中は継続）
      if (currentTick === lastTick && !playback.isPlaying) {
        rafId = requestAnimationFrame(update)
        return
      }
      lastTick = currentTick

      // イントロオフセットを考慮してX座標を計算
      const playheadX = introWidth + currentTick * zoomFactor

      // CSS transformで移動（再描画なし・GPU加速を利用）
      playheadElement.style.transform = `translate3d(${playheadX}px, 0, 0)`
      playheadElement.style.opacity = '1'

      if (playback.isPlaying) {
        rafId = requestAnimationFrame(update)
      }
    }

    rafId = requestAnimationFrame(update)

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
      }
    }
  }, [
    zoom,
    playback.isPlaying,
    playback.isPaused,
    introOffsetTicks,
  ])


  return (
    <div
      className={cn("relative overflow-auto", className)}
      ref={containerRef}
      onScroll={handleScroll}
      style={{ backgroundColor: "#1a1a1a" }}
    >
      {/* 小節ルーラー（上部） */}
      <div className="sticky top-0 left-0 z-30 flex" style={{ height: MEASURE_RULER_HEIGHT }}>
        {/* 左上コーナー（ピアノキー幅分のスペース） */}
        <div
          className="w-16 border-r flex-shrink-0"
          style={{ 
            background: "linear-gradient(180deg, #323232 0%, #2a2a2a 100%)",
            borderColor: "#404040" 
          }}
        />

        {/* 小節ルーラーキャンバス */}
        <div className="flex-1 relative">
          <canvas
            ref={rulerCanvasRef}
            className="block"
            style={{
              width: dimensions.width - 64,
              height: MEASURE_RULER_HEIGHT,
            }}
          />
          
          {/* ルーラープレイヘッド（CSS Transform版） */}
          <div
            ref={rulerPlayheadRef}
            className="absolute pointer-events-none"
            style={{
              top: 0,
              left: 0,
              width: 0,
              height: MEASURE_RULER_HEIGHT,
              willChange: 'transform',
              transition: 'opacity 0.15s ease',
              opacity: 1,
            }}
          >
            {/* 三角形 */}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: -7,
                width: 0,
                height: 0,
                borderLeft: '6px solid transparent',
                borderRight: '6px solid transparent',
                borderBottom: '8px solid #ff3b30',
              }}
            />
            {/* 時間表示 */}
            <div
              className="time-display absolute"
              style={{
                bottom: 11,
                left: -1,
                transform: 'translateX(-50%)',
                fontSize: '10px',
                fontWeight: 600,
                color: '#ff3b30',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                whiteSpace: 'nowrap',
                textShadow: '0 1px 2px rgba(0,0,0,0.8)',
              }}
            >
              1.1
            </div>
          </div>
        </div>
      </div>

      {/* ピアノキー（左側） - helper関数ベースの統一配置 */}
      <div
        className="sticky left-0 z-20 w-16"
        style={{
          height: CANVAS_HEIGHT,
          backgroundColor: "#2a2a2a",
          borderRight: "1px solid #404040",
        }}
      >
        <div
          className="relative w-full"
          style={{
            height: CANVAS_HEIGHT,
            overflow: "hidden",
          }}
        >
          {/* 全ノート行を上から順に描画 */}
          {Array.from({ length: NOTE_RANGE }).map((_, rowIndex) => {
            const note = rowIndexToNote(rowIndex)
            const noteInOctave = note % 12
            const isBlackKey = [1, 3, 6, 8, 10].includes(noteInOctave)
            const isC = noteInOctave === 0
            const top = rowIndex * NOTE_HEIGHT
            
            const whiteBg = isC ? KEYBOARD_WHITE_BG_C : KEYBOARD_WHITE_BG
            const blackKeyHeight = NOTE_HEIGHT * BLACK_KEY_HEIGHT_PCT

            return (
              <div
                key={note}
                className="absolute inset-x-0"
                style={{
                  top,
                  height: NOTE_HEIGHT,
                  overflow: "hidden",
                }}
              >
                {/* 白鍵背景 */}
                <div
                  className="absolute inset-0"
                  style={{
                    background: whiteBg,
                    boxShadow: "inset 0 0 2px rgba(0,0,0,0.08)",
                  }}
                />

                {/* 黒鍵 */}
                {isBlackKey && (
                  <div
                    className="absolute left-0 pointer-events-none"
                    style={{
                      top: (NOTE_HEIGHT - blackKeyHeight) / 2,
                      height: blackKeyHeight,
                      width: `${BLACK_KEY_WIDTH_PCT * 100}%`,
                      background: "linear-gradient(90deg, #111 0%, #222 60%, #333 100%)",
                      boxShadow: "inset -2px 0 4px rgba(0,0,0,0.6), 0 1px 1px rgba(0,0,0,0.7)",
                      borderRight: "1px solid rgba(0,0,0,0.9)",
                      borderRadius: "0 0 3px 0",
                      zIndex: 2,
                    }}
                  />
                )}

                {/* Cラベル */}
                {isC && (
                  <span
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-semibold"
                    style={{
                      color: "#999",
                      textShadow: "0 0.5px 1px rgba(255,255,255,0.9)",
                      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      zIndex: 3,
                    }}
                  >
                    {midiNoteToName(note)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* キャンバス（静的ノート） */}
      <div className="absolute left-16" style={{ top: MEASURE_RULER_HEIGHT }}>
        {/* 静的なノートレイヤー */}
        <canvas
          ref={canvasRef}
          className="block absolute left-0 top-0"
          style={{
            width: Math.max(timelineWidth, dimensions.width - 64),
            height: CANVAS_HEIGHT,
          }}
        />
        
        {/* メインプレイヘッド（CSS Transform版） */}
        <div
          ref={mainPlayheadRef}
          className="absolute top-0 pointer-events-none"
          style={{
            left: -2,
            width: 2,
            height: CANVAS_HEIGHT,
            backgroundColor: '#ff3b30',
            boxShadow: '0 0 4px rgba(255, 59, 48, 0.8)',
            willChange: 'transform',
            transition: 'opacity 0.15s ease',
            opacity: 1,
          }}
        />
      </div>

      {!currentData && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ color: "#888888" }}
        >
          MIDIファイルを読み込んでください
        </div>
      )}
    </div>
  )
  }
)

// クオンタイズ値をtick数に変換するヘルパー関数
function getQuantizeTicksFromValue(
  value: string,
  ppqn: number,
  isTriplet: boolean
): number {
  const denominator = parseInt(value.split("/")[1])
  // 1/4 = 1拍 = ppqn ticks
  // 1/8 = 1/2拍 = ppqn/2 ticks
  // 1/16 = 1/4拍 = ppqn/4 ticks
  const baseTicks = (ppqn * 4) / denominator
  
  // トリプレットの場合は2/3倍
  return isTriplet ? (baseTicks * 2) / 3 : baseTicks
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  zoom: number,
  ticksPerMeasure: number,
  ppqn: number,
  quantizeValue: string,
  quantizeTriplet: boolean,
  gridVisible: boolean,
  introOffsetTicks: number
) {
  // まず全体をクリア
  ctx.clearRect(0, 0, width, height)

  // イントロオフセットをピクセルに変換
  const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom

  // ===== 行背景（白鍵/黒鍵/C）- helper関数で統一 =====
  for (let rowIndex = 0; rowIndex < NOTE_RANGE; rowIndex++) {
    const y = rowIndex * NOTE_HEIGHT
    const note = rowIndexToNote(rowIndex)
    const noteInOctave = note % 12
    const isBlackKey = [1, 3, 6, 8, 10].includes(noteInOctave)
    const isC = noteInOctave === 0

    let fill = isBlackKey ? GRID_BLACK_KEY_COLOR : GRID_WHITE_KEY_COLOR
    if (isC) {
      fill = GRID_C_ROW_COLOR
    }

    ctx.fillStyle = fill
    ctx.fillRect(0, y, width, NOTE_HEIGHT)
  }

  // ===== 水平ライン（行の仕切り） =====
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)"
  ctx.lineWidth = 0.5
  for (let rowIndex = 0; rowIndex <= NOTE_RANGE; rowIndex++) {
    const y = rowIndex * NOTE_HEIGHT + 0.5 // アンチエイリアス対策で 0.5 オフセット
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  // グリッド非表示の場合は小節線だけ
  if (!gridVisible) {
    const measureWidth = ticksPerMeasure * TICK_WIDTH * zoom
    // イントロ期間の小節線も含める
    for (let measureIndex = -INTRO_MEASURES; measureIndex * measureWidth < width; measureIndex++) {
      const x = introWidth + measureIndex * measureWidth
      if (x >= 0 && x <= width) {
        ctx.strokeStyle = "#555555"
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
    return
  }

  // ===== 縦グリッド（小節線・拍線・クオンタイズ線） =====
  const quantizeTicks = getQuantizeTicksFromValue(quantizeValue, ppqn, quantizeTriplet)
  const gridWidth = quantizeTicks * TICK_WIDTH * zoom
  const measureWidth = ticksPerMeasure * TICK_WIDTH * zoom
  const beatWidth = ppqn * TICK_WIDTH * zoom

  // 小節線（太線）- イントロ期間も含める
  for (let measureIndex = -INTRO_MEASURES; measureIndex * measureWidth < width; measureIndex++) {
    const x = introWidth + measureIndex * measureWidth
    if (x >= 0 && x <= width) {
      ctx.strokeStyle = "#555555"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
  }

  // 拍線（中線）- イントロ期間も含める
  const startTick = introOffsetTicks
  const endTick = (width - introWidth) / (TICK_WIDTH * zoom)
  for (let tick = Math.floor(startTick / ppqn) * ppqn; tick <= endTick; tick += ppqn) {
    const x = introWidth + tick * TICK_WIDTH * zoom
    if (x >= 0 && x <= width) {
      const isMeasureLine = Math.abs((tick - introOffsetTicks) % ticksPerMeasure) < 1
      if (!isMeasureLine) {
        ctx.strokeStyle = "#3a3a3a"
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
  }

  // クオンタイズ線（細線）- イントロ期間も含める
  for (let tick = Math.floor(startTick / quantizeTicks) * quantizeTicks; tick <= endTick; tick += quantizeTicks) {
    const x = introWidth + tick * TICK_WIDTH * zoom
    if (x >= 0 && x <= width) {
      const isMeasureLine = Math.abs((tick - introOffsetTicks) % ticksPerMeasure) < 1
      const isBeatLine = Math.abs((tick - introOffsetTicks) % ppqn) < 1
      if (!isMeasureLine && !isBeatLine) {
        ctx.strokeStyle = quantizeTriplet ? "#2d3540" : "#2d2d2d"
        ctx.lineWidth = 0.5
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
        ctx.stroke()
      }
    }
  }
}

// ノート色を計算する関数
function getNoteColor(
  velocity: number,
  note: number,
  trackIndex: number,
  mode: "velocity" | "track" | "pitch"
): { base: string; light: string } {
  if (mode === "velocity") {
    // Logic Proスタイル：8段階のベロシティカラーグラデーション
    // 濃い青/紫 → 青 → シアン → 緑 → 黄緑 → 黄色 → オレンジ → 赤
    const normalized = velocity / 127
    let hue: number
    let saturation: number
    let lightness: number

    if (normalized < 0.125) {
      // 濃い青/紫 (270°)
      hue = 270
      saturation = 75
      lightness = 40 + normalized * 80 // 40-50%
    } else if (normalized < 0.25) {
      // 青から明るい青へ (270°-240°)
      const t = (normalized - 0.125) / 0.125
      hue = 270 - t * 30 // 270-240
      saturation = 75 + t * 10
      lightness = 50
    } else if (normalized < 0.375) {
      // シアン (240°-180°)
      const t = (normalized - 0.25) / 0.125
      hue = 240 - t * 60 // 240-180
      saturation = 85
      lightness = 50 + t * 5
    } else if (normalized < 0.5) {
      // シアンから緑へ (180°-140°)
      const t = (normalized - 0.375) / 0.125
      hue = 180 - t * 40 // 180-140
      saturation = 85 - t * 10
      lightness = 55
    } else if (normalized < 0.625) {
      // 緑から黄緑へ (140°-90°)
      const t = (normalized - 0.5) / 0.125
      hue = 140 - t * 50 // 140-90
      saturation = 75 + t * 10
      lightness = 55 - t * 5
    } else if (normalized < 0.75) {
      // 黄緑から黄色へ (90°-60°)
      const t = (normalized - 0.625) / 0.125
      hue = 90 - t * 30 // 90-60
      saturation = 85 + t * 10
      lightness = 50 + t * 5
    } else if (normalized < 0.875) {
      // 黄色からオレンジへ (60°-30°)
      const t = (normalized - 0.75) / 0.125
      hue = 60 - t * 30 // 60-30
      saturation = 95
      lightness = 55 - t * 5
    } else {
      // オレンジから赤へ (30°-0°)
      const t = (normalized - 0.875) / 0.125
      hue = 30 - t * 30 // 30-0
      saturation = 95 + t * 5
      lightness = 50 - t * 5
    }

    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 10}%)`,
    }
  } else if (mode === "track") {
    // トラックベース：トラック番号で色分け
    const hue = (trackIndex * 137.5) % 360 // ゴールデンアングルで色相を分散
    const saturation = 75
    const lightness = 50

    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 15}%)`,
    }
  } else {
    // ピッチベース：音高で色分け
    const noteInOctave = note % 12
    const hue = (noteInOctave / 12) * 360 // 0-360度
    const saturation = 80
    const lightness = 50

    return {
      base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      light: `hsl(${hue}, ${saturation}%, ${lightness + 15}%)`,
    }
  }
}

function drawNotes(
  ctx: CanvasRenderingContext2D,
  events: any[],
  zoom: number,
  colorMode: "velocity" | "track" | "pitch",
  trackIndex: number,
  introOffsetTicks: number
) {
  // Note OnとNote Offをペアにする
  const activeNotes = new Map<string, any>()
  
  // イントロオフセットをピクセルに変換
  const introWidth = Math.abs(introOffsetTicks) * TICK_WIDTH * zoom

  for (const event of events) {
    if (event.type === "note_on" && event.velocity > 0) {
      const key = `${event.channel}-${event.note}`
      activeNotes.set(key, event)
    } else if (event.type === "note_off" || (event.type === "note_on" && event.velocity === 0)) {
      const key = `${event.channel}-${event.note}`
      const noteOn = activeNotes.get(key)

      if (noteOn) {
        // ノートを描画（Logic Proスタイル）- イントロオフセットを加算
        const x = introWidth + noteOn.tick * TICK_WIDTH * zoom
        const width = Math.max((event.tick - noteOn.tick) * TICK_WIDTH * zoom, 2)
        
        // helper関数で座標計算を統一
        const rowIndex = noteToRowIndex(noteOn.note)
        const y = rowIndex * NOTE_HEIGHT
        const height = NOTE_HEIGHT  // 行の高さと完全に一致させる

        // 色を取得
        const colors = getNoteColor(noteOn.velocity, noteOn.note, trackIndex, colorMode)

        // メインカラーのグラデーション（Logic Proスタイル）
        const gradient = ctx.createLinearGradient(x, y, x, y + height)
        gradient.addColorStop(0, colors.light)
        gradient.addColorStop(0.4, colors.base)
        gradient.addColorStop(1, colors.base)

        ctx.fillStyle = gradient
        ctx.fillRect(x, y, width, height)

        // 上部ハイライト（Logic Pro特有の光沢効果）
        const highlightGradient = ctx.createLinearGradient(x, y, x, y + height * 0.35)
        highlightGradient.addColorStop(0, "rgba(255, 255, 255, 0.35)")
        highlightGradient.addColorStop(0.5, "rgba(255, 255, 255, 0.15)")
        highlightGradient.addColorStop(1, "rgba(255, 255, 255, 0)")
        ctx.fillStyle = highlightGradient
        ctx.fillRect(x, y, width, height * 0.35)

        // 下部の影（立体感を出す）
        const shadowGradient = ctx.createLinearGradient(x, y + height * 0.7, x, y + height)
        shadowGradient.addColorStop(0, "rgba(0, 0, 0, 0)")
        shadowGradient.addColorStop(1, "rgba(0, 0, 0, 0.2)")
        ctx.fillStyle = shadowGradient
        ctx.fillRect(x, y + height * 0.7, width, height * 0.3)

        // 境界線（Logic Proスタイル：より繊細）
        ctx.strokeStyle = "rgba(0, 0, 0, 0.4)"
        ctx.lineWidth = 0.5
        ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)

        // 内側の明るいフレーム（立体感）
        ctx.strokeStyle = "rgba(255, 255, 255, 0.15)"
        ctx.lineWidth = 0.5
        ctx.strokeRect(x + 1, y + 1, width - 2, 1)

        activeNotes.delete(key)
      }
    }
  }
}
