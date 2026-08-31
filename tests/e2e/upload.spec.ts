import { test, expect } from "@playwright/test"
import path from "path"

// バックエンド（8100）が起動している前提のスモークテスト。
// fixtures/sample.mid: Format 1, 480 PPQN, 90 BPM, 3/4, F♯m, Shift_JIS のトラック名「ピアノ」
const FIXTURE = path.join(__dirname, "fixtures", "sample.mid")

test.describe("MIDI upload flow", () => {
  test("parses, normalizes and displays the file in the workspace", async ({ page }) => {
    await page.goto("/")

    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE)

    // ワークスペースが表示される（パース + 非同期正規化ジョブの完了まで待つ）
    await expect(page.getByText("演奏トラック", { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(page.getByText("1 トラック")).toBeVisible({ timeout: 20000 })

    // Shift_JIS のトラック名が文字化けせずに出る
    const trackButton = page.getByRole("button", { name: /トラック 1: ピアノ/ })
    await expect(trackButton).toBeVisible()

    // 詳細情報パネル: 拍子・テンポ・調号がバックエンドの形式から正しく読めている
    await expect(page.getByText("3/4", { exact: true })).toBeVisible()
    await expect(page.getByText("F♯m", { exact: true })).toBeVisible()
    await expect(page.getByText("正規化済み")).toBeVisible()

    // トラックを選択すると再生できる状態になる
    await trackButton.click()
    await expect(page.getByRole("button", { name: "再生" })).toBeEnabled()
    await expect(page.getByRole("button", { name: "最初に戻る" })).toBeEnabled()
  })
})
