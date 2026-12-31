export const roles = {
  date: '日期',
  category: '分类',
  id: '标识符',
  amount: '金额',
  quantity: '数量',
  number: '数值',
  ratio: '比例',
  text: '文本',
}
export const aggs = {
  none: '不汇总',
  rows: '记录数',
  count: '非空计数',
  distinct: '去重计数',
  sum: '求和',
  avg: '平均值',
  median: '中位数',
  min: '最小值',
  max: '最大值',
}
export type Role = keyof typeof roles
export type Agg = keyof typeof aggs
export type Field = {
  i: number
  name: string
  sourceName?: string
  role: Role
  agg: Agg
  missing: number
  bad: number
  unique: number
  values: string[]
  why: string
  unit: string
  warning: string
  stats?: ReturnType<typeof summarize>
  range?: string
}
export type Data = { rows: string[][]; fields: Field[]; duplicates: number }
export type Filters = {
  date: number
  start: string
  end: string
  groups: Record<number, string[]>
  period: 'auto' | 'day' | 'month' | 'year'
}
export const blank = (): Filters => ({ date: -1, start: '', end: '', groups: {}, period: 'auto' })
export const numeric = (r: Role) => ['amount', 'quantity', 'number', 'ratio'].includes(r)
export const choices = (role: Role): Agg[] =>
  [
    'none',
    'count',
    'distinct',
    ...(numeric(role) ? [...(role === 'ratio' ? [] : ['sum']), 'avg', 'median', 'min', 'max'] : []),
  ] as Agg[]
export const orderId = (s: string) =>
  /订单(编号|号|id|编码|号码|键)|order[ _-]?(id|no|key|number)/i.test(s)
