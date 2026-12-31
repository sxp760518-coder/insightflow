import { it, expect } from 'vitest'
import { profile, analyze, blank, checkSize } from '../src/engine'
import { capture, validate, prepare, matchPlan } from '../src/templates'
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
it('跳过非必要列后重排时间字段、度量和图表，映射源列名不泄露到模板', () => {
  const d = profile(
    ['备注', ...headers],
    rows.map((r) => ['', ...r]),
  )
  const b = analyze(d, blank())
  const t = capture('换表测试', d.fields, 2, b.specs, b.date, 'month')
  const incoming = ['单据号', '日期', '省份', '实收金额']
  const plan = matchPlan(t, incoming)
  expect(plan.missing.map((m) => m.required)).toEqual([false, true, true, true])
  const next = prepare(t, incoming, rows, { 1: '单据号', 3: '省份', 4: '实收金额' })
  expect(next.q.date).toBe(1)
  expect(next.names).toEqual(headers)
  expect(next.data.fields[3].sourceName).toBe('实收金额')
  const rebuilt = analyze(next.data, next.q, next.views)
  expect(rebuilt.cards.map((c) => c.value)).toEqual([38, 2, 19])
  expect(rebuilt.charts.find((c) => c.field === 2)?.values).toEqual([23, 15])
  expect(
    JSON.stringify(capture('新月报', next.data.fields, 2, next.views, next.q.date, next.q.period)),
  ).not.toContain('实收金额')
})
it('禁止重复映射、挪用同名列、选择不存在的来源或重复表头', () => {
  const incoming = ['编号', '日期', '区域', '销售额']
  for (const from of ['日期', '编号', '错误列']) {
    expect(() => prepare(template, incoming, rows, { 0: '编号', 2: from })).toThrow(/已被使用/)
  }
  expect(() => matchPlan(template, ['日期', '日期'])).toThrow(/重复/)
})
it('改名不能绕过金额单位、编号和比例检查', () => {
  const d = profile(['商品实付（元）'], [['12'], ['13']])
  const t = capture('收款', d.fields, 2, [], -1, 'auto')
  for (const h of ['实收（万元）', '实收（分）', '实收（美元）', '实收（亿元）']) {
    expect(() => prepare(t, [h], d.rows, { 0: h })).toThrow(/单位/)
  }
  const valid = prepare(t, ['收款（元）'], d.rows, { 0: '收款（元）' })
  expect(analyze(valid.data, valid.q, valid.views).cards[0].value).toBe(25)
  for (const h of ['转化率', '客户编号', '数量']) {
    expect(() => prepare(template, [...headers.slice(0, 3), h], rows, { 3: h })).toThrow(/无法套用/)
  }
})
it('记录数图表的度量标记不随删列而改变', () => {
  const d = profile(
    ['注释', '渠道'],
    [
      ['', '线上'],
      ['', '线下'],
    ],
  )
  const b = analyze(d, blank())
  const t = capture('数量', d.fields, 2, b.specs, -1, 'auto')
  const next = prepare(t, ['渠道'], [['线上'], ['线下']])
  expect(next.views[0]).toMatchObject({ field: 0, measure: -1 })
  expect(next.q.date).toBe(-1)
  expect(next.notes.join()).toMatch(/跳过/)
})
it('别名需显式选择，旧模板仍可读，预选只占用无冲突的来源', () => {
  const aliases = [['单据号'], ['下单日期'], ['区域', '片区'], ['实收金额']]
  const t = capture('带别名的月报', old.fields, 2, board.specs, board.date, 'month', aliases)
  const incoming = ['单据号', '下单日期', '区域', '实收金额']
  const recovered = validate(JSON.parse(JSON.stringify(t)))
  const plan = matchPlan(recovered, incoming)
  expect(plan.missing.map((m) => m.suggested)).toEqual(incoming)
  expect(matchPlan(template, incoming).missing.every((m) => !m.suggested)).toBe(true)
  const links = Object.fromEntries(plan.missing.map((m) => [m.i, m.suggested]))
  const next = prepare(t, incoming, rows, links)
  expect(next.data.fields[2].aliases).toEqual(['区域', '片区'])
  expect(analyze(next.data, next.q, next.views).cards[0].value).toBe(38)
  expect(
    JSON.stringify(capture('无别名', next.data.fields, 2, next.views, next.q.date, 'month')),
  ).not.toContain('单据号')
})
it('同名优先，多个别名同时出现不预选，两个目标认领同一列不预选', () => {
  const t = capture('冲突', old.fields, 2, board.specs, board.date, 'month', [
    ['编号'],
    [],
    ['编号', '区域', '片区'],
  ])
  const multiple = matchPlan(t, ['订单号', '日期', '区域', '片区', '销售额'])
  expect(multiple.missing[0]).toMatchObject({ conflict: true, suggested: '' })
  const shared = matchPlan(t, ['编号', '日期', '销售额'])
  expect(shared.missing.every((m) => m.conflict && !m.suggested)).toBe(true)
  const exact = prepare(
    t,
    [...headers, '区域'],
    rows.map((r) => [...r, '额外列']),
  )
  expect(exact.notes.join()).toMatch(/沿用同名列/)
  expect(exact.data.fields[2].sourceName).toBeUndefined()
  expect(exact.data.fields[4].agg).toBe('none')
})
it('别名预选后同样拦截币种变化及比例格式', () => {
  const t = capture('核对', old.fields, 2, board.specs, board.date, 'month', [[], [], [], ['实收']])
  const h = [...headers.slice(0, 3), '实收']
  const links = { 3: matchPlan(t, h).missing[0].suggested }
  for (const v of ['$20', '25%']) {
    expect(() =>
      prepare(
        t,
        h,
        rows.map((r) => [...r.slice(0, 3), v]),
        links,
      ),
    ).toThrow()
  }
})
it('导入时拒绝畸形、空白、重复、自指或超长别名', () => {
  for (const aliases of [
    '区域',
    ['  '],
    ['区域', '区域 '],
    ['地区'],
    [{}],
    ['a'.repeat(513)],
    Array.from({ length: 21 }, (_, i) => String(i)),
  ]) {
    const dirty = JSON.parse(JSON.stringify(template))
    dirty.columns[2].aliases = aliases
    expect(() => validate(dirty)).toThrow()
  }
})
