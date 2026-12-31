// Values remain in the source scale. No FX conversion or rescaling occurs.
const currencies = [
  { code: 'CNY', symbol: '¥', label: '元', pattern: /人民币|rmb|cny|[¥￥]/i },
  { code: 'USD', symbol: '$', label: '美元', pattern: /美元|美金|usd|\$/i },
  { code: 'EUR', symbol: '€', label: '欧元', pattern: /欧元|eur|€/i },
  { code: 'GBP', symbol: '£', label: '英镑', pattern: /英镑|gbp|£/i },
  { code: 'HKD', symbol: 'HK$', label: '港元', pattern: /港元|港币|hkd|hk\$/i },
  { code: 'JPY', symbol: 'JPY ', label: '日元', pattern: /日元|jpy/i },
]
export function headerUnit(name: string) {
  const key = name.replace(/hk\$/gi, 'HKD')
  const matches = currencies.filter((c) => c.pattern.test(key))
  const currency =
    matches[0] ??
    (/(?:^|[（(\s_]|[百千万亿]|金额|实付|收入|销售额)元(?:$|[）)\s/])/i.test(key)
      ? currencies[0]
      : undefined)
  const scale =
    key.match(/[百千万亿](?=元|美元|人民币|港元|欧元|日元|英镑|USD|CNY|RMB|EUR|GBP|HKD|JPY)/i)?.[0] ?? ''
  const minor = /(?:cents?$|[（(]分[）)])/i.test(key)
  return { currency, scale, minor, ambiguous: matches.length > 1 }
}
export function unitHint(name: string) {
  const { currency, scale, minor, ambiguous } = headerUnit(name)
  return [currency?.code ?? '', scale, minor, ambiguous].join('/')
}
export function amountUnit(name: string, symbols: Set<string>) {
  const { currency, scale, ambiguous } = headerUnit(name)
  const observed = symbols.values().next().value
  const expected = currency?.symbol
  const compatible =
    (observed === '¥' && currency?.code === 'JPY') || (observed === '$' && currency?.code === 'HKD')
  const conflict =
    ambiguous ||
    symbols.size > 1 ||
    Boolean(observed && expected && observed !== expected && !compatible)
  const unit = conflict ? '' : scale && currency ? scale + currency.label : (expected ?? observed ?? '')
  return { unit, conflict }
}
export function formatValue(
  value: number | null,
  m: { unit: string; ratio: boolean },
  digits = 2,
  compact = false,
) {
  if (value === null || !Number.isFinite(value)) return '—'
  const suffix = /^[百千万亿]/.test(m.unit)
  const text = value.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    notation: compact && !suffix && Math.abs(value) >= 10000 ? 'compact' : 'standard',
    style: m.ratio ? 'percent' : 'decimal',
  })
  return suffix ? text + m.unit : m.unit + text
}
