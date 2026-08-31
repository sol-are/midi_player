/**
 * MIDI ファイルのアップロード条件（FileUploader と TrackList で共有）
 */

import type { Accept, FileRejection } from "react-dropzone"

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024 // 50MB

export const MIDI_ACCEPT: Accept = {
  "audio/midi": [".mid", ".midi"],
  "audio/x-midi": [".mid", ".midi"],
}

/**
 * react-dropzone の拒否理由を人が読めるメッセージにする。
 * 拒否理由ごとに文言を変え、複数ファイルの場合はファイル名も添える。
 */
export function describeFileRejections(rejections: FileRejection[]): string | null {
  if (rejections.length === 0) return null

  const messages = rejections.map(({ file, errors }) => {
    const codes = new Set(errors.map((error) => error.code))
    let reason: string
    if (codes.has("file-too-large")) {
      reason = `サイズが上限（${MAX_UPLOAD_SIZE_BYTES / 1024 / 1024}MB）を超えています`
    } else if (codes.has("file-invalid-type")) {
      reason = "MIDIファイル (.mid, .midi) のみアップロード可能です"
    } else {
      reason = errors[0]?.message ?? "アップロードできません"
    }
    return rejections.length > 1 ? `${file.name}: ${reason}` : reason
  })

  return messages.join("\n")
}
