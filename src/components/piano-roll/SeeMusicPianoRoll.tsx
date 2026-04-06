"use client"

import * as React from "react"
import { Gauge } from "lucide-react"
import { cn } from "@/lib/utils"
import { useMIDIStore } from "@/lib/store"
import { MIDIPlaybackEngine, NoteEvent } from "@/lib/midi-playback"

interface SeeMusicPianoRollProps {
  className?: string
}

// 定数 - seeMusicスタイル（教育向け・パフォーマンス最適化版）
const PIANO_KEYS_COUNT = 88 // 88鍵
const PIANO_HEIGHT = 100 // ピアノの高さ
const WHITE_KEY_HEIGHT = 100
const BLACK_KEY_HEIGHT = 65
const BASE_VIEWPORT_SCROLL_SPEED = 0.15 // 基本の落下速度（教育向けに遅く）
const PARTICLE_COUNT = 6 // パーティクル数（パフォーマンス重視）
const GLOW_RADIUS = 40 // グロー効果の半径（軽量化）
const GLOW_DISTANCE = 10 // グローが始まる距離（短縮）
const NOTE_OFFSET_FROM_PIANO = 8 // ノートバーがピアノから離れる距離（視覚的な位置調整）
const TRAIL_LENGTH = 0.25 // ノートの軌跡の長さ
const PIANO_MARGIN = 10 // 左右のマージン（端近くまで拡大）
const NOTE_BORDER_WIDTH = 1 // ノートの境界線の太さ
const GUIDE_LINE_INTERVAL = 150 // ガイドラインの間隔（ピクセル）
const FPS_TARGET = 60 // 目標FPS
const FRAME_TIME = 1000 / FPS_TARGET // フレーム時間
const INTRO_MEASURES = 3 // 冒頭の休符小節数
const NOTE_LABEL_MIN_HEIGHT = 10 // これ未満のノートは従来通り非表示
const NOTE_LABEL_COMFORT_HEIGHT = 28 // この高さで最大サイズのラベル
const NOTE_LABEL_MIN_WIDTH = 7 // 細すぎるノートではラベルを出さない

// 88鍵のキー情報（A0からC8まで）
const PIANO_KEYS = Array.from({ length: PIANO_KEYS_COUNT }, (_, i) => {
  const midiNote = 21 + i // A0 = 21
  const noteInOctave = midiNote % 12
  const isBlack = [1, 3, 6, 8, 10].includes(noteInOctave)
  return { midiNote, isBlack }
})

// 白鍵のみを抽出（52本）
const WHITE_KEYS = PIANO_KEYS.filter(k => !k.isBlack)
const WHITE_KEY_COUNT = WHITE_KEYS.length

// MIDIノート番号 -> 白鍵インデックスのマップ
const whiteIndexByMidi = new Map<number, number>()
WHITE_KEYS.forEach((k, idx) => {
  whiteIndexByMidi.set(k.midiNote, idx)
})

interface Particle {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
  size: number
}

// グローバルエンジンインスタンス（ControlPanelと共有）
let globalEngine: MIDIPlaybackEngine | null = null
let globalIntroOffsetTick: number = 0
let globalIntroTimerRef: { current: number | null } = { current: null }
let globalCurrentTickRef: { current: number } = { current: 0 }
let globalSetPlayback: ((state: any) => void) | null = null
let globalPlaybackSpeed: number = 1.0
let globalPPQN: number = 480

interface NoteLabelMetrics {
  fontSize: number
  padding: number
  borderRadius: number
  verticalAdjust: number
}

const computeNoteLabelMetrics = (
  height: number,
  width: number,
  isBlackNote: boolean
): NoteLabelMetrics | null => {
  if (height < NOTE_LABEL_MIN_HEIGHT || width < NOTE_LABEL_MIN_WIDTH) {
    return null
  }

  const clampedHeight = Math.min(height, NOTE_LABEL_COMFORT_HEIGHT)
  const idealFont = isBlackNote ? 11 : 13
  const minFont = isBlackNote ? 8.5 : 9.5
  const maxFontForHeight = Math.max(clampedHeight - 2, minFont)
  const fontSize = Math.min(idealFont, Math.max(minFont, maxFontForHeight))

  const spareSpace = Math.max(clampedHeight - fontSize, 0)
  const padding = Math.max(1, Math.min(3.5, spareSpace / 2))
  const borderRadius = Math.max(3, Math.min(6, width * 0.25))
  const totalNeeded = fontSize + padding * 2
  const verticalAdjust = totalNeeded > height ? (totalNeeded - height) / 2 : 0

  return { fontSize, padding, borderRadius, verticalAdjust }
}

