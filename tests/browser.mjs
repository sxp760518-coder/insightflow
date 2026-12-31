import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import * as XLSX from 'xlsx'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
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
    if (!r.url().startsWith('http://127.0.0.1:4196') && !/^(data|blob|file):/.test(r.url()))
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
  const group = async (field, ...keys) => {
    await page.getByRole('button', { name: field, exact: true }).click()
    for (const key of keys) await page.getByRole('checkbox', { name: key }).check()
    await btn('应用')
    await wait()
  }
  const home = async () => {
    await page.locator('.brand').click()
  }
  const upload = async (name, buffer) => {
    await page
      .locator('[type=file]')
      .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await wait()
  }
  if (process.env.PORTABLE) {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL('dist/InsightFlow.html').href)
  } else await page.goto('http://127.0.0.1:4196/')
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
      await btn('关闭')
      await group('地区', '华东', '华南')
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '5,600')
      await snap('multiple')
      await page.locator('.pills button').nth(1).click()
      await wait()
      await wait()
      assert.match(await page.locator('.metrics').innerText(), /3,200/)
      await btn('重置')
      await wait()
      assert.match(await page.locator('.metrics').innerText(), /8,000/)
      const bars = page.locator('.graph').nth(1).locator('canvas')
      const rect = await bars.boundingBox()
      await bars.click({ position: { x: 112, y: (rect.height - 16) / 8 + 8 } })
      await wait()
      assert.match(await page.locator('.pills').innerText(), /华东/)
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '3,200')
      await btn('重置')
      await wait()
      await btn('编辑看板')
      const graphs = page.locator('.graph')
      const region = graphs.nth(1)
      await region.getByTitle('编辑图表').click()
      await page.getByPlaceholder('留空使用自动标题').fill('地区订单数')
      await page.getByLabel('指标', { exact: true }).selectOption({ label: '订单数' })
      await page.getByLabel('排名数量').selectOption('3')
      await page.getByLabel('图表类型').selectOption('column')
      await btn('应用图表')
      await wait()
      assert.equal(await region.locator('h2').innerText(), '地区订单数')
      await region.getByTitle('切换高度').click()
      await wait()
      assert.equal(await region.evaluate((el) => el.classList.contains('tall')), true)
      await region.getByTitle('前移').click()
      await wait()
      assert.equal(await graphs.first().locator('h2').innerText(), '地区订单数')
      await graphs.first().getByTitle('移除图表').click()
      await wait()
      assert.equal(await graphs.count(), 2)
      await btn('撤销')
      await wait()
      assert.equal(await graphs.count(), 3)
      await btn('添加图表')
      await page.getByLabel('分析字段').selectOption({ label: '商品实付（元） · 分布' })
      await btn('应用图表')
      await wait()
      assert.equal(await graphs.count(), 4)
      await btn('恢复默认')
      await wait()
      assert.equal(await graphs.count(), 3)
      const grip = await graphs.nth(2).locator('.grip').boundingBox()
      const dest = await region.locator('.grip').boundingBox()
      await page.mouse.move(grip.x + 10, grip.y + 10)
      await page.mouse.down()
      await page.mouse.move(dest.x + 160, dest.y + 10, { steps: 14 })
      await page.mouse.up()
      await wait()
      assert.equal(await region.locator('h2').innerText(), '品类构成')
      await btn('恢复默认')
      await wait()
      await page.mouse.move(3, 3)
      await snap('editor')
      await btn('完成编辑')
      await graphs.first().getByTitle('放大图表').click()
      await page.locator('.zoom canvas').waitFor()
      await page.keyboard.press('Escape')
      const pngPromise = page.waitForEvent('download')
      await graphs.first().getByTitle('下载 PNG').click()
      const png = await pngPromise
      assert.equal((await readFile(await png.path())).subarray(1, 4).toString(), 'PNG')
      await btn('导出')
      const downloadPromise = page.waitForEvent('download')
      await btn('下载 HTML')
      const download = await downloadPromise
      const file = 'test-results/report.html'
      await download.saveAs('test-results/report.html')
      const doc = await readFile(file, 'utf8')
      assert(!doc.includes('SO10001'))
      const offline = await browser.newPage()
      await offline.context().setOffline(true)
      await offline.goto(pathToFileURL(file).href)
      assert.equal(await offline.locator('article img').count(), 3)
      assert.equal(
        await offline
          .locator('article img')
          .first()
          .evaluate((im) => im.naturalWidth > 0),
        true,
      )
      assert.equal(await offline.locator('strong').first().innerText(), '¥1,248,000')
      await offline.screenshot({ path: 'test-results/offline.png', fullPage: true })
      await offline.close()
      for (const width of [1920, 1366, 1280, 390]) {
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
  await group('品类', '鞋')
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
