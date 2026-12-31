import {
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

type Column = Pick<Field, 'name' | 'role' | 'agg' | 'unit'> & { many: boolean }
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
    return { name: c.name, role: c.role, agg: c.agg, unit: str(c.unit, 12), many: bool(c.many) }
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
): Layout {
  return validate({
    version: 1,
    title,
    columns: fields.map((f) => ({
      name: f.name,
      role: f.role,
      agg: f.agg,
      unit: f.unit,
      many: f.role === 'id' && f.unique < count - f.missing,
    })),
    views,
    date,
    period,
  })
}
export function prepare(template: Layout, headers: string[], rows: string[][]) {
  const t = validate(template)
  checkSize(rows.length, headers.length)
  const missing = t.columns.filter((c) => !headers.includes(c.name))
  if (missing.length)
    throw Error(
      '缺少模板字段：' +
        missing.map((f) => f.name).join('、') +
        '。请核对列名和单位，或作为新数据导入。',
    )
  const names = t.columns.map((c) => c.name)
  const extra = headers.filter((h) => !names.includes(h))
  if (
    new Set(headers).size !== headers.length ||
    headers.some((n) => !n) ||
    rows.some((r) => r.length !== headers.length)
  )
    throw Error('新文件的表头或行宽不一致。')
  names.push(...extra)
  const map = names.map((n) => headers.indexOf(n))
  const sorted = rows.map((r) => map.map((i) => r[i]))
  const auto = profile(names, sorted)
  const overrides: Record<number, { role: Role; agg: Agg }> = {}
  const notes: string[] = []
  if (extra.length) notes.push('新增列不参与原看板计算：' + extra.join('、'))
  for (const f of auto.fields) {
    const c = t.columns[f.i]
    if (!c) {
      overrides[f.i] = { role: 'text', agg: 'none' }
      continue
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
