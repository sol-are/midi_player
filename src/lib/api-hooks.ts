"use client"

import { useMutation } from "@tanstack/react-query"

import {
  parseMIDIFile,
  startNormalizeJob,
  waitForJobCompletion,
  type JobStatusPayload,
} from "@/lib/api-client"
import type { NormalizationOptions } from "@/types/midi"

type NormalizeJobPayload = {
  midiData: any
  options?: Partial<NormalizationOptions>
  pollIntervalMs?: number
}

export function useParseMIDI() {
  return useMutation({
    mutationKey: ["parse-midi"],
    mutationFn: (file: File) => parseMIDIFile(file),
  })
}

export function useNormalizeJob() {
  return useMutation({
    mutationKey: ["normalize-job"],
    mutationFn: async ({ midiData, options, pollIntervalMs }: NormalizeJobPayload) => {
      const handle = await startNormalizeJob(midiData, options)
      const status: JobStatusPayload<{ midi_data: any; report: any }> = await waitForJobCompletion(handle.job_id, {
        intervalMs: pollIntervalMs,
      })

      if (!status.result) {
        throw new Error("正規化ジョブの結果が取得できませんでした")
      }

      return status.result
    },
  })
}