// イントロ期間を処理してからMIDI再生を開始する関数
const playWithIntro = async (startTick: number, baseTempo?: number) => {
  if (!globalEngine || !globalSetPlayback) return
  
  // イントロ期間をクリア
  if (globalIntroTimerRef.current) {
    cancelAnimationFrame(globalIntroTimerRef.current)
    globalIntroTimerRef.current = null
  }
  
  if (startTick < 0) {
    // 負のtickから開始：イントロ期間を手動でアニメーション
    globalCurrentTickRef.current = startTick
    globalSetPlayback({ currentTick: startTick, isPlaying: true, isPaused: false })
    
    const startTime = performance.now()
    const introTicks = Math.abs(startTick)
    const ppqn = globalEngine?.getPPQN() ?? globalPPQN ?? 480
    const resolvedTempo =
      baseTempo ?? globalEngine?.getTempoAtTick(0) ?? globalEngine?.getBaseTempo() ?? 120
    const ticksPerSecond = (resolvedTempo / 60) * ppqn * globalPlaybackSpeed
    const introDuration = (introTicks / ticksPerSecond) * 1000 // ミリ秒
    
    const animateIntro = (currentTime: number) => {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / introDuration, 1.0)
      const currentTick = startTick + introTicks * progress
      
      globalCurrentTickRef.current = currentTick
      globalSetPlayback?.({ currentTick })
      
      if (progress < 1.0) {
        globalIntroTimerRef.current = requestAnimationFrame(animateIntro)
      } else {
        // イントロ終了、実際のMIDI再生を開始
        globalIntroTimerRef.current = null
        globalEngine?.play(0)
      }
    }
    
    globalIntroTimerRef.current = requestAnimationFrame(animateIntro)
  } else {
    // 0以上のtickから開始：通常の再生
    await globalEngine.play(startTick)
  }
}

export const getSeeMusicEngine = () => {
  if (!globalEngine) return null
  // カスタムplayメソッドでラップしたエンジンを返す
  return {
    ...globalEngine,
    play: async (startTick: number = 0) => {
      const baseTempo = globalEngine?.getBaseTempo() || 120
      await playWithIntro(startTick, baseTempo)
    },
    stop: () => {
      if (globalIntroTimerRef.current) {
        cancelAnimationFrame(globalIntroTimerRef.current)
        globalIntroTimerRef.current = null
      }
      globalEngine?.stop()
      if (globalSetPlayback) {
        globalSetPlayback({ currentTick: globalIntroOffsetTick, isPlaying: false, isPaused: false })
      }
    },
    pause: () => {
      if (globalIntroTimerRef.current) {
        cancelAnimationFrame(globalIntroTimerRef.current)
        globalIntroTimerRef.current = null
      }
      globalEngine?.pause()
    }
  } as MIDIPlaybackEngine
}

export const setSeeMusicEngine = (engine: MIDIPlaybackEngine | null) => {
  globalEngine = engine
}

