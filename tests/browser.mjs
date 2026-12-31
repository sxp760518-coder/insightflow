import { july, august, september } from './july.mjs'
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import * as XLSX from 'xlsx'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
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
      .locator('.home [type=file]')
      .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    await wait()
  }
  if (process.env.PORTABLE) {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL('dist/InsightFlow.html').href)
  } else await page.goto('http://127.0.0.1:4196/')
  await snap('home')
  await page.setViewportSize({ width: 390, height: 800 })
  await snap('phone-home')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await btn('使用指南')
  await page.getByText('为什么三行明细只有两笔订单？').waitFor()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1148, height: 596 })
  await snap('compact-home')
  assert(
    await page.locator('.footer').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  await btn('使用指南')
  await snap('guide')
  await btn('查看订单去重示例')
  await page.locator('aside').waitFor()
  assert.match(await page.locator('aside').innerText(), /8,000/)
  await btn('关闭')
  await home()
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const type of ['销售经营', '用户行为', '设备测量']) {
    await btn(type)
    await page.locator('canvas').first().waitFor()
    if (type === '销售经营') {
      await snap('board')
      await page.setViewportSize({ width: 1148, height: 596 })
      await snap('compact')
      const last = await page.locator('.graph').last().boundingBox()
      assert(last.y + last.height <= 596)
      await page.setViewportSize({ width: 1440, height: 900 })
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
      const monthly = july()
      await writeFile('test-results/july.xlsx', monthly)
      await btn('换数据')
      await page.locator('.layouts input[type=file]').setInputFiles({
        name: '合成销售明细-七月.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: monthly,
      })
      await page.getByText(/新增列不参与/).waitFor()
      await snap('july-review')
      await btn('确认并应用')
      assert.deepEqual(await page.locator('.metrics strong').allInnerTexts(), [
        '¥49,600',
        '310',
        '240',
        '¥160',
      ])
      await group('地区', '华东')
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '124')
      const next = august()
      await writeFile('test-results/august.xlsx', next)
      await btn('换数据')
      await page.locator('.layouts input[type=file]').setInputFiles({
        name: '合成销售明细-八月.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: next,
      })
      const review = page.getByRole('button', { name: '复核数据', exact: true })
      await review.waitFor()
      assert(await review.isDisabled())
      const map = (key) => page.getByLabel(key + '对应列', { exact: true })
      await map('订单日期').selectOption('下单日期')
      assert(await map('地区').locator('option[value="下单日期"]').isDisabled())
      await map('地区').selectOption('区域')
      await map('商品实付（元）').selectOption('原价（万元）')
      await review.click()
      await page.getByRole('alert').filter({ hasText: '单位标记不一致' }).waitFor()
      await map('商品实付（元）').selectOption('实收金额（元）')
      await page.setViewportSize({ width: 1148, height: 596 })
      const fits = async () =>
        assert(
          await page
            .locator('dialog.layouts')
            .evaluate(
              (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
            ),
        )
      await fits()
      await page.screenshot({ path: 'test-results/mapping.png' })
      await review.click()
      await page.getByText(/已跳过未用于/).waitFor()
      await btn('修改匹配')
      assert.equal(await map('商品实付（元）').inputValue(), '实收金额（元）')
      await review.click()
      await page.getByText('复核新数据').waitFor()
      await fits()
      await page.screenshot({ path: 'test-results/august-review.png' })
      await btn('确认并应用')
      assert.deepEqual(await page.locator('.metrics strong').allInnerTexts(), [
        '¥116,560',
        '620',
        '475',
        '¥188',
      ])
      await btn('商品实付')
      assert.match(await page.locator('aside').innerText(), /实收金额（元）/)
      await btn('关闭')
      await group('地区', '华东')
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '248')
      const sep = september()
      await writeFile('test-results/september.xlsx', sep)
      const newMonth = async () => {
        await page.locator('.layouts input[accept=".csv,.xlsx"]').setInputFiles({
          name: '九月销售明细（合成）.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          buffer: sep,
        })
        await page.getByText(/别名预选 3 列/).waitFor()
        assert.equal(await map('地区').inputValue(), '区域')
        assert.equal(await map('订单日期').inputValue(), '下单日期')
        assert.equal(await map('商品实付（元）').inputValue(), '实收金额（元）')
        assert(await review.isEnabled())
      }
      await btn('换数据')
      await newMonth()
      await btn('取消')
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '248')
      await btn('存为模板')
      await page.getByLabel('模板名称').fill('销售月报')
      assert.equal(await page.locator('.alias-options :checked').count(), 0)
      await btn('全部选中')
      assert.equal(await page.locator('.alias-options :checked').count(), 3)
      await page.mouse.move(1, 1)
      await page.screenshot({ path: 'test-results/alias-save.png' })
      await btn('保存到本机')
      const exported = page.waitForEvent('download')
      await page.getByTitle('下载模板').click()
      const json = await readFile(await (await exported).path())
      assert(!/A1001|华东|销售明细-八月/.test(json.toString()))
      assert.equal(JSON.parse(json).columns.flatMap((c) => c.aliases ?? []).length, 3)
      await writeFile('test-results/monthly.json', json)
      await btn('关闭')
      await page.reload()
      await btn('我的模板')
      await btn('销售月报')
      await newMonth()
      await fits()
      await page.screenshot({ path: 'test-results/alias-match.png' })
      await map('地区').selectOption('')
      assert(await review.isDisabled())
      await btn('取消')
      await btn('我的模板')
      await page
        .locator('.layouts input[accept=".json"]')
        .setInputFiles({ name: '月报模板.json', mimeType: 'application/json', buffer: json })
      await newMonth()
      await review.click()
      await btn('确认并应用')
      assert.deepEqual(await page.locator('.metrics strong').allInnerTexts(), [
        '¥123,600',
        '600',
        '500',
        '¥206',
      ])
      await page.locator('.graph canvas').first().waitFor()
      await page.waitForTimeout(300)
      await page.screenshot({ path: 'test-results/sep-board.png' })
      await group('地区', '华东')
      assert.equal(await page.locator('.metrics strong').nth(1).innerText(), '240')
      await home()
      await btn('我的模板')
      page.once('dialog', (dialog) => dialog.accept())
      await page.getByTitle('删除模板').click()
      await btn('关闭')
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
  await btn('统计概览')
  assert.match(await page.locator('table').innerText(), /66.6667/)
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
  await btn('存为模板')
  await page.getByLabel('模板名称').fill('经营月报')
  await btn('保存到本机')
  const saved = page.waitForEvent('download')
  await page.getByTitle('下载模板').click()
  const config = await readFile(await (await saved).path())
  assert(!/鞋|001|订单.csv/.test(config.toString()))
  await btn('关闭')
  const replace = async (text) => {
    await page
      .locator('.layouts input[type=file]')
      .setInputFiles({ name: '下月.csv', mimeType: 'text/csv', buffer: Buffer.from(text) })
  }
  await btn('换数据')
  await replace('订单号,日期\n003,2026-03-01')
  await page.getByText(/缺少模板字段/).waitFor()
  assert(await page.getByRole('button', { name: '复核数据' }).isDisabled())
  await btn('取消')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '160')
  const fresh =
    '日期,品类,商品实付,订单号,订单金额,备注\n2026-03-01,帽,70,003,70,好\n2026-03-02,包,60,004,60,好'
  await btn('换数据')
  await replace(fresh)
  await page.getByText(/一单多行变为每单一行/).waitFor()
  await snap('review')
  await btn('取消')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '160')
  await page.getByLabel('开始日期').fill('2026-03-01')
  await wait()
  await page.getByText('当前筛选没有匹配记录').waitFor()
  await home()
  await page.reload()
  await btn('我的模板')
  await btn('经营月报')
  await replace(fresh)
  await btn('确认并应用')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '130')
  assert.equal(await page.locator('.pills').count(), 0)
  await home()
  await btn('我的模板')
  await page
    .locator('.layouts input[accept=".json"]')
    .setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: config })
  await replace(fresh)
  await btn('确认并应用')
  assert.equal(await page.locator('.metrics strong').first().innerText(), '130')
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
  await upload('currency.csv', Buffer.from('地区,销售额（美元）,成本金额（万元）\n东,15,2\n西,30,4'))
  await btn('生成看板')
  assert.deepEqual(await page.locator('.metrics strong').allInnerTexts(), ['$45', '6万元'])
  await page.locator('canvas').first().waitFor()
  await btn('导出')
  const currencyDownload = page.waitForEvent('download')
  await btn('下载 HTML')
  const currencyReport = await readFile(await (await currencyDownload).path(), 'utf8')
  assert(currencyReport.includes('$45') && currencyReport.includes('6万元'))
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
