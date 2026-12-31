import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
await mkdir('test-results', { recursive: true })
const local = process.argv[2]
const prefix = local ? 'local' : 'live'
const server = local
  ? await preview({
      base: '/insightflow/',
      build: { outDir: local },
      preview: { host: '127.0.0.1', port: 4207, strictPort: true },
    })
  : null
const base = local
  ? 'http://127.0.0.1:4207/insightflow/'
  : 'https://sxp760518-coder.github.io/insightflow/'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(20000)
  const errors = [],
    requests = new Set()
  page.on('request', (r) => {
    if (/^(blob|data):/.test(r.url())) return
    requests.add(r.url().replace(base, ''))
    if (!r.url().startsWith(base) || r.method() !== 'GET' || r.url().includes('?'))
      errors.push('unexpected ' + r.method() + ' ' + r.url().split('?')[0])
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (r) => console.log(r.url().split('?')[0], r.failure()?.errorText))
  const btn = (t) => page.getByRole('button', { name: t }).first().click()
  const snap = async (n) => {
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/' + prefix + '-' + n + '.png', fullPage: true })
  }
  const response = await page.goto(base, { timeout: 35000, waitUntil: 'domcontentloaded' })
  console.log('homepage', response.status(), page.url())
  assert.equal(response.status(), 200)
  await page.locator('.home').waitFor()
  assert.equal(
    await page.locator('.demo-links a').first().getAttribute('href'),
    'https://github.com/sxp760518-coder/insightflow/releases/download/v0.5.1/InsightFlow-v0.5.1.zip',
  )
  await snap('home')
  await btn('使用指南')
  await btn('查看订单去重示例')
  await page.locator('aside').waitFor()
  assert.match(await page.locator('aside').innerText(), /8,000/)
  await btn('关闭')
  const bars = page.locator('.graph').nth(1).locator('canvas')
  await bars.waitFor()
  await page.waitForTimeout(400)
  await page.mouse.move(4, 4)
  await snap('board')
  const rect = await bars.boundingBox()
  await bars.click({ position: { x: 112, y: (rect.height - 16) / 8 + 8 } })
  await page.locator('.busy').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '3,200')
  await btn('导出')
  const promise = page.waitForEvent('download')
  await btn('下载 HTML')
  const download = await promise
  const doc = await readFile(await download.path(), 'utf8')
  assert(!doc.includes('SO10001'))
  const offline = await browser.newPage()
  await offline.context().setOffline(true)
  const report = 'test-results/' + prefix + '-export.html'
  await download.saveAs(report)
  await offline.goto(pathToFileURL(report).href)
  assert.equal(await offline.locator('article img').count(), 3)
  assert.match(await offline.locator('body').innerText(), /3,200/)
  await offline.close()
  await page.locator('.brand').click()
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['说明']]), '说明')
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['日期', '地区', '实付金额（元）'],
      ['2026-01-01', '华东', 20],
      ['2026-02-01', '华北', 30],
    ]),
    '数据表',
  )
  await page
    .locator('.home input[type=file]')
    .setInputFiles({
      name: '演示测试.xlsx',
      mimeType: 'application/octet-stream',
      buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
    })
  await btn('数据表')
  await btn('生成看板')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '¥50')
  await page.locator('canvas').first().waitFor()
  await page.reload()
  await page.locator('.home').waitFor()
  assert.equal(await page.locator('table').count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('phone')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await btn('销售经营')
  await page.locator('canvas').first().waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Requests:', Array.from(requests))
  assert.deepEqual(errors, [])
  console.log('guide, filter, export, offline report, XLSX multi-sheet, reload, mobile OK')
} finally {
  await browser.close()
  await server?.close()
}