const customer = (s: string) => /客户|用户|会员|user|member|customer/i.test(s)
const digits = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i
export function numberOf(s: string) {
  const t = s
    .trim()
    .replace(/^[¥￥$€£]\s*/, '')
    .replace(/[%％]$/, '')
    .trim()
  if (!digits.test(t)) return NaN
  const n = Number(t.replaceAll(',', '')) / (/[%％]$/.test(s.trim()) ? 100 : 1)
  return Number.isFinite(n) ? n : NaN
}
export function dateOf(s: string) {
  const match = s
    .trim()
    .replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    .match(
      /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/,
    )
  if (!match) return ''
  const [, y, m, d] = match
  const date = new Date(Date.UTC(+y, +m - 1, +d))
  return +y >= 1000 && date.getUTCMonth() === +m - 1 && date.getUTCDate() === +d
    ? date.toISOString().slice(0, 10)
    : ''
}
function summarize(ns: number[]) {
  if (!ns.length) return
  ns.sort((a, b) => a - b)
  const quantile = (p: number) => {
    const k = (ns.length - 1) * p,
      i = Math.floor(k),
      w = k - i
    return ns[i] * (1 - w) + ns[Math.ceil(k)] * w
  }
  const q1 = quantile(0.25),
    q3 = quantile(0.75),
    margin = 1.5 * (q3 - q1)
  const mean = ns.reduce((a, b) => a + b, 0) / ns.length
  const sd = Math.sqrt(ns.reduce((a, b) => a + (b - mean) ** 2, 0) / ns.length)
  return {
    min: ns[0],
    q1,
    median: quantile(0.5),
    q3,
    max: ns[ns.length - 1],
    mean,
    sd,
    outliers: ns.filter((x) => x < q1 - margin || x > q3 + margin).length,
  }
}
export function checkSize(n: number, width: number) {
  if (n > 200000 || width > 200 || n * width > 1000000)
    throw Error('预览版限制为 20 万行、200 列、100 万个单元格。请拆分后重试。')
}
export function profile(
  names: string[],
  rows: string[][],
  overrides: Record<number, { role: Role; agg: Agg }> = {},
): Data {
  if (!names.length || !rows.length) throw Error('没有数据行，请选择包含表头和明细的工作表。')
  if (names.some((n) => !n.trim()) || new Set(names).size !== names.length)
    throw Error('首行有空白或重复列名，请整理成一行唯一表头。')
  checkSize(rows.length, names.length)
  if (rows.some((r) => r.length !== names.length))
    throw Error('数据列数与表头不一致，请检查分隔符、引号或缺失列。')
  const fields = names.map((name, i): Field => {
    const vals = rows.map((r) => r[i].trim()).filter(Boolean),
      set = new Set(vals),
      n = vals.length
    const parsed = vals.map(numberOf).filter(Number.isFinite),
      nums = parsed.length
    let first = '',
      last = '',
      dates = 0
    for (const v of vals) {
      const d = dateOf(v)
      if (!d) continue
      dates++
      if (!first || first > d) first = d
      if (last < d) last = d
    }
    const ratio =
      /比例|占比|百分|折扣|利率|率$|rate|percent|ratio|%/i.test(name) ||
      vals.some((s) => /[%％]$/.test(s))
    const code =
      orderId(name) ||
      /(?:^|[_ -])id$|key$|item[ _-]?no$|code$|sku$|phone|zip|postal|编号|单号|编码|代码|手机|电话|邮编|号码|证件|学号|序号|(?:用户|客户|会员|customer|user|member)id$/i.test(
        name,
      ) ||
      /[a-z]Id$|ID$/.test(name)
    const money =
      /金额|实付|销售额|营收|收入|支出|成交额|价格|单价|销售总额|amount|revenue|price|sales|spend|cost/i.test(
        name,
      )
    const quantity = /件数|数量|销量|quantity|qty|units/i.test(name)
    const dateName = /日期|时间|年月日|date|time|_at$/i.test(name)
    let role: Role = 'text',
      why = '未发现可靠的汇总方式',
      agg: Agg = 'none'
    if (!n) why = '整列为空'
    else if (code) {
      role = 'id'
      why = '列名符合编号或联系方式特征'
    } else if (dates / n >= 0.85 && (dateName || vals.some((s) => /[-/.年]/.test(s)))) {
      role = 'date'
      why = '可识别的年月日格式'
    } else if (vals.some((s) => /^0\d+$|^\d{15,}$/.test(s))) {
      role = 'id'
      why = '含前导零或长数字，保留原始文本'
    } else if (nums / n >= 0.85) {
      if (ratio) {
        role = 'ratio'
        why = '比例不可直接求和'
      } else if (money) {
        role = 'amount'
        why = '金额列名与数值格式匹配'
        agg = 'sum'
      } else if (quantity) {
        role = 'quantity'
        why = '数量字段'
        agg = 'sum'
      } else if (
        /等级|层级|评分档|分组|是否|状态|level|flag|status|group|year|年份/i.test(name) ||
        vals.every((s) => /^[01]$/.test(s))
      ) {
        role = 'category'
        why = '离散编码或标记'
      } else {
        role = 'number'
        why = '数值可解析，默认展示中位数'
        agg = 'median'
      }
    } else if (set.size <= 50 && (set.size < n || n <= 15) && !vals.some((s) => s.length > 38)) {
      role = 'category'
      why = '短文本，类别数较少'
    }
    if (role === 'id' && (orderId(name) || customer(name)) && !/phone|电话|手机|邮箱/i.test(name))
      agg = 'distinct'
    if (overrides[i]) {
      ;({ role, agg } = overrides[i])
      why = '已手动配置'
    }
    const symbols = new Set(
      vals.map((s) => s.match(/^[¥￥$€£]/)?.[0].replace('￥', '¥')).filter(Boolean),
    )
    const unit =
      role === 'amount'
        ? symbols.size === 1
          ? [...symbols][0]!
          : /元|人民币|CNY/i.test(name)
            ? '¥'
            : ''
        : ''
    const bad = role === 'date' ? n - dates : numeric(role) ? n - nums : 0
    let warning = ''
    if (numeric(role) && bad) warning = bad + ' 个非空值无法解析，汇总将忽略这些值'
    if (role === 'date' && bad) warning = bad + ' 个日期无效，趋势图将忽略这些值'
    if (role === 'amount' && symbols.size > 1) {
      warning = '检测到多种货币，请统一币种后重新导入'
      agg = 'none'
    }
    if (
      /单价|均价|库存|余额|累计|price|balance|stock|snapshot/i.test(name) &&
      agg === 'sum' &&
      !overrides[i]
    ) {
      agg = 'none'
      warning = '可能是单价或快照，请确认汇总方式'
    }
    if (role === 'ratio' && n) {
      const ambiguous = vals.some(
        (s) => Number.isFinite(numberOf(s)) && Math.abs(numberOf(s)) > 1 && !/[%％]$/.test(s),
      )
      warning = [
        warning,
        ambiguous
          ? '未带百分号的数值按原值读取，15 表示 1,500%，请核对单位'
          : '比例默认不汇总，均值只表示逐行平均',
      ]
        .filter(Boolean)
        .join('。')
    }
    return {
      i,
      name,
      role,
      agg,
      missing: rows.length - n,
      bad,
      unique: set.size,
      values: role === 'category' && set.size <= 60 ? [...set].sort() : [],
      why,
      warning,
      unit,
      range: role === 'date' && first ? first + ' 至 ' + last : undefined,
      stats: numeric(role) ? summarize(parsed) : undefined,
    }
  })
  const key = fields.find((f) => f.role === 'id' && orderId(f.name))
  if (key && key.unique < rows.length - key.missing) {
    for (const f of fields.filter((f) => f.role === 'amount' && f.agg === 'sum')) {
      const seen = new Set<string>()
      const repeat = rows.some((r) => {
        const k = r[key.i].trim(),
          v = numberOf(r[f.i])
        if (!k || !Number.isFinite(v)) return false
        const token = JSON.stringify([k, v])
        if (seen.has(token)) return true
        seen.add(token)
        return false
      })
      if ((repeat || /订单总|整单|订单金额|order.?total/i.test(f.name)) && !overrides[f.i]) {
        f.agg = 'none'
        f.warning = '同单金额可能重复。确认是明细金额后才可按行求和，整单金额请先按订单整理。'
      }
    }
  }
  return { fields, rows, duplicates: rows.length - new Set(rows.map((r) => JSON.stringify(r))).size }
}
export type Metric = {
  name: string
  field: number
  agg: Agg
  value: number | null
  unit: string
  valid: number
  reason: string
  ratio: boolean
}
export function aggregate(rows: string[][], f: Field | undefined, agg: Agg): number | null {
  if (!f || agg === 'rows') return rows.length
  const v = rows.map((r) => r[f.i].trim()).filter(Boolean)
  if (agg === 'count') return v.length
  if (agg === 'distinct') return new Set(v).size
  const ns = v.map(numberOf).filter(Number.isFinite)
  if (!ns.length || agg === 'none') return null
  if (agg === 'median') {
    ns.sort((a, b) => a - b)
    return (ns[Math.floor(ns.length / 2)] + ns[Math.floor((ns.length - 1) / 2)]) / 2
  }
  if (agg === 'min' || agg === 'max')
    return ns.reduce((a, b) => (agg === 'min' ? Math.min(a, b) : Math.max(a, b)))
  const cents = f.role === 'amount' && ns.every((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6)
  const sum = ns.reduce((a, b) => a + (cents ? Math.round(b * 100) : b), 0)
  if (!Number.isFinite(sum) || Math.abs(sum) > Number.MAX_SAFE_INTEGER) return null
  return sum / (cents ? 100 : 1) / (agg === 'avg' ? ns.length : 1)
}
export type View = {
  id: string
  kind: 'line' | 'column' | 'bar' | 'ring' | 'hist'
  field: number
  measure: number
  title: string
  top: number
  wide: boolean
  tall: boolean
}
export const kinds = { line: '折线图', column: '柱状图', bar: '条形图', ring: '环形图', hist: '直方图' }
export const view = (id: string, kind: View['kind'], field: number, measure: number): View => ({
  id,
  kind,
  field,
  measure,
  title: '',
  top: 8,
  wide: false,
  tall: false,
})
export type Chart = {
  kind: View['kind']
  title: string
  why: string
  labels: string[]
  values: (number | null)[]
  unit: string
  ratio: boolean
  field: number
  keys?: string[]
  colors?: number[]
}
export function metricName(f?: Field) {
  if (!f) return '记录数'
  if (f.role === 'id' && f.agg === 'distinct' && orderId(f.name)) return '订单数'
  if (f.role === 'id' && f.agg === 'distinct' && customer(f.name)) return '客户数'
  return (
    f.name.replace(/（元）$/, '') +
    (f.agg === 'sum' && f.role === 'amount' ? '' : f.agg === 'sum' ? '合计' : ' · ' + aggs[f.agg])
  )
}
export function canRing(f?: Field) {
  return !f || f.agg === 'count' || (f.agg === 'sum' && f.role !== 'ratio')
}
function drawChart(spec: View, rows: string[][], fields: Field[], q: Filters): Chart {
  const dimension = fields[spec.field],
    measure = fields[spec.measure]
  const agg = measure?.agg ?? 'rows'
  const label = metricName(measure)
  const counting = agg === 'distinct' || agg === 'count' || agg === 'rows'
  const base = {
    kind: spec.kind,
    field: spec.field,
    unit: counting ? '' : measure.unit,
    ratio: !counting && measure.role === 'ratio',
  }
  const empty = (why: string): Chart => ({
    ...base,
    title: spec.title || dimension.name + ' · ' + kinds[spec.kind],
    why,
    labels: [],
    values: [],
  })
  const grouped = (f: Field, key: (s: string) => string | null) => {
    const map = new Map<string, string[][]>()
    for (const r of rows) {
      const k = key(r[f.i].trim())
      if (k === null) continue
      if (!map.has(k)) map.set(k, [])
      map.get(k)!.push(r)
    }
    return [...map]
      .map(([k, list]) => ({ k, v: aggregate(list, measure, agg) }))
      .filter((p) => p.v !== null)
  }
  if (spec.kind === 'hist') {
    const vs = rows.map((r) => numberOf(r[measure.i])).filter(Number.isFinite)
    if (vs.length >= 4) {
      const lo = vs.reduce((a, b) => Math.min(a, b)),
        hi = vs.reduce((a, b) => Math.max(a, b)),
        bins = Math.min(10, Math.ceil(Math.sqrt(vs.length))),
        step = (hi - lo) / bins
      if (step > 0) {
        const counts = Array<number>(bins).fill(0)
        vs.forEach((v) => counts[Math.min(bins - 1, Math.floor((v - lo) / step))]++)
        const label = (v: number) => String(+v.toPrecision(5))
        return {
          ...base,
          unit: '',
          ratio: false,
          field: measure.i,
          kind: 'hist',
          title: spec.title || measure.name + '分布',
          why: vs.length + ' 个有效值 · 等宽分组，末组包含右端点',
          labels: counts.map((_, i) => label(lo + i * step) + ' – ' + label(lo + (i + 1) * step)),
          values: counts,
        }
      }
    }
    return empty('当前有效值太少或数值相同，无法分箱')
  }

  if (dimension.role === 'date') {
    const date = dimension
    const days = [...new Set(rows.map((r) => dateOf(r[date.i])).filter(Boolean))].sort()
    const months = new Set(days.map((d) => d.slice(0, 7))).size
    const size =
      q.period === 'year' || (q.period === 'auto' && months > 36)
        ? 4
        : q.period === 'month' || (q.period === 'auto' && (months >= 3 || days.length > 45))
          ? 7
          : 10
    const points = grouped(date, (s) => dateOf(s).slice(0, size) || null).sort((a, b) =>
      a.k.localeCompare(b.k),
    )
    if (points.length >= 1 && points.length <= 2000) {
      const byKey = new Map(points.map((p) => [p.k, p.v]))
      const labels: string[] = [],
        time = new Date(points[0].k)
      while (labels.length <= 2000 && time.toISOString().slice(0, size) <= points.at(-1)!.k) {
        labels.push(time.toISOString().slice(0, size))
        if (size === 4) time.setUTCFullYear(time.getUTCFullYear() + 1)
        else if (size === 7) time.setUTCMonth(time.getUTCMonth() + 1)
        else time.setUTCDate(time.getUTCDate() + 1)
      }
      if (labels.length <= 2000)
        return {
          ...base,
          kind: spec.kind,
          field: date.i,
          title: spec.title || label + '趋势',
          why: label + ' · ' + date.name + '有 ' + points.length + ' 个有效时段，缺期留空',
          labels,
          values: labels.map((k) => byKey.get(k) ?? null),
        }
    }
    return empty('时段过多或没有有效日期，请调整时间粒度或筛选范围')
  }

  const list = grouped(dimension, (s) => s).sort((a, b) => b.v! - a.v!)
  if (!list.length) return empty('当前没有有效汇总值')
  const requested = spec.kind === 'ring'
  // A partial ranking must never be turned into a composition.
  const ring =
    requested &&
    canRing(measure) &&
    list.length <= 5 &&
    list.length >= 2 &&
    list.some((p) => p.v! > 0) &&
    (agg !== 'sum' || rows.every((r) => !r[spec.measure].trim() || numberOf(r[spec.measure]) >= 0))
  const part = ring ? list : list.slice(0, spec.top)
  const kind = ring ? 'ring' : requested ? 'bar' : spec.kind
  const why =
    label +
    ' · ' +
    list.length +
    ' 个类别' +
    (requested && !ring
      ? '，当前不适合构成图，已切换为排名'
      : part.length < list.length
        ? '，仅显示前 ' + part.length + ' 项'
        : '')
  return {
    ...base,
    kind,
    title: spec.title || dimension.name + (ring ? '构成' : '排名'),
    why,
    keys: part.map((p) => p.k),
    colors: part.map((p) => (p.k ? dimension.values.indexOf(p.k) : dimension.values.length)),
    labels: part.map((p) => p.k || '（空白）'),
    values: part.map((p) => p.v),
  }
}
export function analyze(data: Data, q: Filters, views?: View[]) {
  const { fields } = data,
    dates = fields.filter((f) => f.role === 'date' && data.rows.length - f.missing > f.bad)
  const date = dates.find((f) => f.i === q.date) ?? dates[0]
  const cats = fields.filter((f) => f.role === 'category' && f.values.length >= 2)
  const rows = data.rows.filter((r) => {
    if (date && (q.start || q.end)) {
      const d = dateOf(r[date.i])
      if (!d || (q.start && d < q.start) || (q.end && d > q.end)) return false
    }
    return cats.every((f) => !q.groups[f.i]?.length || q.groups[f.i].includes(r[f.i].trim()))
  })
  const order = fields.find((f) => f.role === 'id' && orderId(f.name) && f.agg === 'distinct')
  const client = fields.find((f) => f.role === 'id' && customer(f.name) && f.agg === 'distinct')
  const amount = fields.find((f) => f.role === 'amount' && f.agg === 'sum')
  const cards: Metric[] = []
  function add(f?: Field) {
    if (f && cards.some((c) => c.field === f.i)) return
    const agg = f?.agg ?? 'rows',
      count = agg === 'count' || agg === 'distinct'
    const name = metricName(f)
    const reason =
      f && f === order
        ? '一笔订单可能包含多条明细，同一订单号只计一次。'
        : f && f === client
          ? '同一客户在当前筛选范围内只计一次。'
          : (f?.why ?? '统计筛选后的所有记录，保留重复行。')
    cards.push({
      name,
      field: f?.i ?? -1,
      agg,
      reason,
      unit: count ? '' : (f?.unit ?? ''),
      ratio: !count && f?.role === 'ratio',
      value: aggregate(rows, f, agg),
      valid: f
        ? rows.filter((r) => r[f.i].trim() && (count || Number.isFinite(numberOf(r[f.i])))).length
        : rows.length,
    })
  }
  for (const f of [amount, order, client]) if (f) add(f)
  const n = cards.find((c) => c.field === order?.i)?.value
  if (
    amount &&
    order &&
    n &&
    cards[0].value != null &&
    /销售额|实付|成交额|sales|revenue/i.test(amount.name) &&
    rows.every((r) => r[order.i].trim() && Number.isFinite(numberOf(r[amount.i])))
  ) {
    cards.push({
      field: -2,
      agg: 'avg',
      unit: amount.unit,
      ratio: false,
      value: cards[0].value / n,
      valid: rows.length,
      name: '客单价',
      reason: amount.name + '合计 ÷ 去重订单数。筛选后仅计入匹配的商品明细。',
    })
  }
  for (const f of fields) if (f.agg !== 'none' && cards.length < 4) add(f)
  if (!cards.length || (cards.length === 1 && cards[0].agg !== 'count')) add()
  const main = cards[0]
  const specs: View[] = views ?? []
  if (!views) {
    if (date && date.unique >= 2) specs.push(view('time', 'line', date.i, main.field))
    for (const [idx, f] of cats.slice(0, 2).entries()) {
      const ring =
        idx === 1 &&
        f.unique + Number(f.missing > 0) <= 5 &&
        canRing(fields[main.field]) &&
        main.value! > 0 &&
        (main.agg !== 'sum' || rows.every((r) => numberOf(r[main.field]) >= 0))
      specs.push(view('cat' + idx, ring ? 'ring' : 'bar', f.i, main.field))
    }
    const measure = fields.find((f) => numeric(f.role) && f.unique >= 4 && !f.warning)
    if (measure && specs.length < 3) specs.push(view('hist', 'hist', measure.i, measure.i))
  }
  const charts = specs.map((spec) => drawChart(spec, rows, fields, q))
  if (!views) {
    for (let i = charts.length - 1; i >= 0; i--) {
      if (charts[i].labels.length < 2) {
        charts.splice(i, 1)
        specs.splice(i, 1)
      }
    }
    if (specs.length % 2 === 1) specs[0].wide = true
  }
  const examples: Record<number, string[]> = {}
  for (const card of cards) {
    if (card.agg !== 'distinct' || card.field < 0 || !orderId(fields[card.field].name)) continue
    const keys = rows.map((r) => r[card.field].trim()).filter(Boolean)
    const seen = new Set<string>()
    const repeat = keys.find((k) => seen.has(k) || !seen.add(k))
    if (repeat) {
      const other = keys.find((k) => k !== repeat)
      examples[card.field] = other ? [repeat, repeat, other] : [repeat, repeat]
    }
  }
  return {
    cards,
    charts,
    specs,
    examples,
    total: rows.length,
    date: date?.i ?? -1,
    dates: dates.map((d) => d.i),
    cats: cats.map((c) => c.i),
  }
}
export type Board = ReturnType<typeof analyze>
