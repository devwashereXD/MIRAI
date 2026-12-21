import { test, expect } from '@playwright/test'

const setReturningUser = () => {
  localStorage.setItem('mirai_user_name', 'Vasu')
  localStorage.setItem('mirai_perms_prompted', '1')
  localStorage.setItem('mirai_tour_completed_v1', '1')
}

test.describe('MIRAI browser harness smoke tests', () => {
  test('app boots and renders the shell', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/MIRAI/i)
    await expect(page.locator('#root')).not.toBeEmpty()
    await expect(page.getByRole('button', { name: /try again/i })).toHaveCount(0)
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

  test('installer page exposes valid download targets and PWA guidance', async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/install')

    await expect(page).toHaveTitle(/Installer/i)
    await expect(page.getByRole('heading', { name: 'Install Mirai Anywhere' })).toBeVisible()
    await expect(page.getByText('Open MIRAI in your browser for weather, news search, and five personas.')).toBeVisible()

    await expect(page.getByRole('link', { name: 'Download MIRAI Setup' })).toHaveAttribute(
      'href',
      'https://github.com/devwashereXD/MIRAI/releases/download/v1.0-latest/MIRAI-Setup.exe',
    )
    await expect(page.getByRole('link', { name: 'Download APK for Android 5+' })).toHaveAttribute(
      'href',
      'https://github.com/devwashereXD/MIRAI/releases/download/v2.0/MIRAI-android5-debug.apk',
    )
    await expect(page.getByRole('link', { name: 'Open Web App' })).toHaveAttribute('href', /^(\/|\/app)$/)

    const pwaButton = page.getByRole('button', { name: /PWA/ })
    await pwaButton.click()
    await expect(page.getByText(/Open browser menu|Installing MIRAI PWA|Install dismissed/)).toBeVisible()

    const [manifest, serviceWorker] = await Promise.all([
      page.request.get('/manifest.webmanifest'),
      page.request.get('/sw.js'),
    ])
    expect(manifest.ok()).toBeTruthy()
    expect(serviceWorker.ok()).toBeTruthy()
    expect(errors).toEqual([])
  })

  test('typed chat submits and renders a reply', async ({ page }) => {
    await page.addInitScript(setReturningUser)
    await page.goto('/')
    const input = page.getByLabel('Reply to Mirai')
    await input.pressSequentially('hi')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.getByText('Hey Vasu!', { exact: false })).toBeVisible({ timeout: 12000 })
  })

  test('chat composer supports multiline drafts and editing a sent prompt', async ({ page }) => {
    test.setTimeout(60000)
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      localStorage.setItem('mirai_tour_completed_v1', '1')
      localStorage.setItem('mirai_chats', JSON.stringify([
        {
          id: 'c-1',
          title: 'Daily Briefing',
          messages: [{ id: 'seed-user', role: 'user', text: 'seed prompt' }],
        },
        { id: 'c-2', title: 'Quick Diagnostics', messages: [] },
      ]))
    })
    await page.goto('/')

    const input = page.getByLabel('Reply to Mirai')
    await input.pressSequentially('first line')
    await input.press('Shift+Enter')
    await input.pressSequentially('second line')
    await expect(input).toHaveValue('first line\nsecond line')

    const sentPrompt = page.locator('.msg-user-pill').filter({ hasText: 'seed prompt' }).last()
    const sentRow = sentPrompt.locator('..')
    await sentRow.locator('button[aria-label="Edit prompt"]').evaluate((button) => button.click())
    await expect(input).toHaveValue('seed prompt')
  })

  test('startup shows measured progress and a one-time quick start', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Timed startup flow is checked once in Chromium.')
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      localStorage.removeItem('mirai_tour_completed_v1')
    })
    const startedAt = Date.now()
    await page.goto('/')
    const progress = page.getByRole('progressbar', { name: 'MIRAI startup progress' })
    await expect(progress).toBeVisible()
    await expect(progress).toHaveAttribute('aria-valuemin', '0')
    await expect(progress).toHaveAttribute('aria-valuemax', '100')
    await expect(page.getByRole('dialog', { name: 'Welcome to MIRAI' })).toBeVisible({ timeout: 8000 })
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(5600)
    for (const title of ['Ask MIRAI', 'Make it yours', 'Keep work together', 'Try conversation mode', 'Choose device access']) {
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      if (title !== 'Choose device access') await page.getByRole('button', { name: 'Next' }).click()
    }
    await page.getByRole('button', { name: 'Finish' }).click()
    await expect(page.getByRole('dialog', { name: 'Welcome to MIRAI' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('mirai_tour_completed_v1'))).toBe('1')
  })

  test('home and welcome tour fit narrow and tablet viewports', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Responsive viewport matrix is checked once in Chromium.')
    test.setTimeout(60000)
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 768, height: 1024 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size)
      await page.addInitScript(() => {
        localStorage.setItem('mirai_user_name', 'Vasu')
        localStorage.setItem('mirai_perms_prompted', '1')
        localStorage.removeItem('mirai_tour_completed_v1')
      })
      await page.goto('/')
      await expect(page.getByRole('dialog', { name: 'Welcome to MIRAI' })).toBeVisible({ timeout: 8000 })
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      expect(fits, `horizontal overflow at ${size.width}x${size.height}`).toBeTruthy()
      await page.getByRole('button', { name: 'Close quick start' }).evaluate((button) => button.click())
    }
  })

  test('conversation mode keeps the selected orb inside the looping TTS-reactive field', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      localStorage.setItem('mirai_tour_completed_v1', '1')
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
    // Riya auto-speaks its greeting on open, so phase starts at 'speaking'
    // (settling to 'idle' when TTS ends) — either is valid here.
    await expect.poll(() => overlay.getAttribute('data-phase')).toMatch(/^(idle|speaking)$/)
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
    const permissions = {
      system_telemetry: false,
      workspace_read: false,
      web_search: false,
      browser_automation: false,
      device_control: false,
      voice_audio: false,
      screen_vision: false,
    }
    await page.route('**/api/permissions', async (route) => {
      await route.fulfill({ json: { permissions } })
    })
    await page.addInitScript(() => {
      localStorage.setItem('mirai_user_name', 'Vasu')
      localStorage.setItem('mirai_perms_prompted', '1')
      localStorage.setItem('mirai_tour_completed_v1', '1')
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
    await expect(page.getByRole('button', { name: 'Voice input off' })).toBeDisabled()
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
    await page.addInitScript(setReturningUser)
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

  test('Settings glass panels, navigation, permissions, and pause controls work', async ({ page }) => {
    test.setTimeout(60000)
    await page.addInitScript(setReturningUser)
    const permissions = {
      system_telemetry: false,
      workspace_read: false,
      web_search: false,
      browser_automation: false,
      device_control: false,
    }
    await page.route('**/api/permissions', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { permissions } })
        return
      }
      Object.assign(permissions, route.request().postDataJSON()?.permissions || {})
      await route.fulfill({ json: { permissions } })
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Open settings' }).click()
    const settings = page.getByRole('heading', { name: 'Settings' })
    await expect(settings).toBeVisible()
    await expect(page.locator('.cmd-backdrop').last()).toHaveCSS('backdrop-filter', /blur\(15px\)/)

    await page.getByRole('button', { name: 'Blue', exact: true }).click()
    await expect(page.locator('.ultron-workspace')).toHaveAttribute('data-theme', 'blue')
    await page.getByRole('button', { name: 'Kawaii', exact: true }).click()
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mirai_persona'))).toBe('kawaii')

    await page.getByRole('button', { name: 'Brain & Keys', exact: true }).click()
    await expect(page.locator('#settings-connection')).toBeInViewport()
    await page.evaluate(() => document.getElementById('settings-permissions')?.scrollIntoView({ block: 'center' }))
    const deviceRow = page.locator('.gateway-row').filter({ hasText: 'Device Control' })
    await expect(deviceRow.getByRole('button', { name: 'Disabled' })).toBeVisible()
    await deviceRow.getByRole('button', { name: 'Disabled' }).click()
    await expect(deviceRow.getByRole('button', { name: 'Enabled' })).toBeVisible()

    await page.getByRole('button', { name: 'Brain & Keys', exact: true }).click()
    await page.getByRole('button', { name: 'Pause all tools' }).click()
    await expect(page.getByRole('button', { name: 'Paused — tap to resume' })).toBeVisible()
    await page.getByRole('button', { name: 'Paused — tap to resume' }).click()
    await expect(page.getByRole('button', { name: 'Pause all tools' })).toBeVisible()
    await page.getByRole('button', { name: 'Close settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toHaveCount(0)
  })

  test('Settings panel survives repeated open and close cycles', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'UI stress loop is run once in Chromium.')
    test.setTimeout(90000)
    await page.addInitScript(setReturningUser)
    await page.goto('/')
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    for (let index = 0; index < 20; index += 1) {
      await page.getByRole('button', { name: 'Open settings' }).click()
      await page.getByRole('button', { name: 'Brain & Keys', exact: true }).click()
      await page.getByRole('button', { name: 'Close settings' }).click()
    }
    await expect(page.getByRole('button', { name: 'Open settings' })).toBeVisible()
    expect(pageErrors).toEqual([])
    const width = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }))
    expect(width.document).toBeLessThanOrEqual(width.viewport)
  })

  test('Workspace Hub organizes all capabilities cleanly without mobile SystemPulse overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Hub and SystemPulse mobile geometry check runs once in Chromium.')
    await page.setViewportSize({ width: 375, height: 720 })
    await page.addInitScript(setReturningUser)
    await page.goto('/')

    await page.locator('.system-pulse-toggle').click()
    const pulseBox = await page.locator('#system-pulse').boundingBox()
    expect(pulseBox).not.toBeNull()
    expect(pulseBox.x).toBeGreaterThanOrEqual(0)
    expect(pulseBox.x + pulseBox.width).toBeLessThanOrEqual(375)

    await page.getByRole('button', { name: 'Open workspace hub' }).click()
    const hubDialog = page.getByRole('dialog', { name: 'Workspace Hub' })
    await expect(hubDialog).toBeVisible()
    for (const tabLabel of ['Overview', 'Screen Vision', 'Agents & Autonomy', 'Pilot & Voice', 'Skills & Vault']) {
      await hubDialog.getByRole('button', { name: tabLabel }).click()
    }
    await page.getByRole('button', { name: 'Close workspace hub' }).click()
    await expect(hubDialog).toHaveCount(0)
  })
})
