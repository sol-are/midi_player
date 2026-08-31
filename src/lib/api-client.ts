/**
 * API Client for MIDI Player Backend
 */

import type { MIDIFile, NormalizationOptions, NormalizationReport, ValidationResult } from "@/types/midi"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8100"

export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: unknown
  ) {
    super(message)
    this.name = "APIError"
  }
}

export type ParseResult = {
  midi_data: MIDIFile
  success: boolean
  message: string
}

export type NormalizeResult = {
  midi_data: MIDIFile
  report: NormalizationReport
  success?: boolean
}

export type JobHandle = {
  job_id: string
  status: string
}

export type JobStatusPayload<T = unknown> = {
  id: string
  type: string
  status: "pending" | "running" | "completed" | "failed"
  result?: T
  error?: string | null
}

type WaitForJobOptions = {
  intervalMs?: number
  timeoutMs?: number
}

/**
 * エラーレスポンスの本文からメッセージを取り出す。
 * バックエンドの APIError は {error: {code, message, details}}、
 * FastAPI のバリデーションエラーは {detail: string | [{loc, msg}]} を返す。
 */
export function extractErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback
  const record = body as Record<string, unknown>

  const error = record.error
  if (error && typeof error === "object" && typeof (error as Record<string, unknown>).message === "string") {
    return (error as Record<string, string>).message
  }

  const detail = record.detail
  if (typeof detail === "string") return detail
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => {
      if (item && typeof item === "object" && typeof (item as Record<string, unknown>).msg === "string") {
        const loc = (item as { loc?: unknown[] }).loc
        const location = Array.isArray(loc) ? loc.join(".") : ""
        return location ? `${location}: ${(item as { msg: string }).msg}` : (item as { msg: string }).msg
      }
      return typeof item === "string" ? item : JSON.stringify(item)
    })
    if (messages.length > 0) return messages.join("; ")
  }

  if (typeof record.message === "string") return record.message
  return fallback
}

async function toAPIError(response: Response, fallback: string): Promise<APIError> {
  const body = await response.json().catch(() => null)
  return new APIError(extractErrorMessage(body, fallback), response.status, body)
}

async function request<T>(path: string, init: RequestInit, fallbackMessage: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init)
  if (!response.ok) {
    throw await toAPIError(response, fallbackMessage)
  }
  return response.json() as Promise<T>
}

function jsonInit(payload: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }
}

/**
 * Parse MIDI file
 */
export async function parseMIDIFile(file: File): Promise<ParseResult> {
  const formData = new FormData()
  formData.append("file", file)
  return request<ParseResult>("/parse", { method: "POST", body: formData }, "Failed to parse MIDI file")
}

/**
 * Normalize MIDI data
 */
export async function normalizeMIDI(
  midiData: MIDIFile,
  options?: Partial<NormalizationOptions>
): Promise<NormalizeResult> {
  return request<NormalizeResult>(
    "/normalize",
    jsonInit({ midi_data: midiData, options: options || {} }),
    "Failed to normalize MIDI"
  )
}

/**
 * Validate MIDI data
 */
export async function validateMIDI(midiData: MIDIFile): Promise<ValidationResult> {
  return request<ValidationResult>(
    "/validate",
    jsonInit({ midi_data: midiData, options: {} }),
    "Failed to validate MIDI"
  )
}

/**
 * Export MIDI data to SMF binary
 */
export async function exportMIDI(midiData: MIDIFile, options?: Partial<NormalizationOptions>): Promise<Blob> {
  const response = await fetch(`${API_BASE_URL}/export`, jsonInit({ midi_data: midiData, options: options || {} }))
  if (!response.ok) {
    throw await toAPIError(response, "Failed to export MIDI")
  }
  return response.blob()
}

export async function startNormalizeJob(
  midiData: MIDIFile,
  options?: Partial<NormalizationOptions>
): Promise<JobHandle> {
  return startJob("/normalize/async", { midi_data: midiData, options: options || {} })
}

export async function startExportJob(midiData: MIDIFile, options?: Partial<NormalizationOptions>): Promise<JobHandle> {
  return startJob("/export/async", { midi_data: midiData, options: options || {} })
}

export async function fetchJobStatus<T = unknown>(jobId: string): Promise<JobStatusPayload<T>> {
  return request<JobStatusPayload<T>>(`/jobs/${jobId}`, { method: "GET" }, "Failed to fetch job status")
}

export async function waitForJobCompletion<T = unknown>(
  jobId: string,
  options: WaitForJobOptions = {}
): Promise<JobStatusPayload<T>> {
  const { intervalMs = 750, timeoutMs = 120000 } = options
  const startedAt = Date.now()

  while (true) {
    const status = await fetchJobStatus<T>(jobId)

    if (status.status === "completed") {
      return status
    }
    if (status.status === "failed") {
      throw new APIError(status.error || "ジョブが失敗しました", 500, status)
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new APIError("ジョブがタイムアウトしました", 504, status)
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}

async function startJob(endpoint: string, payload: unknown): Promise<JobHandle> {
  return request<JobHandle>(endpoint, jsonInit(payload), "Failed to start job")
}

/**
 * Health check
 */
export async function healthCheck(): Promise<unknown> {
  return request("/healthz", { method: "GET" }, "Backend is unhealthy")
}
