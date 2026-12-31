import { chromium } from 'playwright-core'
import * as XLSX from 'xlsx'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
const data = [
  ['日期', '地区', '销售额', '订单号', '品类', '客户编号', '数量', '状态', '折扣率', '渠道'],
  ...Array.from({ length: 10000 }, (_, i) => [
    '2026-01-' + String(1 + (i % 28)).padStart(2, '0'),
    i % 2 ? '华北' : '华东',
    100,
    'SO' + i,
    'A' + (i % 5),
    'C' + (i % 700),
    1,
    '是',
    '10%',
    i % 3 ? '手机' : '电脑',
  ]),
]
const csv = Buffer.from(data.map((r) => r.join(',')).join('\n'))
const workbook = XLSX.utils.book_new()
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(data), 'Data')
const xlsx = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  console.log(browser.version())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.context().setOffline(true)
  const btn = (name) => page.getByRole('button', { name, exact: true }).first()
  const pct = (times, p) => Math.round(times.toSorted((a, b) => a - b)[Math.ceil(times.length * p) - 1])
  const paint = () =>
    page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
    )
  const wait = () => page.locator('.busy').waitFor({ state: 'hidden' })
  for (const [ext, buffer] of Object.entries({ csv, xlsx })) {
    const times = [],
      display = []
    for (let i = 0; i < 5; i++) {
      await page.goto(pathToFileURL('dist/InsightFlow.html').href)
      await page.locator('.home').waitFor()
      const start = performance.now()
      await page
        .locator('.home input')
        .setInputFiles({ name: 'table.' + ext, mimeType: 'application/octet-stream', buffer })
      await page.locator('.dataset').waitFor()
      const ready = performance.now()
      times.push(ready - start)
      await btn('生成看板').click()
      await page.locator('canvas').first().waitFor()
      await paint()
      display.push(performance.now() - ready)
      assert.equal(await page.locator('.metrics strong').first().innerText(), '1,000,000')
    }
    console.log(
      ext,
      buffer.length,
      'bytes, import median ms',
      pct(times, 0.5),
      'chart median ms',
      pct(display, 0.5),
    )
  }
  const results = []
  for (let i = 0; i < 30; i++) {
    await btn('地区').click()
    await page.getByRole('checkbox', { name: '华东' }).click()
    const start = performance.now()
    await page.locator('.pick-dialog[open] .primary').click()
    await wait()
    await paint()
    results.push(performance.now() - start)
    assert.equal(
      await page.locator('.metrics strong').first().innerText(),
      i % 2 ? '1,000,000' : '500,000',
    )
  }
  console.log('filter median, p95 ms', pct(results, 0.5), pct(results, 0.95))
} finally {
  await browser.close()
}
