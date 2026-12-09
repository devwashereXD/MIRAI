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

  test('conversation mode keeps the signature orb inside the looping voice field', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Open MIRAI Conversation Mode' }).click()

    const overlay = page.locator('.mirai-conv-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay).toHaveAttribute('data-phase', 'idle')
    await expect(page.locator('.mirai-conv-motion-field')).toBeVisible()
    await expect(page.locator('.mirai-conv-orb-stage')).toBeVisible()
    await expect(page.locator('.mirai-conv-audio-ring circle').first()).toBeVisible()
    await expect(page.locator('.mirai-motion-trail.current-a')).toHaveCSS('animation-name', 'mirai-trail-flow-a')
    await expect(page.locator('.mirai-conv-input input')).toBeVisible()

    await page.locator('.mirai-conv-orb-stage').evaluate((node) => { node.dataset.phase = 'speaking' })
    await page.locator('.mirai-conv-motion-field').evaluate((node) => { node.dataset.phase = 'speaking' })
    await expect(page.locator('.mirai-conv-ring-bars line').first()).toHaveCSS('animation-name', 'mirai-voice-speak')
    await page.evaluate(() => { window.__MIRAI_SPEECH_LEVEL__ = 0.8 })
    const reactiveBars = page.locator('.mirai-conv-ring-bars')
    await expect.poll(() => reactiveBars.evaluate((node) => {
      const scale = node.style.transform.match(/scale\(([^)]+)\)/)
      return Number(scale?.[1] || 1)
    })).toBeGreaterThan(1.35)
    await page.screenshot({ path: testInfo.outputPath('conversation-mobile.png') })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('.mirai-motion-trail.current-a')).toHaveCSS('animation-name', 'none')
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, pageWidth: document.documentElement.scrollWidth }))
    expect(viewport.pageWidth).toBeLessThanOrEqual(viewport.width)
  })

  test('users can choose and keep any of the three orb designs', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Customize & Security' }).click()

    const picker = page.getByRole('group', { name: 'Choose orb design' })
    await expect(picker.getByRole('button', { name: 'Transforming Hex Orb' })).toHaveAttribute('aria-pressed', 'true')
    await picker.getByRole('button', { name: 'Singularity Orb' }).click()
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'singularity')
    await picker.getByRole('button', { name: 'Fiery Orb' }).click()
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'fiery')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mirai_orb_design'))).toBe('fiery')

    await page.reload()
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'fiery')
  })
})
