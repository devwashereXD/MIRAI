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

  test('OpenMausBot companion is listed in Projects with local and GitHub links', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('OpenMausBot · NVIDIA NIM', { exact: true })).toBeVisible()
    await page.evaluate(() => {
      window.__miraiOpenedLinks = []
      window.open = (url) => {
        window.__miraiOpenedLinks.push(url)
        return null
      }
    })
    await page.getByRole('button', { name: 'Open the local OpenMausBot workspace' }).click()
    await expect.poll(() => page.evaluate(() => window.__miraiOpenedLinks.at(-1))).toBe('http://127.0.0.1:8799')
    await page.getByRole('button', { name: 'Open the OpenMausBotV2 GitHub repository' }).click()
    await expect.poll(() => page.evaluate(() => window.__miraiOpenedLinks.at(-1))).toBe('https://github.com/harmanhanjra/OpenMausBotV2')
  })

  test('conversation mode keeps the selected orb inside the looping TTS-reactive field', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      window.__miraiMicAccessRequests = 0
      if (navigator.mediaDevices?.getUserMedia) {
        const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = (...args) => {
          window.__miraiMicAccessRequests += 1
          return originalGetUserMedia(...args)
        }
      }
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
    await page.evaluate(() => { window.__MIRAI_SPEECH_LEVEL__ = 0.8 })
    const reactiveBars = page.locator('.mirai-conv-ring-bars')
    await expect.poll(() => reactiveBars.evaluate((node) => {
      const heights = Array.from(node.querySelectorAll('line'), (bar) => {
        const scale = bar.style.transform.match(/scaleY\(([^)]+)\)/)
        return Number(scale?.[1] || 1)
      })
      return Math.max(...heights)
    })).toBeGreaterThan(1.15)
    await page.screenshot({ path: testInfo.outputPath('conversation-mobile.png') })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('.mirai-motion-trail.current-a')).toHaveCSS('animation-name', 'none')
    const viewport = await page.evaluate(() => ({ width: window.innerWidth, pageWidth: document.documentElement.scrollWidth }))
    expect(viewport.pageWidth).toBeLessThanOrEqual(viewport.width)
  })

  test('typed prompts remain while persona switching lives in Settings', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      window.__miraiMicAccessRequests = 0
      if (navigator.mediaDevices?.getUserMedia) {
        const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = (...args) => {
          window.__miraiMicAccessRequests += 1
          return originalGetUserMedia(...args)
        }
      }
    })
    await page.goto('/')
    await expect(page.getByRole('button', { name: /microphone|voice input|speak to mirai/i })).toHaveCount(0)
    await expect(page.getByText(/hold the orb/i)).toHaveCount(0)

    await page.getByRole('button', { name: 'Open MIRAI Conversation Mode' }).click()
    await expect(page.getByRole('textbox', { name: 'Message Mirai' })).toBeVisible()
    await expect(page.getByRole('button', { name: /microphone|auto-listen/i })).toHaveCount(0)
    await page.getByRole('button', { name: 'Exit MIRAI conversation mode' }).click({ force: true })
    expect(await page.evaluate(() => window.__miraiMicAccessRequests)).toBe(0)

    await page.getByRole('button', { name: 'Customize & Security' }).click()
    await expect(page.getByText('Persona Mode', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Kawaii' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pro', exact: true })).toBeVisible()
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
    await picker.getByRole('button', { name: 'Singularity Orb' }).click({ force: true })
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'singularity')
    await picker.getByRole('button', { name: 'Fiery Orb' }).click({ force: true })
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'fiery')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mirai_orb_design'))).toBe('fiery')

    await page.reload()
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-orb-design', 'fiery')
  })
})
