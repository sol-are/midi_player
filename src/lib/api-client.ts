/**
 * API Client for MIDI Player Backend
 */

import type { NormalizationOptions } from "@/types/midi"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"

export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: any
  ) {
    super(message)
    this.name = "APIError"
  }
}

export type JobHandle = {
  job_id: string
  status: string
}

export type JobStatusPayload<T = any> = {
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
 * Parse MIDI file
 */
export async function parseMIDIFile(file: File): Promise<any> {
  const formData = new FormData()
  formData.append("file", file)

  const response = await fetch(`${API_BASE_URL}/parse`, {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Parse failed" }))
    throw new APIError(error.detail || "Failed to parse MIDI file", response.status, error)
  }

  return response.json()
}

/**
 * Normalize MIDI data
 */
export async function normalizeMIDI(
  midiData: any,
  options?: Partial<NormalizationOptions>
): Promise<{ midi_data: any; report: any }> {
  const response = await fetch(`${API_BASE_URL}/normalize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      midi_data: midiData,
      options: options || {},
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Normalization failed" }))
    throw new APIError(error.detail || "Failed to normalize MIDI", response.status, error)
  }

  return response.json()
}

/**
 * Validate MIDI data
 */
export async function validateMIDI(midiData: any): Promise<any> {
  const response = await fetch(`${API_BASE_URL}/validate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      midi_data: midiData,
      options: {},
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Validation failed" }))
    throw new APIError(error.detail || "Failed to validate MIDI", response.status, error)
  }

  return response.json()
}

/**
 * Export MIDI data to SMF binary
 */
export async function exportMIDI(
  midiData: any,
  options?: Partial<NormalizationOptions>
): Promise<Blob> {
  const response = await fetch(`${API_BASE_URL}/export`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      midi_data: midiData,
      options: options || {},
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Export failed" }))
    throw new APIError(error.detail || "Failed to export MIDI", response.status, error)
  }

  return response.blob()
}

export async function startNormalizeJob(
  midiData: any,
  options?: Partial<NormalizationOptions>
): Promise<JobHandle> {
  return startJob("/normalize/async", {
    midi_data: midiData,
    options: options || {},
  })
}

export async function startExportJob(midiData: any, options?: Partial<NormalizationOptions>): Promise<JobHandle> {
  return startJob("/export/async", {
    midi_data: midiData,
    options: options || {},
  })
}

export async function fetchJobStatus<T = any>(jobId: string): Promise<JobStatusPayload<T>> {
  const response = await fetch(`${API_BASE_URL}/jobs/${jobId}`)
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new APIError("Failed to fetch job status", response.status, error)
  }
  return response.json()
}

export async function waitForJobCompletion<T = any>(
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

async function startJob(endpoint: string, payload: any): Promise<JobHandle> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Job start failed" }))
    throw new APIError(error.detail || "Failed to start job", response.status, error)
  }

  return response.json()
}

/**
 * Health check
 */
export async function healthCheck(): Promise<any> {
  const response = await fetch(`${API_BASE_URL}/healthz`)

  if (!response.ok) {
    throw new APIError("Backend is unhealthy", response.status)
  }

  return response.json()
}