export const SeeMusicPianoRoll = React.forwardRef<HTMLDivElement, SeeMusicPianoRollProps>(
  function SeeMusicPianoRoll({ className }, ref) {
    const containerRef = React.useRef<HTMLDivElement>(null)
    const canvasRef = React.useRef<HTMLCanvasElement>(null)
    const pianoCanvasRef = React.useRef<HTMLCanvasElement>(null)
    const particleCanvasRef = React.useRef<HTMLCanvasElement>(null)

    React.useImperativeHandle(ref, () => containerRef.current as HTMLDivElement)

    const currentData = useMIDIStore((state) => state.currentData)
    const selectedTrackIndex = useMIDIStore((state) => state.selectedTrackIndex)
    const zoom = useMIDIStore((state) => state.zoom)
    const noteColorMode = useMIDIStore((state) => state.noteColorMode)
    const playback = useMIDIStore((state) => state.playback)
    const setPlayback = useMIDIStore((state) => state.setPlayback)
    const addActiveNote = useMIDIStore((state) => state.addActiveNote)
    const removeActiveNote = useMIDIStore((state) => state.removeActiveNote)
    const clearActiveNotes = useMIDIStore((state) => state.clearActiveNotes)
    const playbackSpeed = useMIDIStore((state) => state.seeMusicPlaybackSpeed)
    const showNoteNames = useMIDIStore((state) => state.seeMusicShowNoteNames)

    const [dimensions, setDimensions] = React.useState({ width: 0, height: 0 })
    const particlesRef = React.useRef<Particle[]>([])
    const engineRef = React.useRef<MIDIPlaybackEngine | null>(null)
    const notesRef = React.useRef<NoteEvent[]>([])
    const particleAnimationFrameId = React.useRef<number | null>(null)
    const currentTickRef = React.useRef<number>(0)
    const createParticlesRef = React.useRef<((midiNote: number, velocity: number, trackIndex: number) => void) | null>(null)
    // アクティブノートの色情報を保存（note -> {velocity, trackIndex}）
    const activeNoteColorsRef = React.useRef<Map<number, { velocity: number; trackIndex: number }>>(new Map())
    // 初期オフセットtickを保存
    const initialOffsetTickRef = React.useRef<number>(0)
    // イントロ期間のタイマー
    const introTimerRef = React.useRef<number | null>(null)
    
    // 現在の落下速度（再生速度と連動）
    const scrollSpeed = React.useMemo(() => {
      return BASE_VIEWPORT_SCROLL_SPEED * playbackSpeed
    }, [playbackSpeed])

    // 現在のtick位置に応じたBPMを取得（MIDIデータから）
    const getBPMAtTick = React.useCallback((tick: number): number | null => {
      if (!currentData?.tracks?.[0]) return null
      
      const metaTrack = currentData.tracks[0]
      const events = metaTrack.events || []
      
      // テンポイベントを取得
      const tempoEvents = events.filter(
        (e: any) => (e.type === "set_tempo" || e.meta_type === "set_tempo" || 
                    (e.type === "meta" && e.metaType === "set_tempo")) &&
                    e.tick !== undefined
      )
      
      if (tempoEvents.length === 0) return 120 // デフォルトBPM
      
      // 現在のtick位置以前の最新のテンポイベントを見つける
      let latestTempoEvent = null
      let latestTick = -1
      
      for (const event of tempoEvents) {
        const eventTick = event.tick || 0
        if (eventTick <= tick && eventTick > latestTick) {
          latestTick = eventTick
          latestTempoEvent = event
        }
      }
      
      // テンポイベントが見つからない場合は最初のイベントを使用
      if (!latestTempoEvent && tempoEvents.length > 0) {
        latestTempoEvent = tempoEvents[0]
      }
      
      if (!latestTempoEvent) return 120
      
      // BPMを取得
      let bpm = 120
      if (latestTempoEvent.data?.bpm) {
        bpm = latestTempoEvent.data.bpm
      } else if (latestTempoEvent.data?.microseconds_per_quarter_note) {
        bpm = 60000000 / latestTempoEvent.data.microseconds_per_quarter_note
      } else if (latestTempoEvent.data?.microsecondsPerBeat) {
        bpm = 60000000 / latestTempoEvent.data.microsecondsPerBeat
      }
      
      return bpm
    }, [currentData])

    // 現在のBPMを計算（現在のtick位置のBPM × 再生速度）
    const currentBPM = React.useMemo(() => {
      const tempoFromEngine = engineRef.current?.getTempoAtTick(playback.currentTick)
      if (tempoFromEngine) {
        return tempoFromEngine * playbackSpeed
      }
      if (!currentData) return null
      const baseBPM = getBPMAtTick(playback.currentTick)
      if (baseBPM === null) return null
      return baseBPM * playbackSpeed
    }, [currentData, playback.currentTick, playbackSpeed, getBPMAtTick])

    // 画面幅に合わせてピアノのサイズを計算（白鍵ベース - 最大サイズ拡大）
    const pianoWidth = React.useMemo(() => {
      return Math.min(dimensions.width - PIANO_MARGIN * 2, WHITE_KEY_COUNT * 25)
    }, [dimensions.width])

    const whiteKeyWidth = React.useMemo(() => {
      return pianoWidth / WHITE_KEY_COUNT
    }, [pianoWidth])

    const blackKeyWidth = React.useMemo(() => {
      return whiteKeyWidth * 0.6
    }, [whiteKeyWidth])

    // playback.currentTickをrefに同期
    React.useEffect(() => {
      currentTickRef.current = playback.currentTick
    }, [playback.currentTick])

    // playbackSpeedの変更をエンジンに反映
    React.useEffect(() => {
      if (engineRef.current) {
        engineRef.current.setPlaybackSpeed(playbackSpeed)
      }
      globalPlaybackSpeed = playbackSpeed
    }, [playbackSpeed])

    // MIDIデータが変更されたらエンジンを初期化
    React.useEffect(() => {
      if (!currentData) return

      const initEngine = async () => {
        // 既存のエンジンをクリーンアップ
        if (engineRef.current) {
          engineRef.current.dispose()
          engineRef.current = null
        }

        // 新しいエンジンを作成
        const newEngine = new MIDIPlaybackEngine()
        engineRef.current = newEngine
        setSeeMusicEngine(newEngine)

        await newEngine.loadMIDI(currentData)
        notesRef.current = newEngine.getNotes()
        
        // 初期再生速度を設定（MIDIロード後に設定することで、正しいテンポに対して倍率が適用される）
        newEngine.setPlaybackSpeed(playbackSpeed)

        // タイムシグネチャとPPQNを取得
        const ppqn = currentData.division || 480
        globalPPQN = ppqn
        let timeSignature = { numerator: 4, denominator: 4 }
        for (const track of currentData.tracks || []) {
          for (const event of track.events || []) {
            if (event.type === "meta" && event.metaType === "time_signature") {
              timeSignature = { numerator: event.data.numerator, denominator: event.data.denominator }
              break
            }
          }
          if (timeSignature.numerator !== 4 || timeSignature.denominator !== 4) break
        }
        
        // 冒頭の休符分のtickオフセットを計算
        const ticksPerMeasure = ppqn * timeSignature.numerator * (4 / timeSignature.denominator)
        const introOffsetTicks = -ticksPerMeasure * INTRO_MEASURES
        initialOffsetTickRef.current = introOffsetTicks
        globalIntroOffsetTick = introOffsetTicks
        globalCurrentTickRef = currentTickRef
        globalSetPlayback = setPlayback
        globalPlaybackSpeed = playbackSpeed

        // 最大tickを計算してdurationに設定（オフセット分を加算）
        const maxTick = notesRef.current.length > 0 
          ? Math.max(...notesRef.current.map(n => n.endTick))
          : 0
        setPlayback({ duration: maxTick, currentTick: introOffsetTicks })

        // コールバックを設定
        newEngine.setOnTickUpdate((tick) => {
          // 負のtick期間もカウントアップ
          if (tick < 0) {
            // イントロ期間中はtickを手動で進める
            currentTickRef.current = tick
            setPlayback({ currentTick: tick })
          } else {
            setPlayback({ currentTick: tick })
          }
        })

        newEngine.setOnNoteOn((note, velocity, channel) => {
          // 負のtick（冒頭の休符期間）では音を鳴らさない
          const currentTick = currentTickRef.current
          if (currentTick < 0) return
          
          addActiveNote(note)
          // 現在のtickとノート番号から該当するノートイベントを見つけてトラックインデックスを取得
          const noteEvent = notesRef.current.find(
            (n) => n.note === note && n.startTick <= currentTick && n.endTick >= currentTick
          )
          const trackIndex = noteEvent?.trackIndex ?? 0
          // 色情報を保存
          activeNoteColorsRef.current.set(note, { velocity, trackIndex })
          createParticlesRef.current?.(note, velocity, trackIndex)
        })

        newEngine.setOnNoteOff((note, channel) => {
          removeActiveNote(note)
          // 色情報を削除
          activeNoteColorsRef.current.delete(note)
        })

      }

      initEngine()

      return () => {
        if (engineRef.current) {
          engineRef.current.dispose()
          engineRef.current = null
          setSeeMusicEngine(null)
        }
      }
    }, [currentData])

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

    // ノートのX座標を計算（白鍵ベース配置）
    const getNoteX = React.useCallback((midiNote: number): number => {
      if (whiteKeyWidth <= 0) {
        return 0
      }
      const noteInOctave = midiNote % 12
      const isBlack = [1, 3, 6, 8, 10].includes(noteInOctave)
      
      if (isBlack) {
        // 黒鍵の場合：左側の白鍵の右端を基準に配置
        const leftWhiteIndex = whiteIndexByMidi.get(midiNote - 1)
        if (leftWhiteIndex === undefined) return 0
        return (leftWhiteIndex + 1) * whiteKeyWidth // 左白鍵の右端
      } else {
        // 白鍵の場合：白鍵インデックスから計算
        const whiteIndex = whiteIndexByMidi.get(midiNote)
        if (whiteIndex === undefined) return 0
        return whiteIndex * whiteKeyWidth + whiteKeyWidth / 2
      }
    }, [whiteKeyWidth])

    // MIDI番号からノート名を取得
    const getNoteName = React.useCallback((midiNote: number): string => {
      const noteNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
      const octave = Math.floor(midiNote / 12) - 1
      const noteName = noteNames[midiNote % 12]
      return `${noteName}${octave}`
    }, [])

    // パーティクルアニメーション（Canvasダイレクト制御で高パフォーマンスに描画）
    React.useEffect(() => {
      if (!particleCanvasRef.current) return

      const canvas = particleCanvasRef.current
      const ctx = canvas.getContext("2d")
      if (!ctx) return

      let lastTime = performance.now()

      const renderParticles = (time: number) => {
        const delta = Math.min((time - lastTime) / 16.67, 3) // 60FPS基準（最大で約3フレーム分）
        lastTime = time

        const dpr = window.devicePixelRatio || 1
        const targetWidth = Math.max(1, Math.floor(dimensions.width * dpr))
        const targetHeight = Math.max(1, Math.floor(dimensions.height * dpr))
        if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
          canvas.width = targetWidth
          canvas.height = targetHeight
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, dimensions.width, dimensions.height)

        const centerX = dimensions.width / 2
        const pianoStartX = centerX - pianoWidth / 2

        const particles = particlesRef.current

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i]

          p.x += p.vx * delta
          p.y += p.vy * delta
          p.vy += 0.22 * delta
          p.life -= 0.024 * delta

          if (p.life <= 0 || p.y < -200 || p.y > dimensions.height + 200) {
            particles.splice(i, 1)
            continue
          }

          const alpha = Math.pow(p.life, 0.7) * 0.9
          const px = pianoStartX + p.x

          const glowGradient = ctx.createRadialGradient(
            px, p.y, 0,
            px, p.y, p.size * 2.5
          )
          const colorWithAlpha = p.color.replace("hsl(", "hsla(").replace(")", ", 0.6)")
          const colorWithAlpha0 = p.color.replace("hsl(", "hsla(").replace(")", ", 0)")

          glowGradient.addColorStop(0, p.color)
          glowGradient.addColorStop(0.4, colorWithAlpha)
          glowGradient.addColorStop(1, colorWithAlpha0)

          ctx.globalAlpha = alpha * 0.7
          ctx.fillStyle = glowGradient
          ctx.beginPath()
          ctx.arc(px, p.y, p.size * 2.5, 0, Math.PI * 2)
          ctx.fill()

          ctx.globalAlpha = alpha
          ctx.fillStyle = "#ffffff"
          ctx.beginPath()
          ctx.arc(px, p.y, p.size * 0.5, 0, Math.PI * 2)
          ctx.fill()
        }

        ctx.globalAlpha = 1
        ctx.shadowBlur = 0

        particleAnimationFrameId.current = requestAnimationFrame(renderParticles)
      }

      particleAnimationFrameId.current = requestAnimationFrame(renderParticles)

      return () => {
        if (particleAnimationFrameId.current) {
          cancelAnimationFrame(particleAnimationFrameId.current)
        }
      }
    }, [dimensions.width, dimensions.height, pianoWidth])

    // ノートの色を計算（seeMusicスタイル - より鮮やかで美しい）
    const getNoteColor = React.useCallback((
      velocity: number,
      note: number,
      trackIndex: number
    ): { base: string; light: string; glow: string } => {
      if (noteColorMode === "velocity") {
        // ベロシティベース：より滑らかで鮮やかなグラデーション
        const normalized = velocity / 127
        let hue: number
        let saturation: number
        let lightness: number

        if (normalized < 0.2) {
          // 深い青/紫
          hue = 260
          saturation = 85
          lightness = 55
        } else if (normalized < 0.4) {
          // 明るい青/シアン
          hue = 200
          saturation = 90
          lightness = 60
        } else if (normalized < 0.6) {
          // 緑/黄緑
          hue = 140
          saturation = 85
          lightness = 55
        } else if (normalized < 0.8) {
          // オレンジ
          hue = 30
          saturation = 95
          lightness = 60
        } else {
          // 赤/ピンク
          hue = 350
          saturation = 90
          lightness = 58
        }

        return {
          base: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
          light: `hsl(${hue}, ${Math.min(saturation + 10, 100)}%, ${Math.min(lightness + 15, 85)}%)`,
          glow: `hsl(${hue}, 100%, ${Math.min(lightness + 20, 75)}%)`,
        }
      } else if (noteColorMode === "track") {
        const hue = (trackIndex * 137.5) % 360
        return {
          base: `hsl(${hue}, 88%, 58%)`,
          light: `hsl(${hue}, 95%, 72%)`,
          glow: `hsl(${hue}, 100%, 70%)`,
        }
      } else {
        // ピッチベース：音階に応じた美しい色分け
        const noteInOctave = note % 12
        const hue = (noteInOctave / 12) * 360
        return {
          base: `hsl(${hue}, 90%, 58%)`,
          light: `hsl(${hue}, 97%, 72%)`,
          glow: `hsl(${hue}, 100%, 70%)`,
        }
      }
    }, [noteColorMode])

    React.useEffect(() => {
      createParticlesRef.current = (midiNote: number, velocity: number, trackIndex: number) => {
        if (dimensions.width <= 0 || dimensions.height <= 0 || pianoWidth <= 0) {
          return
        }

        const x = getNoteX(midiNote)
        const pianoTopY = Math.max(dimensions.height - PIANO_HEIGHT, 0)
        // ノートバーの位置に合わせてパーティクルも上にずらす
        const y = pianoTopY - NOTE_OFFSET_FROM_PIANO

        const newParticles: Particle[] = []
        const baseCount = Math.max(3, Math.floor(PARTICLE_COUNT * (velocity / 127 * 0.5 + 0.5)))

        for (let i = 0; i < baseCount; i++) {
          const angle = (Math.random() * Math.PI * 0.6) - Math.PI / 2.5
          const speed = 3 + Math.random() * 4 + (velocity / 127) * 2
          // noteColorModeに応じた色を取得（トラックインデックスを使用）
          const colors = getNoteColor(velocity, midiNote, trackIndex)

          newParticles.push({
            id: `${Date.now()}-${Math.random()}`,
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1.0,
            color: colors.glow,
            size: 2.5 + Math.random() * 3,
          })
        }

        const particles = particlesRef.current
        particles.push(...newParticles)

        const maxParticles = 480
        if (particles.length > maxParticles) {
          particles.splice(0, particles.length - maxParticles)
        }
      }
    }, [dimensions.width, dimensions.height, pianoWidth, getNoteX, getNoteColor])

    // メインキャンバス描画（落ちるノート）- パフォーマンス最適化版
    React.useEffect(() => {
      if (!canvasRef.current || !currentData) return
      
      const canvas = canvasRef.current
      const ctx = canvas.getContext("2d", {
        alpha: false,
        desynchronized: true,
      })
      if (!ctx) return

      let rafId: number | null = null
      let currentWidth = 0
      let currentHeight = 0

      // 落ちるノートを描画（refから最新のcurrentTickを取得）
      const drawFallingNotes = (ctx: CanvasRenderingContext2D) => {
      const currentTick = currentTickRef.current
      const centerX = dimensions.width / 2
      const pianoY = dimensions.height - PIANO_HEIGHT
      const pianoStartX = centerX - pianoWidth / 2

      // フィルター：選択されたトラックのみ、または全トラック
      let notes = notesRef.current
      if (selectedTrackIndex !== null) {
        notes = notes.filter((n) => n.trackIndex === selectedTrackIndex)
      }

      // 可視範囲のノートのみ描画（パフォーマンス最適化）
      const visibleStartTick = currentTick - dimensions.height / scrollSpeed / zoom
      const visibleEndTick = currentTick + dimensions.height / scrollSpeed / zoom

      for (const note of notes) {
        if (note.endTick < visibleStartTick || note.startTick > visibleEndTick) {
          continue
        }

        const x = pianoStartX + getNoteX(note.note)
        // ノートバーの位置にオフセットを追加（鍵盤から少し上に配置）
        const startY = pianoY - (note.startTick - currentTick) * scrollSpeed * zoom - NOTE_OFFSET_FROM_PIANO
        const endY = pianoY - (note.endTick - currentTick) * scrollSpeed * zoom - NOTE_OFFSET_FROM_PIANO
        const height = Math.max(startY - endY, 5)

        // ノートが画面外の場合はスキップ
        if (startY < -50 || endY > dimensions.height + 50) continue
        // ノートの幅：黒鍵は狭く、白鍵は白鍵幅に合わせる
        const noteInOctave = note.note % 12
        const isBlackNote = [1, 3, 6, 8, 10].includes(noteInOctave)
        const width = Math.max(isBlackNote ? blackKeyWidth * 0.9 : whiteKeyWidth * 0.95, 8)
        const colors = getNoteColor(note.velocity, note.note, note.trackIndex)
        const labelMetrics = showNoteNames
          ? computeNoteLabelMetrics(height, width, isBlackNote)
          : null

        // グロー効果（ノートが発音中は常に光る）
        // オフセットを考慮した距離計算
        const distanceFromPiano = startY - (pianoY - NOTE_OFFSET_FROM_PIANO)
        // ノートがピアノに到達してから終了するまで（オフセットを考慮）
        const isPlaying = startY >= (pianoY - NOTE_OFFSET_FROM_PIANO) && endY <= (pianoY - NOTE_OFFSET_FROM_PIANO)
        // ピアノに近づいている時のグロー
        const isApproaching = distanceFromPiano > -20 && distanceFromPiano < GLOW_DISTANCE
        const shouldGlow = isPlaying || isApproaching
        
        if (shouldGlow) {
          let glowIntensity
          if (isPlaying) {
            // 発音中は最大強度で光り続ける
            glowIntensity = 1.0
          } else {
            // 近づいている時は距離に応じて
            glowIntensity = Math.pow(1 - Math.abs(distanceFromPiano) / GLOW_DISTANCE, 1.5)
          }
          ctx.shadowBlur = GLOW_RADIUS * glowIntensity
          ctx.shadowColor = colors.glow
        }

        // ノート本体（角丸デザイン - モダンなグラデーション）
        const borderRadius = Math.min(4, width * 0.3, height * 0.15)
        const gradient = ctx.createLinearGradient(x - width / 2, endY, x - width / 2, startY)
        const lightWithAlpha = colors.light.replace('hsl(', 'hsla(').replace(')', `, ${TRAIL_LENGTH})`)
        gradient.addColorStop(0, lightWithAlpha)
        gradient.addColorStop(0.3, colors.base)
        gradient.addColorStop(1, colors.base)

        ctx.fillStyle = gradient
        ctx.beginPath()
        ctx.roundRect(x - width / 2, endY, width, height, borderRadius)
        ctx.fill()

        // 内側ハイライト（条件付き・簡略化）
        if (height > 20 && width > 8) {
          const highlightGradient = ctx.createLinearGradient(x - width / 2 + 1, endY, x - width / 2 + 1, startY)
          highlightGradient.addColorStop(0, "rgba(255, 255, 255, 0)")
          highlightGradient.addColorStop(0.3, "rgba(255, 255, 255, 0.4)")
          highlightGradient.addColorStop(1, "rgba(255, 255, 255, 0.1)")

          ctx.fillStyle = highlightGradient
          ctx.beginPath()
          ctx.roundRect(x - width / 2 + 1, endY, Math.max(2, width * 0.3), height, Math.max(1, borderRadius - 1))
          ctx.fill()
        }

        // グローをリセット
        if (shouldGlow) {
          ctx.shadowBlur = 0
        }

        // 境界線（角丸デザイン）
        ctx.strokeStyle = "rgba(255, 255, 255, 0.3)"
        ctx.lineWidth = NOTE_BORDER_WIDTH
        ctx.beginPath()
        ctx.roundRect(x - width / 2, endY, width, height, borderRadius)
        ctx.stroke()

        // ノート名を表示（モダンなグラスモーフィズムデザイン - シンプル版）
        if (labelMetrics) {
          const noteName = getNoteName(note.note)
          const { fontSize, padding, borderRadius: labelBorderRadius, verticalAdjust } = labelMetrics
          
          ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          
          const textMetrics = ctx.measureText(noteName)
          const textWidth = textMetrics.width
          // ノートの色を抽出
          const accentColor = colors.glow.match(/hsl\((\d+),/)
          const hue = accentColor ? accentColor[1] : "220"
          
          // ノートの中央に配置
          const labelY = startY - height / 2 - verticalAdjust
          const labelX = x
          
          const bgX = labelX - textWidth / 2 - padding
          const bgY = labelY - fontSize / 2 - padding
          const bgWidth = textWidth + padding * 2
          const bgHeight = fontSize + padding * 2
          
          // グラスモーフィズム背景の描画
          // 1. ソフトシャドウ（軽量化）
          ctx.shadowColor = "rgba(0, 0, 0, 0.5)"
          ctx.shadowBlur = 6
          ctx.shadowOffsetY = 2
          
          // 2. 半透明のグラデーション背景
          const bgGradient = ctx.createLinearGradient(bgX, bgY, bgX, bgY + bgHeight)
          bgGradient.addColorStop(0, `hsla(${hue}, 70%, 25%, 0.92)`)
          bgGradient.addColorStop(1, `hsla(${hue}, 60%, 15%, 0.95)`)
          
          ctx.fillStyle = bgGradient
          ctx.beginPath()
          ctx.roundRect(bgX, bgY, bgWidth, bgHeight, labelBorderRadius)
          ctx.fill()
          
          // 3. ガラスのような境界線
          ctx.strokeStyle = `hsla(${hue}, 100%, 80%, 0.35)`
          ctx.lineWidth = 1.2
          ctx.stroke()
          
          // 4. 上部ハイライト（光沢）
          const highlightGradient = ctx.createLinearGradient(bgX, bgY, bgX, bgY + bgHeight * 0.4)
          highlightGradient.addColorStop(0, "rgba(255, 255, 255, 0.2)")
          highlightGradient.addColorStop(1, "rgba(255, 255, 255, 0)")
          ctx.fillStyle = highlightGradient
          ctx.beginPath()
          ctx.roundRect(bgX, bgY, bgWidth, bgHeight * 0.4, [labelBorderRadius, labelBorderRadius, 0, 0])
          ctx.fill()
          
          ctx.shadowColor = "transparent"
          ctx.shadowBlur = 0
          ctx.shadowOffsetY = 0
          
          // 5. テキストのソフトシャドウ
          ctx.shadowColor = "rgba(0, 0, 0, 0.9)"
          ctx.shadowBlur = 3
          ctx.shadowOffsetY = 1
          
          // 6. テキスト本体（グラデーション）
          const textGradient = ctx.createLinearGradient(labelX, bgY, labelX, bgY + bgHeight)
          textGradient.addColorStop(0, "rgba(255, 255, 255, 1)")
          textGradient.addColorStop(1, `hsla(${hue}, 100%, 92%, 1)`)
          ctx.fillStyle = textGradient
          ctx.fillText(noteName, labelX, labelY)
          
          // シャドウをリセット
          ctx.shadowColor = "transparent"
          ctx.shadowBlur = 0
          ctx.shadowOffsetY = 0
        }
      }
    }

      const dpr = window.devicePixelRatio || 1
      let lastTick = -1
      let lastFrameTime = performance.now()
      const frameInterval = 1000 / 60 // 60fpsで滑らかな描画（バーと音の完全同期のため）

      const draw = (currentTime: number) => {
        if (!canvas || !ctx) return

        // フレームレート制限
        if (currentTime - lastFrameTime < frameInterval) {
          rafId = requestAnimationFrame(draw)
          return
        }
        lastFrameTime = currentTime

        // tick変化がない場合はスキップ（一時停止時など）
        const currentTick = currentTickRef.current
        if (!playback.isPlaying && currentTick === lastTick) {
          rafId = requestAnimationFrame(draw)
          return
        }
        lastTick = currentTick

        // サイズが変わった場合のみCanvasを再作成
        if (currentWidth !== dimensions.width || currentHeight !== dimensions.height) {
          currentWidth = dimensions.width
          currentHeight = dimensions.height
          canvas.width = dimensions.width * dpr
          canvas.height = dimensions.height * dpr
          ctx.scale(dpr, dpr)
        }

        // 背景（深い黒）
        ctx.fillStyle = "#000000"
        ctx.fillRect(0, 0, dimensions.width, dimensions.height)

        // ノート描画
        drawFallingNotes(ctx)

        rafId = requestAnimationFrame(draw)
      }

      rafId = requestAnimationFrame(draw)

      return () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId)
        }
      }
    }, [currentData, dimensions, zoom, noteColorMode, selectedTrackIndex, pianoWidth, whiteKeyWidth, blackKeyWidth, getNoteX, getNoteColor, scrollSpeed, showNoteNames, getNoteName])

    // ピアノキーボード描画（最適化版 - アクティブノート変更時のみ描画）
    React.useEffect(() => {
      if (!pianoCanvasRef.current) return

      const canvas = pianoCanvasRef.current
      const ctx = canvas.getContext("2d", {
        alpha: false,
      })
      if (!ctx) return

      const dpr = window.devicePixelRatio || 1
      canvas.width = pianoWidth * dpr
      canvas.height = PIANO_HEIGHT * dpr
      ctx.scale(dpr, dpr)

      // 描画関数
      const drawPiano = () => {
        // 白鍵を先に描画（52本を等間隔で）
        WHITE_KEYS.forEach((key, idx) => {
          const x = idx * whiteKeyWidth
          const isActive = playback.activeNotes.has(key.midiNote)

          // アクティブノートの色情報を取得
          let noteColors: { base: string; light: string; glow: string } | null = null
          if (isActive) {
            const colorInfo = activeNoteColorsRef.current.get(key.midiNote)
            if (colorInfo) {
              noteColors = getNoteColor(colorInfo.velocity, key.midiNote, colorInfo.trackIndex)
            }
          }

          // 白鍵のグラデーション（アクティブ時は白鍵全体をハイライト）
          const gradient = ctx.createLinearGradient(x, 0, x, WHITE_KEY_HEIGHT)
          if (isActive && noteColors) {
            // アクティブ時：ノートの色に基づいた明るいグラデーション
            gradient.addColorStop(0, noteColors.light)
            gradient.addColorStop(0.4, noteColors.base)
            gradient.addColorStop(1, noteColors.base)
          } else {
            // 通常時
            gradient.addColorStop(0, "#f5f5f5")
            gradient.addColorStop(1, "#e8e8e8")
          }

          ctx.fillStyle = gradient
          ctx.fillRect(x, 0, whiteKeyWidth, WHITE_KEY_HEIGHT)

          // アクティブ時のグロー効果（白鍵全体に適用）
          if (isActive && noteColors) {
            ctx.shadowBlur = 25
            ctx.shadowColor = noteColors.glow
            // 白鍵全体にグロー効果のオーバーレイを追加
            const glowGradient = ctx.createLinearGradient(x, 0, x, WHITE_KEY_HEIGHT)
            const glowWithAlpha = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.5)')
            const glowWithAlpha2 = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.6)')
            const glowWithAlpha3 = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.7)')
            glowGradient.addColorStop(0, glowWithAlpha)
            glowGradient.addColorStop(0.5, glowWithAlpha2)
            glowGradient.addColorStop(1, glowWithAlpha3)
            ctx.fillStyle = glowGradient
            ctx.fillRect(x, 0, whiteKeyWidth, WHITE_KEY_HEIGHT)
            ctx.shadowBlur = 0
          }

          // 境界線
          ctx.strokeStyle = isActive && noteColors ? noteColors.base : "#888888"
          ctx.lineWidth = 1
          ctx.strokeRect(x + 0.5, 0.5, whiteKeyWidth - 1, WHITE_KEY_HEIGHT - 1)

          // C1からC7までのラベルを表示
          const noteInOctave = key.midiNote % 12
          if (noteInOctave === 0) { // C鍵の場合
            const octave = Math.floor(key.midiNote / 12) - 1
            if (octave >= 1 && octave <= 7) { // C1からC7まで
              ctx.fillStyle = "#333333"
              ctx.font = "bold 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
              ctx.textAlign = "center"
              ctx.textBaseline = "bottom"
              ctx.fillText(`C${octave}`, x + whiteKeyWidth / 2, WHITE_KEY_HEIGHT - 3)
            }
          }
        })

        // 黒鍵を後に描画（白鍵の間に配置）
        PIANO_KEYS.filter((k) => k.isBlack).forEach((key) => {
          const isActive = playback.activeNotes.has(key.midiNote)

          // アクティブノートの色情報を取得
          let noteColors: { base: string; light: string; glow: string } | null = null
          if (isActive) {
            const colorInfo = activeNoteColorsRef.current.get(key.midiNote)
            if (colorInfo) {
              noteColors = getNoteColor(colorInfo.velocity, key.midiNote, colorInfo.trackIndex)
            }
          }

          // 左側の白鍵インデックスを取得
          const leftWhiteIndex = whiteIndexByMidi.get(key.midiNote - 1)
          if (leftWhiteIndex === undefined) return

          // 左側の白鍵の右端を基準に、黒鍵を中心配置
          const boundaryX = (leftWhiteIndex + 1) * whiteKeyWidth
          const x = boundaryX - blackKeyWidth / 2

          // 黒鍵のグラデーション（アクティブ時は黒鍵全体をハイライト）
          const gradient = ctx.createLinearGradient(x, 0, x, BLACK_KEY_HEIGHT)
          if (isActive && noteColors) {
            // アクティブ時：ノートの色に基づいたグラデーション
            gradient.addColorStop(0, noteColors.light)
            gradient.addColorStop(0.5, noteColors.base)
            gradient.addColorStop(1, noteColors.base)
          } else {
            // 通常時
            gradient.addColorStop(0, "#1a1a1a")
            gradient.addColorStop(1, "#0a0a0a")
          }

          ctx.fillStyle = gradient
          ctx.fillRect(x, 0, blackKeyWidth, BLACK_KEY_HEIGHT)

          // アクティブ時のグロー効果（黒鍵全体に適用）
          if (isActive && noteColors) {
            ctx.shadowBlur = 30
            ctx.shadowColor = noteColors.glow
            // 黒鍵全体にグロー効果のオーバーレイを追加
            const glowGradient = ctx.createLinearGradient(x, 0, x, BLACK_KEY_HEIGHT)
            const glowWithAlpha = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.6)')
            const glowWithAlpha2 = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.7)')
            const glowWithAlpha3 = noteColors.glow.replace('hsl(', 'hsla(').replace(')', ', 0.8)')
            glowGradient.addColorStop(0, glowWithAlpha)
            glowGradient.addColorStop(0.5, glowWithAlpha2)
            glowGradient.addColorStop(1, glowWithAlpha3)
            ctx.fillStyle = glowGradient
            ctx.fillRect(x, 0, blackKeyWidth, BLACK_KEY_HEIGHT)
            ctx.shadowBlur = 0
          }

          // 境界線
          ctx.strokeStyle = isActive && noteColors ? noteColors.base : "#000"
          ctx.lineWidth = 1
          ctx.strokeRect(x + 0.5, 0.5, blackKeyWidth - 1, BLACK_KEY_HEIGHT - 1)
        })
      }

      // 初回描画
      drawPiano()

    }, [playback.activeNotes, pianoWidth, whiteKeyWidth, blackKeyWidth, getNoteColor, noteColorMode])

    return (
      <div
        ref={containerRef}
        className={cn("relative w-full h-full bg-black overflow-hidden", className)}
      >
        {/* BPM表示（左上） */}
        {currentBPM !== null && (
          <div className="absolute top-2 left-2 z-10 pointer-events-none">
            <div className="flex items-center gap-1.5 rounded-md bg-black/30 backdrop-blur-sm border border-white/5 px-2 py-1 shadow-sm shadow-black/20">
              <Gauge className="h-3 w-3 text-white/60 transition-all duration-300" />
              <div className="flex items-baseline gap-0.5">
                <span className="text-sm font-semibold text-white/80 tabular-nums transition-all duration-300">
                  {currentBPM.toFixed(2)}
                </span>
                <span className="text-[9px] font-medium text-white/50 uppercase tracking-wide">
                  BPM
                </span>
              </div>
            </div>
          </div>
        )}

        {/* メインキャンバス（落ちるノート） */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0"
          style={{ width: dimensions.width, height: dimensions.height }}
        />

        {/* パーティクルキャンバス */}
        <canvas
          ref={particleCanvasRef}
          className="absolute inset-0 pointer-events-none"
          style={{ width: dimensions.width, height: dimensions.height }}
        />

        {/* ピアノキーボード（下部中央） */}
        <div
          className="absolute bottom-0 left-1/2 -translate-x-1/2"
          style={{
            width: pianoWidth,
            height: PIANO_HEIGHT,
            filter: "drop-shadow(0 -10px 40px rgba(0, 0, 0, 0.8))",
          }}
        >
          <canvas
            ref={pianoCanvasRef}
            style={{ width: pianoWidth, height: PIANO_HEIGHT }}
          />
        </div>


        {!currentData && (
          <div className="absolute inset-0 flex items-center justify-center text-white/60">
            MIDIファイルを読み込んでください
          </div>
        )}
      </div>
    )
  }
)

