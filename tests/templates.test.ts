import { it, expect } from 'vitest'
import { profile, analyze, blank, checkSize } from '../src/engine'
import { capture, validate, prepare } from '../src/templates'
const headers = ['订单号', '日期', '地区', '销售额']
const rows = [
  ['SO-001', '2026-01-01', '华南', '¥15'],
  ['SO-002', '2026-01-02', '华北', '¥23'],
]
const old = profile(headers, rows)
const board = analyze(old, blank())
const template = capture('月报', old.fields, 2, board.specs, board.date, 'month')
it('模板只保留配置，清空筛选，按列名重新映射', () => {
  const source = { ...template, rows, groups: { 2: ['华南'] } }
  const t = validate(source)
  expect(JSON.stringify(t)).not.toMatch(/华南|SO-001|2026-01/)
  const next = prepare(
    t,
    ['渠道', ...headers.slice().reverse()],
    rows.map((r) => ['新品', ...r.slice().reverse()]),
  )
  expect(next.notes.join('')).toMatch(/新增列/)
  expect(next.q).toEqual({ ...blank(), period: 'month', date: 1 })
  expect(next.data.fields.at(-1)?.role).toBe('text')
  expect(analyze(next.data, next.q, next.views).cards.map((m) => m.value)).toEqual([38, 2, 19])
})
it('字段缺失、金额单位变化、比例替代金额时中止', () => {
  expect(() => prepare(template, headers.slice(1), rows)).toThrow(/缺少/)
  for (const amount of ['$12', '20%', '无']) {
    expect(() =>
      prepare(
        template,
        headers,
        rows.map((r) => [...r.slice(0, 3), amount]),
      ),
    ).toThrow()
  }
})
it('同单重复金额和粒度变化进入复核提示', () => {
  const p = prepare(template, headers, [...rows, rows[0]])
  expect(p.notes.join()).toMatch(/一单多行/)
  expect(p.notes.join()).toMatch(/同单金额/)
  expect(p.data.duplicates).toBe(1)
})
it('拒绝非法字段索引、聚合和图表类型', () => {
  for (const x of [
    { date: 9 },
    { columns: [{ ...template.columns[0], agg: 'sum' }] },
    { views: [{ ...template.views[0], field: -1 }] },
    { views: [{ ...template.views[0], kind: 'constructor' }] },
  ]) {
    expect(() => validate({ ...template, ...x } as typeof template)).toThrow()
  }
})
it('四分位数、总体标准差和离群值只统计有效值', () => {
  const d = profile(
    ['温度'],
    ['0', '1', '2', '3', '20', '', '无'].map((n) => [n]),
    { 0: { role: 'number', agg: 'median' } },
  )
  expect(d.fields[0].stats).toMatchObject({
    min: 0,
    max: 20,
    q1: 1,
    median: 2,
    q3: 3,
    mean: 5.2,
    outliers: 1,
  })
  expect(d.fields[0].stats?.sd).toBeCloseTo(Math.sqrt(55.76))
  expect(d.rows.length).toBe(7)
  expect(profile(['比例'], [['15'], ['3%']]).fields[0].warning).toMatch(/原值/)
})
it('有效日期重复时仍能筛选，单元格与行列限制独立生效', () => {
  const d = profile(['日期'], [...Array(8).fill(['2026-01-01']), ['未知']])
  expect(analyze(d, { ...blank(), start: '2026-01-01' }).total).toBe(8)
  checkSize(200000, 5)
  expect(() => checkSize(200001, 1)).toThrow()
  expect(() => checkSize(200000, 6)).toThrow()
  expect(() => checkSize(10, 201)).toThrow()
})
