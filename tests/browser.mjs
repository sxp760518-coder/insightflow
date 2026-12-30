import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import * as XLSX from 'xlsx'
import { mkdir } from 'node:fs/promises'
import { preview } from 'vite'
const server = await preview({ preview: { host: '127.0.0.1', port: 4196, strictPort: true } })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:4196') && !r.url().startsWith('data:'))
      errors.push('external request')
  })
  await mkdir('test-results', { recursive: true })
  const snap = async (name) => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: 'test-results/' + name + '.png', fullPage: true })
  }
  const wait = async () => {
    await page.locator('.busy').waitFor({ state: 'hidden' })
  }
  const btn = (text) => page.getByRole('button', { name: text }).first().click()
  const home = async () => {
    await page.locator('.brand').click()
  }
  const upload = async (name, buffer) => {
    await page
      .locator('[type=file]')
      .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await wait()
  }
  await page.goto('http://127.0.0.1:4196/')
  await snap('home')
  for (const type of ['销售经营', '用户行为', '设备测量']) {
    await btn(type)
    await page.locator('canvas').first().waitFor()
    if (type === '销售经营') {
      await snap('board')
      await btn('订单数')
      await page.mouse.move(2, 2)
      assert.match(await page.locator('aside').innerText(), /12,580/)
      assert.equal(await page.locator('.metrics strong').first().innerText(), '¥1,248,000')
      await snap('metric')
      await page.getByLabel('地区', { exact: true }).selectOption({ label: '华东' })
      await wait()
      assert.match(await page.locator('.metrics').innerText(), /3,200/)
      await btn('重置')
      await wait()
      assert.match(await page.locator('.metrics').innerText(), /8,000/)
      for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: 800 })
        await page.waitForTimeout(300)
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          true,
        )
      }
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    await home()
  }
  const lines = [
    ['订单号', '日期', '品类', '商品实付', '订单金额'],
    ['001', '2026-01-05', '鞋', '60', '100'],
    ['001', '2026-01-05', '包', '40', '100'],
    ['002', '2026-02-04', '鞋', '100', '100'],
  ]
  await upload('订单.csv', Buffer.from(lines.map((r) => r.join(',')).join('\n')))
  await page.getByText('001', { exact: true }).first().waitFor()
  await btn('字段与口径')
  assert.equal(await page.getByLabel('订单金额聚合').inputValue(), 'none')
  await page.getByLabel('品类角色').selectOption('text')
  await wait()
  assert.equal(await page.getByLabel('品类角色').inputValue(), 'text')
  await page.getByLabel('品类角色').selectOption('category')
  await wait()
  await btn('生成看板')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '200')
  await page.getByLabel('品类', { exact: true }).selectOption({ label: '鞋' })
  await wait()
  assert.equal(await page.locator('.metrics strong').first().innerText(), '160')
  await page.getByLabel('开始日期').fill('2026-03-01')
  await wait()
  await page.getByText('当前筛选没有匹配记录').waitFor()
  await home()
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['说明']]), '说明')
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(
      [
        ['Date', 'Region', 'Revenue'],
        [new Date(2026, 1, 1), 'North', 23],
        [new Date(2026, 1, 2), 'West', 27],
      ],
      { cellDates: true },
    ),
    '数据表',
  )
  await upload('report.xlsx', XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }))
  await btn('数据表')
  await wait()
  assert.match(await page.locator('table').innerText(), /2026-02-01/)
  await btn('生成看板')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '50')
  await home()
  await upload('bad.csv', Buffer.from('name,amount\nx,2,4'))
  await page.getByRole('alert').waitFor()
  await home()
  const perf = Buffer.from(
    [
      '日期,地区,销售额,订单号,品类,客户编号,数量,状态,折扣率,渠道',
      ...Array.from(
        { length: 10000 },
        (_, i) =>
          '2026-01-' +
          String((i % 28) + 1).padStart(2, '0') +
          ',华' +
          (i % 2 ? '东' : '西') +
          ',100,' +
          i +
          ',A' +
          (i % 5) +
          ',C' +
          (i % 700) +
          ',1,是,10%,手机',
      ),
    ].join('\n'),
  )
  const t = Date.now()
  await upload('perf.csv', perf)
  await page.locator('.dataset').waitFor()
  const t2 = Date.now()
  await btn('生成看板')
  await page.locator('canvas').first().waitFor()
  console.log(
    '10k CSV bytes, import to preview ms, click to canvas ms',
    perf.length,
    t2 - t,
    Date.now() - t2,
  )
  assert.deepEqual(errors, [])
  console.log('Browser smoke test passed')
} finally {
  await browser.close()
  await server.close()
}
