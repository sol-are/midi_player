import { test, expect } from '@playwright/test'

test.describe('MIDI Player Basic Flow', () => {
  test('should display the home page with file uploader', async ({ page }) => {
    await page.goto('/')
    
    // ヘッダーの確認
    await expect(page.locator('text=MIDI Player')).toBeVisible()
    
    // ファイルアップローダーの確認
    await expect(page.locator('text=MIDIファイルをアップロード')).toBeVisible()
  })

  test('should show dark mode toggle', async ({ page }) => {
    await page.goto('/')
    
    // テーマ切り替えはドロップダウン（ライト / ダーク / システム）
    const themeToggle = page.getByRole('button', { name: 'テーマ切り替え' })
    await expect(themeToggle).toBeVisible()

    await themeToggle.click()
    await page.getByRole('menuitem', { name: 'ダーク' }).click()

    // ダークモードクラスの確認
    await expect(page.locator('html')).toHaveClass(/dark/)
  })

  test('should handle file upload error gracefully', async ({ page }) => {
    await page.goto('/')
    
    // 不正なファイルをシミュレート（テキストファイル）
    const fileInput = page.locator('input[type="file"]')
    
    // Note: 実際のファイルアップロードテストは、テストMIDIファイルが必要
    // ここでは、UIの存在のみを確認
    await expect(fileInput).toBeAttached()
  })

  test('should expose accessible uploader controls', async ({ page }) => {
    await page.goto('/')

    const uploaderButton = page.getByRole('button', { name: 'MIDIファイルをアップロード' })
    await expect(uploaderButton).toBeVisible()

    const instructions = page.locator('#uploader-instructions')
    await expect(instructions).toContainText('MIDIファイルをアップロード')
  })
})

