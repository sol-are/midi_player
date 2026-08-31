import { describe, expect, it } from "vitest"
import type { FileRejection } from "react-dropzone"

import { describeFileRejections } from "@/lib/upload"

const rejection = (name: string, code: string): FileRejection => ({
  file: Object.assign(new File(["x"], name), { path: name, relativePath: name }),
  errors: [{ code, message: code }],
})

describe("describeFileRejections", () => {
  it("拒否が無ければ null", () => {
    expect(describeFileRejections([])).toBeNull()
  })

  it("拒否理由ごとに文言を変える", () => {
    expect(describeFileRejections([rejection("a.txt", "file-invalid-type")])).toContain(
      ".mid, .midi"
    )
    expect(describeFileRejections([rejection("big.mid", "file-too-large")])).toContain("50MB")
  })

  it("複数ファイルならファイル名を添える", () => {
    const message = describeFileRejections([
      rejection("a.txt", "file-invalid-type"),
      rejection("big.mid", "file-too-large"),
    ])
    expect(message).toContain("a.txt:")
    expect(message).toContain("big.mid:")
  })
})
