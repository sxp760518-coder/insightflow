import { unitHint } from './units'
import {
  aggs,
  blank,
  checkSize,
  choices,
  kinds,
  numeric,
  orderId,
  profile,
  roles,
  type Agg,
  type Field,
  type Filters,
  type Role,
  type View,
} from './engine'

type Column = Pick<Field, 'name' | 'role' | 'agg' | 'unit'> & { many: boolean; aliases?: string[] }
export type Layout = {
  version: 1
  title: string
  columns: Column[]
  views: View[]
  date: number
  period: Filters['period']
}
export const storageKey = 'insightflow:layouts:1'
const fail = (): never => {
  throw Error('模板格式不正确或版本不兼容，请重新导出。')
}
const str = (v: unknown, len: number) => (typeof v === 'string' && v.length <= len ? v : fail())
const bool = (v: unknown) => (typeof v === 'boolean' ? v : fail())

// Rebuild from an allowlist, including for files exported by another browser.
export function validate(t: Layout): Layout {
  if (
    !t ||
    t.version !== 1 ||
    !Array.isArray(t.columns) ||
    !Array.isArray(t.views) ||
    !t.columns.length ||
    t.columns.length > 200 ||
    t.views.length > 12 ||
    !['auto', 'year', 'month', 'day'].includes(t.period)
  )
    fail()
  const title = str(t.title, 60).trim()
  if (!title) fail()
  const columns = t.columns.map((c) => {
    if (
      !c ||
      typeof c.role !== 'string' ||
      !Object.hasOwn(roles, c.role) ||
      !choices(c.role).includes(c.agg) ||
      !str(c.name, 512).trim()
    )
      fail()
    const clean: Column = {
      name: c.name,
      role: c.role,
      agg: c.agg,
      unit: str(c.unit, 12),
      many: bool(c.many),
    }
    if (c.aliases !== undefined) {
      if (!Array.isArray(c.aliases) || c.aliases.length > 20) fail()
      const aliases = c.aliases.map((a) => str(a, 512).trim())
      if (aliases.some((a) => !a || a === c.name) || new Set(aliases).size !== aliases.length) fail()
      if (aliases.length) clean.aliases = aliases
    }
    return clean
  })
  if (new Set(columns.map((c) => c.name)).size !== columns.length) fail()
  const at = (i: number) => (Number.isInteger(i) && columns[i] ? columns[i] : fail())
  if (t.date !== -1 && at(t.date).role !== 'date') fail()
  const views = t.views.map((v, i) => {
    if (
      !v ||
      typeof v.kind !== 'string' ||
      !Object.hasOwn(kinds, v.kind) ||
      ![3, 5, 8, 10, 15].includes(v.top)
    )
      fail()
    const role = at(v.field).role
    if (v.kind === 'hist') {
      if (!numeric(role) || v.measure !== v.field) fail()
    } else {
      if (v.measure !== -1 && at(v.measure).agg === 'none') fail()
      if (
        role === 'date' ? !['column', 'line'].includes(v.kind) : role !== 'category' || v.kind === 'line'
      )
        fail()
    }
    return {
      id: 'view' + i,
      field: v.field,
      measure: v.measure,
      title: str(v.title, 50),
      kind: v.kind,
      top: v.top,
      wide: bool(v.wide),
      tall: bool(v.tall),
    }
  })
  return { version: 1, title, columns, views, date: t.date, period: t.period }
}
export function capture(
  title: string,
  fields: Field[],
  count: number,
  views: View[],
  date: number,
  period: Filters['period'],
  selected: string[][] = [],
): Layout {
  return validate({
    version: 1,
    title,
    columns: fields.map((f) => ({
      name: f.name,
      role: f.role,
      agg: f.agg,
      unit: f.unit,
      aliases: selected[f.i],
      many: f.role === 'id' && f.unique < count - f.missing,
    })),
    views,
    date,
    period,
  })
}
// Exact matches are reserved. Only unmatched headers can be assigned by hand.
export type MatchPlan = ReturnType<typeof matchPlan>
export function matchPlan(template: Layout, headers: string[]) {
  const t = validate(template)
  if (!headers.length || headers.some((h) => !h.trim()) || new Set(headers).size !== headers.length)
    throw Error('首行有空白或重复列名，请先整理表头。')
  const available = headers.filter((h) => !t.columns.some((c) => c.name === h))
  const missing = t.columns.flatMap((c, i) => {
    if (headers.includes(c.name)) return []
    const uses: string[] = []
    if (c.agg !== 'none') uses.push(aggs[c.agg])
    if (orderId(c.name)) uses.push('核对订单粒度')
    if (t.date === i) uses.push('时间筛选')
    const charts = t.views.filter((v) => v.field === i || v.measure === i).length
    if (charts) uses.push(charts + ' 张图表')
    const candidates = (c.aliases ?? []).filter((a) => available.includes(a))
    return [{ i, name: c.name, uses, required: uses.length > 0, candidates }]
  })
  // Do not assign an ambiguous source even when iterating in a different column order.
  const claims = new Map<string, number>()
  for (const m of missing) for (const a of m.candidates) claims.set(a, (claims.get(a) ?? 0) + 1)
  return {
    missing: missing.map((m) => {
      const [alias] = m.candidates
      const suggested = m.candidates.length === 1 && claims.get(alias) === 1 ? alias : ''
      return { ...m, suggested, conflict: m.candidates.length > 0 && !suggested }
    }),
    available,
    matched: t.columns.length - missing.length,
  }
}

