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
  role: Role
  agg: Agg
  missing: number
  bad: number
  unique: number
  values: string[]
  why: string
  unit: string
  warning: string
}
export type Data = { rows: string[][]; fields: Field[]; duplicates: number }
export type Filters = {
  date: number
  start: string
  end: string
  groups: Record<number, string>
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
export function profile(
  names: string[],
  rows: string[][],
  overrides: Record<number, { role: Role; agg: Agg }> = {},
): Data {
  if (!names.length || !rows.length) throw Error('没有数据行，请选择包含表头和明细的工作表。')
  if (names.some((n) => !n.trim()) || new Set(names).size !== names.length)
    throw Error('首行有空白或重复列名，请整理成一行唯一表头。')
  if (rows.length > 100000 || names.length > 200 || rows.length * names.length > 1000000)
    throw Error('预览版限制为 10 万行、200 列、100 万个单元格。请拆分后重试。')
  if (rows.some((r) => r.length !== names.length))
    throw Error('数据列数与表头不一致，请检查分隔符、引号或缺失列。')
  const fields = names.map((name, i): Field => {
    const vals = rows.map((r) => r[i].trim()).filter(Boolean),
      set = new Set(vals),
      n = vals.length
    const nums = vals.filter((s) => Number.isFinite(numberOf(s))).length
    const dates = vals.filter((s) => dateOf(s)).length
    const ratio =
      /比例|占比|百分|折扣|利率|率$|rate|percent|ratio|%/i.test(name) ||
      vals.some((s) => /[%％]$/.test(s))
    const code =
      orderId(name) ||
      /(?:^|[_ -])id$|key$|code$|sku$|phone|zip|postal|编号|单号|编码|代码|手机|电话|邮编|号码|证件|学号|序号|(?:用户|客户|会员|customer|user|member)id$/i.test(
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
    if (role === 'ratio' && n) warning = '比例默认不汇总，均值只表示逐行平均'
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
export type Chart = {
  kind: 'line' | 'bar' | 'ring' | 'hist'
  title: string
  why: string
  labels: string[]
  values: (number | null)[]
  unit: string
  ratio: boolean
  field: number
}
export function analyze(data: Data, q: Filters) {
  const { fields } = data,
    dates = fields.filter((f) => f.role === 'date' && f.unique > f.bad)
  const date = dates.find((f) => f.i === q.date) ?? dates[0]
  const cats = fields.filter((f) => f.role === 'category' && f.values.length >= 2)
  const rows = data.rows.filter((r) => {
    if (date && (q.start || q.end)) {
      const d = dateOf(r[date.i])
      if (!d || (q.start && d < q.start) || (q.end && d > q.end)) return false
    }
    return cats.every((f) => !q.groups[f.i] || r[f.i].trim() === q.groups[f.i])
  })
  const order = fields.find((f) => f.role === 'id' && orderId(f.name) && f.agg === 'distinct')
  const client = fields.find((f) => f.role === 'id' && customer(f.name) && f.agg === 'distinct')
  const amount = fields.find((f) => f.role === 'amount' && f.agg === 'sum')
  const cards: Metric[] = []
  function add(f?: Field) {
    if (f && cards.some((c) => c.field === f.i)) return
    const agg = f?.agg ?? 'rows',
      count = agg === 'count' || agg === 'distinct'
    const label = f?.name.replace(/（元）$/, '') ?? ''
    const name = !f
      ? '记录数'
      : f === order
        ? '订单数'
        : f === client
          ? '客户数'
          : label +
            (agg === 'sum' && f.role === 'amount' ? '' : agg === 'sum' ? '合计' : ' · ' + aggs[agg])
    const reason =
      f === order
        ? '一笔订单可能包含多条明细，同一订单号只计一次。'
        : f === client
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
  const main = cards[0],
    charts: Chart[] = []
  const grouped = (f: Field, key: (s: string) => string) => {
    const map = new Map<string, string[][]>()
    for (const row of rows) {
      const k = key(row[f.i].trim())
      if (!k) continue
      if (!map.has(k)) map.set(k, [])
      map.get(k)!.push(row)
    }
    return [...map]
      .map(([k, list]) => ({ k, v: aggregate(list, fields[main.field], main.agg) }))
      .filter((p) => p.v !== null)
  }
  const base = { unit: main.unit, ratio: main.ratio }
  if (date && rows.length) {
    const days = [...new Set(rows.map((r) => dateOf(r[date.i])).filter(Boolean))].sort()
    const size =
      q.period === 'auto'
        ? new Set(days.map((d) => d.slice(0, 7))).size > 36
          ? 4
          : days.length > 45
            ? 7
            : 10
        : q.period === 'day'
          ? 10
          : q.period === 'month'
            ? 7
            : 4
    const points = grouped(date, (s) => dateOf(s).slice(0, size)).sort((a, b) => a.k.localeCompare(b.k))
    if (points.length >= 2 && points.length <= 2000) {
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
        charts.push({
          ...base,
          kind: 'line',
          field: date.i,
          title: main.name + '趋势',
          why: date.name + '有 ' + points.length + ' 个有效时段，缺期留空',
          labels,
          values: labels.map((k) => byKey.get(k) ?? null),
        })
    }
  }
  for (const f of cats) {
    if (charts.filter((c) => c.kind !== 'line').length >= 2) break
    const list = grouped(f, (s) => s || '（空白）').sort((a, b) => b.v! - a.v!)
    if (list.length < 2) continue
    const ring =
      charts.some((c) => c.kind === 'bar') &&
      list.length <= 5 &&
      main.value! > 0 &&
      ['sum', 'rows', 'count'].includes(main.agg) &&
      list.every((p) => p.v! >= 0) &&
      (main.agg !== 'sum' || rows.every((r) => numberOf(r[main.field]) >= 0))
    const part = list.slice(0, 8)
    charts.push({
      ...base,
      kind: ring ? 'ring' : 'bar',
      field: f.i,
      title: f.name + (ring ? '构成' : '排名') + (list.length > 8 ? ' · 前 8' : ''),
      why: main.name + ' · ' + list.length + ' 个类别' + (ring ? '，按非负总量计算占比' : ''),
      labels: part.map((p) => p.k),
      values: part.map((p) => p.v),
    })
  }
  const measure = fields.find((f) => numeric(f.role) && f.unique >= 4 && !f.warning)
  if (measure && charts.length < 3) {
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
        charts.push({
          unit: '',
          ratio: false,
          field: measure.i,
          kind: 'hist',
          title: measure.name + '分布',
          why: vs.length + ' 个有效值 · 等宽分组，末组包含右端点',
          labels: counts.map((_, i) => label(lo + i * step) + ' – ' + label(lo + (i + 1) * step)),
          values: counts,
        })
      }
    }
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
    examples,
    total: rows.length,
    date: date?.i ?? -1,
    dates: dates.map((d) => d.i),
    cats: cats.map((c) => c.i),
  }
}
export type Board = ReturnType<typeof analyze>
