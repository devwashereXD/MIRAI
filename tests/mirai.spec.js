import { test, expect } from '@playwright/test'

test.describe('MIRAI browser harness smoke tests', () => {
  test('app boots and renders the shell', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/MIRAI/i)
    await expect(page.locator('#root')).not.toBeEmpty()
  })

  test('page has no fatal console errors on load', async ({ page }) => {
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.goto('/')
    await page.waitForTimeout(1500)
    // Headless browsers without a GPU cannot create a WebGL context; the
    // shader library reports that as an uncaught error. It is an environment
    // limitation, not an app failure. Every other page error is fatal.
    const knownEnvironmentNoise = [/WebGL is not supported/i]
    const unexpected = errors.filter(
      (msg) => !knownEnvironmentNoise.some((re) => re.test(msg)),
    )
    expect(
      unexpected,
      `Uncaught page errors: ${unexpected.join(' | ')}`,
    ).toEqual([])
  })

  test('viewport meta and PWA manifest are wired', async ({ page }) => {
    await page.goto('/')
    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content')
    expect(viewport).toContain('width=device-width')
    const manifest = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(manifest).toBe('/manifest.webmanifest')
  })

  test('root renders visible content', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#root')).toBeVisible()
    const text = await page.locator('body').innerText()
    expect(text.trim().length).toBeGreaterThan(0)
  })
})
