import { matchPlan, prepare } from './templates'
import Papa from 'papaparse'
import { checkSize, analyze, profile, blank, type Data, type Role, type Agg } from './engine'
let staged: { names: string[]; raw: string[][] } | undefined
let data: Data,
  names: string[],
  file: File,
  options: Record<number, { role: Role; agg: Agg }> = {}
function sample(id: number) {
  const date = (i: number) => new Date(Date.UTC(2026, 0, 1 + (i % 181))).toISOString().slice(0, 10)
  const list = (n: number, fn: (i: number) => string[]) => Array.from({ length: n }, (_, i) => fn(i))
  if (id === 1)
    return [
      ['用户编号', '访问日期', '渠道', '设备', '停留秒数'],
      ...list(3216, (i) => [
        'U' + ((i * 31) % 914),
        date(Math.floor((i * 181) / 3216)),
        ['自然搜索', '直接访问', '内容推荐', '社交分享', '其他'][(i * 7 + Math.floor(i / 5)) % 5],
        i % 3 ? '手机' : '电脑',
        String(5 + ((i * 79) % 490)),
      ]),
    ]
  if (id === 2)
    return [
      ['采集日期', '站点', '温度 (°C)', '湿度 (%)', '设备编号'],
      ...list(900, (i) => [
        date(Math.floor(i / 5)),
        ['东区', '南区', '北区', '西区', '中区'][i % 5],
        i % 71 ? (16 + 8 * Math.sin(i / 140) + (i % 5)).toFixed(1) : '',
        40 + ((i * 17) % 39) + '%',
        'S-' + (i % 5),
      ]),
    ]
  const result = [['订单日期', '订单编号', '客户编号', '地区', '品类', '商品实付（元）']]
  let i = 0
  // Alternate adjustments leave each month's total unchanged.
  ;[900, 1150, 1025, 1410, 1540, 1975].forEach((n, m) => {
    const goal = [140000, 180000, 160000, 220000, 240000, 308000][m]
    const days = new Date(Date.UTC(2026, m + 1, 0)).getUTCDate()
    for (let j = 0; j < n; j++, i++) {
      const region = ['华东', '华南', '华北', '西部'][
        i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3
      ]
      const day = new Date(Date.UTC(2026, m, 1 + Math.floor((j * days) / n))).toISOString().slice(0, 10)
      const common = [day, 'SO' + (10001 + i), 'C' + (10000 + ((i * 37) % 6240)), region]
      const delta = j === n - 1 && n % 2 ? 0 : (j % 2 ? 1 : -1) * ((Math.floor(j / 2) * 37) % 90)
      const total = Math.floor(goal / n) + Number(j < goal % n) + delta
      const part = (i * 71) % 8000 < 4580 ? Math.floor(total * 0.34) : 0
      const cat = i % 7 < 3 ? 0 : i % 7 < 5 ? 1 : 2
      const categories = ['数码', '服饰', '家居']
      result.push([...common, categories[cat], String(total - part)])
      if (part) result.push([...common, categories[(cat + 1) % 3], String(part)])
    }
  })
  return result
}
async function read(f: File, sheet?: string): Promise<string[][] | null> {
  if (f.size > 15 * 1024 * 1024) throw Error('预览版文件上限 15 MB，请拆分后再导入。')
  if (!f.size) throw Error('文件为空，请重新选择。')
  const b = await f.arrayBuffer()
  if (/\.csv$/i.test(f.name)) {
    let str: string
    try {
      str = new TextDecoder(new Uint8Array(b)[0] === 255 ? 'utf-16le' : 'utf-8', { fatal: true }).decode(
        b,
      )
    } catch {
      str = new TextDecoder('gb18030', { fatal: true }).decode(b)
    }
    if (str.includes('\0')) throw Error('无法识别文本，请另存为 UTF-8 CSV。')
    const result = Papa.parse<string[]>(str, {
      skipEmptyLines: true,
      delimitersToGuess: [',', '\t', ';', '|'],
    })
    if (result.errors.some((e) => e.type !== 'Delimiter'))
      throw Error('CSV 格式异常，请检查引号和分隔符。')
    return result.data
  }
  if (!/\.xlsx$/i.test(f.name) || new DataView(b).getUint16(0) !== 0x504b)
    throw Error('仅支持 CSV 或未加密的 XLSX 文件。')
  const XLSX = await import('xlsx')
  const sheets = XLSX.read(b, { bookSheets: true }).SheetNames
  if (!sheet && sheets.length > 1) {
    postMessage({ sheets })
    return null
  }
  const key = sheet || sheets[0]
  const ws = XLSX.read(b, { sheets: key, cellDates: true, sheetRows: 200002 }).Sheets[key]
  if (!ws?.['!ref']) throw Error('工作表为空。')
  const { s, e } = XLSX.utils.decode_range(ws['!fullref'] || ws['!ref'])
  checkSize(e.r - s.r, e.c - s.c + 1)
  const result: string[][] = []
  for (let r = s.r; r <= e.r; r++) {
    const row: string[] = []
    for (let c = s.c; c <= e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      if (cell?.f && cell.v == null) throw Error('有公式缺少缓存结果，请在 Excel 中重新计算并保存。')
      const v = cell?.v
      row.push(
        cell?.t === 'd'
          ? XLSX.SSF.format('yyyy-mm-dd', v)
          : cell?.t === 'n' && /^0\d+$/.test(cell.w)
            ? cell.w
            : String(v ?? ''),
      )
    }
    if (row.some((v) => v !== '')) result.push(row)
  }
  return result
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.action === 'release') {
      staged = undefined
      return
    }
    if (m.action === 'load' || m.action === 'map') {
      file = m.file ?? file
      const raw =
        m.action === 'map'
          ? staged?.raw
          : m.sample != null
            ? sample(m.sample)
            : await read(file, m.sheet)
      if (!raw) return
      options = {}
      names = m.action === 'map' ? staged!.names : (raw.shift() || []).map((v) => v.trim())
      if (m.template) {
        if (m.action === 'load') {
          checkSize(raw.length, names.length)
          const plan = matchPlan(m.template, names)
          if (plan.missing.length) {
            staged = { names, raw }
            postMessage({ plan })
            return
          }
        }
        const result = prepare(m.template, names, raw, m.links)
        names = result.names
        options = result.overrides
        data = result.data
        m.views = result.views
        m.q = result.q
        m.notes = result.notes
      } else data = profile(names, raw, options)
    } else if (m.action === 'change') {
      options[m.i] = { role: m.role, agg: m.agg }
      const previous = data.fields
      data = profile(names, data.rows, options)
      data.fields.forEach((f) => {
        f.sourceName = previous[f.i].sourceName
        f.aliases = previous[f.i].aliases
      })
    }
    const start = (m.page || 0) * 12
    if (m.action === 'page') {
      postMessage({ preview: data.rows.slice(start, start + 12) })
      return
    }
    const board = analyze(data, m.q || blank(), m.views)
    postMessage({
      board,
      ...(m.template ? { notes: m.notes, q: m.q, defaults: analyze(data, blank()).specs } : {}),
      ...(m.action === 'filter'
        ? {}
        : {
            fields: data.fields,
            count: data.rows.length,
            duplicates: data.duplicates,
            preview: data.rows.slice(0, 12),
          }),
    })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : '无法读取文件，请检查数据格式。' })
  }
}
