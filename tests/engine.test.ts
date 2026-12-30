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
  expect(analyze(demo, { ...blank(), groups: { 1: '鞋' } }).cards.map((c) => c.value)).toEqual([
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
