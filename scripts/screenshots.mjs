// Captures the main screens in light and dark mode, checks the console for errors, and
// measures layout shift on load and on refresh. Uses the locally installed Chrome
// through playwright-core (no browser download).
//
//   node scripts/screenshots.mjs            # dev server must be running on :5173
//   APP_URL=http://127.0.0.1:4173 node scripts/screenshots.mjs
//   WAIT_AUTO_REFRESH=1 node scripts/screenshots.mjs   # also watch one 30s auto-refresh

import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const URL = process.env.APP_URL ?? 'http://127.0.0.1:5173/'
const OUT = 'screenshots'
const report = { url: URL, consoleErrors: [], layoutShift: {}, shots: [] }

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })

/** Collects layout-shift entries that weren't caused by recent user input. */
const CLS_OBSERVER = () => {
  window.__shifts = []
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue
      window.__shifts.push({
        value: e.value,
        sources: (e.sources || []).map((s) => (s.node && (s.node.className || s.node.nodeName)) || '?'),
      })
    }
  }).observe({ type: 'layout-shift', buffered: true })
}

async function shot(page, name, opts = {}) {
  const path = `${OUT}/${name}.png`
  await page.screenshot({ path, ...opts })
  report.shots.push(path)
}

async function shifts(page) {
  return page.evaluate(() => {
    const s = window.__shifts || []
    window.__shifts = []
    return { total: Number(s.reduce((a, e) => a + e.value, 0).toFixed(4)), entries: s }
  })
}

async function newPage(theme, viewport) {
  const context = await browser.newContext({ viewport, colorScheme: theme, deviceScaleFactor: 1 })
  const page = await context.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') report.consoleErrors.push(`[${theme} ${viewport.width}] ${m.text()}`)
  })
  page.on('pageerror', (e) => report.consoleErrors.push(`[${theme} ${viewport.width}] ${e}`))
  await page.addInitScript(CLS_OBSERVER)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('nh.init')) {
      localStorage.clear()
      sessionStorage.setItem('nh.init', '1')
    }
  })
  return page
}

async function desktop(theme) {
  const page = await newPage(theme, { width: 1440, height: 900 })
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  await shot(page, `01-login-${theme}`)

  await page.getByRole('button', { name: 'Enter demo' }).click()
  await page.waitForSelector('.hero')
  await page.waitForTimeout(2200)
  report.layoutShift[`load-${theme}`] = await shifts(page)
  await shot(page, `02-overview-${theme}`)
  await shot(page, `03-overview-full-${theme}`, { fullPage: true })

  // Manual refresh: nothing should move.
  await page.locator('.updated').click()
  await page.waitForTimeout(2500)
  report.layoutShift[`refresh-${theme}`] = await shifts(page)

  if (process.env.WAIT_AUTO_REFRESH && theme === 'light') {
    await page.waitForTimeout(32_000)
    report.layoutShift['auto-refresh-light'] = await shifts(page)
  }

  // Charts with a tooltip showing.
  await page.locator('#perf-title').scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(1300)
  const chart = await page.locator('.chart').first().boundingBox()
  await page.mouse.move(chart.x + chart.width * 0.66, chart.y + chart.height / 2)
  await page.waitForTimeout(250)
  await shot(page, `04-charts-${theme}`)
  await page.mouse.move(5, 5)
  await page.evaluate(() => window.scrollTo(0, 0))

  await page.getByRole('radio', { name: /Problems/ }).click()
  await page.waitForTimeout(1200)
  await shot(page, `05-problems-${theme}`)
  await page.locator('.row-btn').first().click()
  await page.waitForTimeout(1300)
  await shot(page, `06-problem-sheet-${theme}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  await page.getByRole('radio', { name: /Hosts/ }).click()
  await page.waitForTimeout(1300)
  await shot(page, `07-hosts-${theme}`)
  await page.locator('.host-card').filter({ hasText: 'core-sw-01' }).click()
  await page.waitForTimeout(1500)
  await shot(page, `08-host-sheet-${theme}`)
  await page.keyboard.press('Escape')
  await page.close()
}

async function tablet() {
  for (const vp of [
    { width: 1024, height: 768, name: 'tablet-landscape' },
    { width: 820, height: 1180, name: 'tablet-portrait' },
  ]) {
    const page = await newPage('light', { width: vp.width, height: vp.height })
    await page.goto(URL, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Enter demo' }).click()
    await page.waitForSelector('.hero')
    await page.waitForTimeout(2200)
    report.layoutShift[`load-${vp.name}`] = await shifts(page)
    await shot(page, `09-overview-${vp.name}`)
    await page.getByRole('radio', { name: /Hosts/ }).click()
    await page.waitForTimeout(1300)
    await shot(page, `10-hosts-${vp.name}`)
    await page.close()
  }
}

await desktop('light')
await desktop('dark')
await tablet()
await browser.close()

await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ consoleErrors: report.consoleErrors, layoutShift: Object.fromEntries(Object.entries(report.layoutShift).map(([k, v]) => [k, v.total])) }, null, 2))
