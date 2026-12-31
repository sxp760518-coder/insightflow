import { formatValue, unitHint } from '../src/units'
import { it, expect } from 'vitest'
import { profile, analyze, blank, aggregate, choices, dateOf, numberOf } from '../src/engine'
const demo = profile(
  ['订单号', '品类', '商品实付', '订单金额'],
  [
    ['A', '鞋', '60', '100'],
    ['A', '包', '40', '100'],
    ['B', '鞋', '100', '100'],
  ],
)
it('区分整单金额与明细金额，按订单号去重', () => {
  expect(demo.fields[3].agg).toBe('none')
  expect(analyze(demo, blank()).cards.map((c) => c.value)).toEqual([200, 2, 100])
  expect(analyze(demo, { ...blank(), groups: { 1: ['鞋'] } }).cards.map((c) => c.value)).toEqual([
    160, 2, 80,
  ])
})
it('保留相同记录，区分空值和零', () => {
  const d = profile(['销售额'], [['0'], ['0'], [''], ['0.1'], ['0.2']])
  expect(d.duplicates).toBe(1)
  expect(aggregate(d.rows, d.fields[0], 'sum')).toBe(0.3)
  expect(aggregate(d.rows, d.fields[0], 'count')).toBe(4)
  expect(aggregate([['']], d.fields[0], 'sum')).toBeNull()
})
it('不对电话、邮编、比例求和', () => {
  const d = profile(['电话', '邮编', '折扣率'], [['13800000000', '00123', '5%']])
  expect(d.fields.map((f) => f.role)).toEqual(['id', 'id', 'ratio'])
  expect(choices('ratio')).not.toContain('sum')
  expect(numberOf('5%')).toBe(0.05)
})
it('日期校验和缺期留空', () => {
  expect(dateOf('2026-02-29')).toBe('')
  expect(dateOf('2026-12')).toBe('')
  expect(dateOf('20260212')).toBe('2026-02-12')
  expect(dateOf('2024年02月29日')).toBe('2024-02-29')
  const d = profile(
    ['date', 'sales'],
    [
      ['2026-01-01', '20'],
      ['2026-03-01', '40'],
    ],
  )
  expect(analyze(d, { ...blank(), period: 'month' }).charts[0].values).toEqual([20, null, 40])
  expect(analyze(d, { ...blank(), end: '2025-12-31' }).total).toBe(0)
})
it('多个到期事件可能来自同一会员', () => {
  const d = profile(['Member ID'], [['001'], ['001'], ['002']])
  expect(analyze(d, blank()).cards.map((c) => c.value)).toEqual([2, 3])
  expect(analyze(d, blank()).charts).toEqual([])
})
it('负值不出构成图，高基数编号不出排名图', () => {
  const d = profile(
    ['Order ID', '地区', '商品', '销售额'],
    Array.from({ length: 100 }, (_, i) => ['O' + i, 'R' + (i % 2), 'C' + (i % 3), String(i - 1)]),
  )
  const b = analyze(d, blank())
  expect(b.charts.some((c) => c.field === 0 || c.kind === 'ring')).toBe(false)
})
it('不同币种不可合计', () => {
  expect(profile(['金额'], [['¥10'], ['$3']]).fields[0].agg).toBe('none')
})
it('数值与空白的聚合语义', () => {
  const d = profile(['测量值'], [['1'], ['3'], ['3'], ['6'], ['']])
  expect(
    (['count', 'distinct', 'avg', 'median', 'min', 'max'] as const).map((a) =>
      aggregate(d.rows, d.fields[0], a),
    ),
  ).toEqual([4, 3, 3.25, 3, 1, 6])
})
it('同字段并集，跨字段交集，重算去重与均价', () => {
  const d = profile(
    ['订单号', '地区', '品类', '销售额'],
    [
      ['A', '华东', '鞋', '60'],
      ['A', '华东', '包', '40'],
      ['B', '华南', '鞋', '100'],
      ['C', '华北', '鞋', '200'],
    ],
  )
  const all = analyze(d, blank())
  const selected = analyze(d, { ...blank(), groups: { 1: ['华东', '华南'], 2: ['鞋'] } }, all.specs)
  expect(selected.cards.map((m) => m.value)).toEqual([160, 2, 80])
  expect(selected.charts[1].kind).toBe('bar')
  expect(selected.charts[1].values).toEqual([160])
  expect(selected.specs).toEqual(all.specs)
  const both = analyze(d, { ...blank(), groups: { 1: ['华东', '华南'] } }, all.specs)
  expect(both.cards.map((m) => m.value)).toEqual([200, 2, 100])
})
it('排名截断仅影响图表，去重统计无法强制切换成占比', () => {
  const d = profile(
    ['订单号', '品类', '销售额'],
    [
      ['A', '鞋', '20'],
      ['A', '包', '40'],
      ['B', '鞋', '100'],
    ],
  )
  const spec = analyze(d, blank()).specs[0]
  const b = analyze(d, blank(), [{ ...spec, top: 1, title: '第一名' }])
  expect(b.cards[0].value).toBe(160)
  expect(b.charts[0].values).toEqual([120])
  expect(b.charts[0].title).toBe('第一名')
  expect(analyze(d, blank(), [{ ...spec, measure: 0, kind: 'ring' }]).charts[0].kind).toBe('bar')
})
it('选空白类不等于清除筛选，修改布局不因空结果消失', () => {
  const d = profile(
    ['地区', '销售额'],
    [
      ['A', '1'],
      ['', '2'],
      ['B', '3'],
    ],
  )
  const specs = analyze(d, blank()).specs
  expect(analyze(d, { ...blank(), groups: { 0: [''] } }, specs).cards[0].value).toBe(2)
  expect(analyze(d, { ...blank(), groups: { 0: ['C'] } }, specs).specs).toEqual(specs)
  expect(analyze(d, blank(), []).charts).toEqual([])
})
it('记录数说明不会误用订单或客户的去重口径', () => {
  const d = profile(['地区'], [['华东'], ['华东']])
  const [card] = analyze(d, blank()).cards
  expect(card.value).toBe(2)
  expect(card.reason).toMatch(/保留重复行/)
})
it('币种和数量级独立识别，金额展示不偷偷换算', () => {
  for (const [header, text] of [
    ['元', '¥12'],
    ['人民币', '¥12'],
    ['美元', '$12'],
    ['USD', '$12'],
    ['欧元', '€12'],
    ['日元', 'JPY 12'],
    ['港元', 'HK$12'],
    ['英镑', '£12'],
    ['万元', '12万元'],
    ['万美元', '12万美元'],
  ]) {
    const d = profile(['销售额（' + header + '）'], [['12']])
    const m = analyze(d, blank()).cards[0]
    expect(formatValue(m.value, m)).toBe(text)
  }
  expect(unitHint('实收金额（元）')).toBe(unitHint('实付（CNY）'))
  expect(unitHint('实收金额（万元）')).not.toBe(unitHint('实付（元）'))
  expect(unitHint('销售额（美元）')).not.toBe(unitHint('实收（元）'))
})
it('表头与单元格币种冲突时抑制汇总和描述统计', () => {
  for (const [name, v] of [
    ['销售额（元）', '$10'],
    ['销售额（美元）', '¥20'],
    ['销售额 USD / EUR', '20'],
  ]) {
    const f = profile([name], [[v]], { 0: { role: 'amount', agg: 'sum' } }).fields[0]
    expect(f.agg).toBe('none')
    expect(f.warning).toMatch(/货币/)
    expect(f.stats).toBeUndefined()
  }
})
