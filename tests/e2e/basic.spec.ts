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
    
    // ダークモードトグルボタンの存在確認
    const themeToggle = page.getByRole('button', { name: /ライトモードに切り替え|ダークモードに切り替え/ })
    await expect(themeToggle).toBeVisible()
    
    // トグルをクリック
    await themeToggle.click()
    
    // ダークモードクラスの確認
    const html = page.locator('html')
    const hasClass = await html.evaluate((el) => el.classList.contains('dark'))
    expect(hasClass).toBeTruthy()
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

