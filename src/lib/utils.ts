import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { formatKeyName, getKeyFullName } from "@/lib/key-signature"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * MIDI note number to note name conversion
 * 科学的ピッチ表記（中央ド = MIDI 60 = C4、88鍵は A0〜C8）
 */
export function midiNoteToName(noteNumber: number): string {
  const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]
  const octave = Math.floor(noteNumber / 12) - 1
  const noteName = notes[noteNumber % 12]
  return `${noteName}${octave}`
}

/**
 * Format time in ticks to musical time (bars:beats:ticks)
 */
export function formatMusicalTime(
  ticks: number,
  ppqn: number,
  timeSignatureNumerator: number = 4
): string {
  const ticksPerBeat = ppqn
  const ticksPerBar = ticksPerBeat * timeSignatureNumerator

  const bars = Math.floor(ticks / ticksPerBar)
  const remainingTicks = ticks % ticksPerBar
  const beats = Math.floor(remainingTicks / ticksPerBeat)
  const remainingTicksInBeat = remainingTicks % ticksPerBeat

  return `${bars + 1}:${beats + 1}:${remainingTicksInBeat.toString().padStart(3, "0")}`
}

/**
 * Format bytes to human-readable string
 */
export function formatBytes(bytes: number, decimals: number = 2): string {
  if (bytes === 0) return "0 Bytes"

  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ["Bytes", "KB", "MB", "GB"]

  const i = Math.floor(Math.log(bytes) / Math.log(k))

  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null

  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null
      func(...args)
    }

    if (timeout) clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}

/**
 * Throttle function
 */
export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean

  return function executedFunction(...args: Parameters<T>) {
    if (!inThrottle) {
      func(...args)
      inThrottle = true
      setTimeout(() => (inThrottle = false), limit)
    }
  }
}

/**
 * Convert MIDI key signature to display string
 * @param key - Key name WITHOUT mode suffix (e.g., "C", "F#", "Bb", "B")
 * @param mode - "major" or "minor"
 * @returns Display string (e.g., "C", "F♯m", "B♭m")
 */
export function formatKeySignature(key: string, mode: string): string {
  if (!key) return "C"
  return formatKeyName(key, mode === "minor" ? "minor" : "major")
}

/**
 * Get full key signature name for display
 * @param key - Key name WITHOUT mode suffix (e.g., "C", "F#", "Bb", "B")
 * @param mode - "major" or "minor"
 * @returns Full name (e.g., "C Major", "F♯ Minor", "B Minor")
 */
export function getKeySignatureName(key: string, mode: string): string {
  return getKeyFullName(key, mode === "minor" ? "minor" : "major")
}