export type Connections = Record<number, string>
function align(template: Layout, headers: string[], links: Connections) {
  const t = validate(template)
  const { missing, available } = matchPlan(t, headers)
  const sources = t.columns.map((c) => c.name)
  const notes: string[] = []
  for (const c of t.columns) {
    if (!headers.includes(c.name)) continue
    const also = c.aliases?.filter((a) => headers.includes(a)) ?? []
    if (also.length)
      notes.push(
        '「' + c.name + '」与别名「' + also.join('、') + '」同时出现，沿用同名列「' + c.name + '」。',
      )
  }
  const omitted = new Set<number>()
  for (const m of missing) {
    const from = links[m.i]
    if (!from) {
      if (m.required) throw Error('缺少模板字段「' + m.name + '」，请指定对应列。')
      omitted.add(m.i)
      notes.push('已跳过未用于汇总或图表的字段：' + m.name)
      continue
    }
    const k = available.indexOf(from)
    if (k === -1) throw Error('新列不存在或已被使用，请检查字段匹配。')
    available.splice(k, 1)
    const c = t.columns[m.i]
    if (c.role === 'amount' && unitHint(c.name) !== unitHint(from))
      throw Error('「' + from + '」与「' + c.name + '」的金额单位标记不一致。请先核对并统一单位。')
    sources[m.i] = from
    notes.push('新表「' + from + '」沿用「' + m.name + '」的口径。')
  }
  const keep = t.columns.map((_, i) => i).filter((i) => !omitted.has(i))
  if (!keep.length) throw Error('没有匹配的模板字段，请重新选择。')
  const index = (i: number) => (i === -1 ? -1 : keep.indexOf(i))
  const columns = keep.map((i) => t.columns[i])
  const views = t.views.map((v) => ({ ...v, field: index(v.field), measure: index(v.measure) }))
  const layout = validate({ ...t, columns, views, date: index(t.date) })
  const actual = [...keep.map((i) => sources[i]), ...available]
  const names = [...columns.map((c) => c.name), ...available]
  return { layout, actual, names, extra: available, notes }
}
export function prepare(template: Layout, headers: string[], rows: string[][], links: Connections = {}) {
  checkSize(rows.length, headers.length)
  const { layout: t, actual, names, extra, notes } = align(template, headers, links)
  if (rows.some((r) => r.length !== headers.length)) throw Error('新文件的行宽与表头不一致。')
  const map = actual.map((n) => headers.indexOf(n))
  const sorted = map.every((n, i) => n === i) ? rows : rows.map((r) => map.map((i) => r[i]))
  const auto = profile(names, sorted)
  const overrides: Record<number, { role: Role; agg: Agg }> = {}
  if (extra.length) notes.push('新增列不参与原看板计算：' + extra.join('、'))
  for (const f of auto.fields) {
    const c = t.columns[f.i]
    if (!c) {
      overrides[f.i] = { role: 'text', agg: 'none' }
      continue
    }
    if (actual[f.i] !== c.name && numeric(c.role)) {
      const raw = profile(
        [actual[f.i]],
        sorted.map((row) => [row[f.i]]),
      ).fields[0]
      if (
        (['ratio', 'id', 'date'].includes(raw.role) && raw.role !== c.role) ||
        (raw.role === 'quantity' && c.role === 'amount') ||
        (raw.role === 'amount' && c.role === 'quantity')
      )
        throw Error(
          '「' + actual[f.i] + '」识别为' + roles[raw.role] + '，无法套用「' + c.name + '」的口径。',
        )
      if (raw.warning && c.agg === 'sum') notes.push(actual[f.i] + '：' + raw.warning)
    }
    if (
      c.agg === 'sum' &&
      (f.role === 'ratio' ||
        f.role === 'id' ||
        f.role === 'date' ||
        (f.role === 'category' && c.role !== 'number'))
    )
      throw Error(c.name + ' 的新格式不适合沿用求和，请单独导入检查。')
    if (c.role === 'amount' && f.role === 'amount' && f.unit !== c.unit)
      throw Error(c.name + ' 的金额单位已变化，无法直接复用。')
    if (c.role === 'id' && orderId(c.name)) {
      const repeated = f.unique < rows.length - f.missing
      if (c.many !== repeated)
        notes.push(
          c.name +
            ' 从' +
            (c.many ? '一单多行变为每单一行' : '每单一行变为一单多行') +
            '，请确认金额是否记录在明细层。',
        )
      if (f.missing) notes.push(c.name + ' 缺失 ' + f.missing + ' 行，请核对去重数。')
    }
    if (f.role !== c.role)
      notes.push(c.name + ' 识别为' + roles[f.role] + '，模板按' + roles[c.role] + '处理。')
    if (f.warning && (c.agg === 'sum' || c.role === 'ratio')) notes.push(c.name + '：' + f.warning)
    if (f.role !== c.role || f.agg !== c.agg) overrides[f.i] = { role: c.role, agg: c.agg }
  }
  const data = Object.keys(overrides).length ? profile(names, sorted, overrides) : auto
  for (const f of data.fields.slice(0, t.columns.length)) {
    const c = t.columns[f.i]
    if (actual[f.i] !== c.name) f.sourceName = actual[f.i]
    const history = new Set(c.aliases ?? [])
    if (f.sourceName && f.sourceName.length <= 512) history.add(f.sourceName)
    if (history.size) f.aliases = Array.from(history).slice(-20)
    if (c.agg !== f.agg || c.unit !== f.unit)
      throw Error(c.name + ' 的聚合方式或货币不兼容，请先统一单位。')
    if ((numeric(f.role) || f.role === 'date') && f.missing + f.bad >= rows.length)
      throw Error(f.name + ' 没有可解析的值。请先检查数据格式。')
    if (c.agg === 'sum' && f.missing) notes.push(f.name + ' 有 ' + f.missing + ' 个空值，不参与求和。')
    if (f.bad) notes.push(f.name + ' 有 ' + f.bad + ' 个无效值。')
    if (f.role === 'category' && t.views.some((v) => v.field === f.i) && !f.values.length)
      throw Error(f.name + ' 类别过多或没有可用分类，请单独导入。')
  }
  return {
    data,
    names,
    overrides,
    notes,
    views: t.views,
    q: { ...blank(), date: t.date, period: t.period },
  }
}
export function readLibrary(): Layout[] {
  const data = JSON.parse(localStorage.getItem(storageKey) || '[]')
  if (!Array.isArray(data)) fail()
  return data.map(validate)
}
export function writeLibrary(list: Layout[]) {
  localStorage.setItem(storageKey, JSON.stringify(list.map(validate)))
}
export function backup(t: Layout) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(validate(t), null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'InsightFlow-' + t.title.replace(/[\\/:*?"<>|]/g, '-') + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
