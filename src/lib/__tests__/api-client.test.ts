import { describe, expect, it } from "vitest"

import { extractErrorMessage } from "@/lib/api-client"

describe("extractErrorMessage", () => {
  it("バックエンドの APIError 形式 {error: {message}} を読む", () => {
    const body = { error: { code: "invalid_file", message: "Invalid file type.", details: {} } }
    expect(extractErrorMessage(body, "fallback")).toBe("Invalid file type.")
  })

  it("FastAPI の {detail: string} を読む", () => {
    expect(extractErrorMessage({ detail: "Not Found" }, "fallback")).toBe("Not Found")
  })

  it("FastAPI のバリデーションエラー配列を読める文字列にする", () => {
    const body = {
      detail: [
        { loc: ["body", "midi_data"], msg: "Field required", type: "missing" },
        {
          loc: ["body", "options", "targetPPQN"],
          msg: "Input should be a valid integer",
          type: "int_parsing",
        },
      ],
    }
    expect(extractErrorMessage(body, "fallback")).toBe(
      "body.midi_data: Field required; body.options.targetPPQN: Input should be a valid integer"
    )
  })

  it("読めない本文はフォールバック", () => {
    expect(extractErrorMessage(null, "fallback")).toBe("fallback")
    expect(extractErrorMessage("oops", "fallback")).toBe("fallback")
    expect(extractErrorMessage({}, "fallback")).toBe("fallback")
  })
})
