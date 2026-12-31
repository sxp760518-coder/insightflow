import { aggs, type Chart, type Board } from './engine'
function download(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}
function picture(i: number, c: Chart) {
  const plot = document.querySelectorAll<HTMLElement>('.charts .graph')[i].querySelector('canvas')
  if (!plot) return ''
  const canvas = document.createElement('canvas')
  const scale = plot.width / plot.clientWidth
  canvas.width = plot.width + 40 * scale
  canvas.height = plot.height + 98 * scale
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#152a3a'
  ctx.font = 'bold 18px "Microsoft YaHei", sans-serif'
  ctx.fillText(c.title, 20, 32, plot.clientWidth)
  ctx.fillStyle = '#54697c'
  ctx.font = '13px "Microsoft YaHei", sans-serif'
  ctx.fillText(c.why, 20, 58, plot.clientWidth)
  ctx.drawImage(plot, 20, 76, plot.clientWidth, plot.clientHeight)
  return canvas.toDataURL('image/png')
}
export function saveChart(i: number, c: Chart) {
  const png = picture(i, c)
  if (png) download(png, 'InsightFlow-' + (i + 1) + '.png')
}
export const escapeText = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const fmt = (v: number | null, m: { unit: string; ratio: boolean }) =>
  v === null
    ? '—'
    : m.unit +
      v.toLocaleString('zh-CN', { maximumFractionDigits: 4, style: m.ratio ? 'percent' : 'decimal' })
export function saveReport(board: Board, scope: string, demoName: string) {
  const e = escapeText
  const cards = board.cards
    .map(
      (m) =>
        '<div><span>' +
        e(m.name) +
        '</span><strong>' +
        e(fmt(m.value, m)) +
        '</strong><small>' +
        e(m.field === -2 ? '实付合计 ÷ 去重订单数' : aggs[m.agg]) +
        ' · ' +
        m.valid.toLocaleString('zh-CN') +
        ' 行有效</small></div>',
    )
    .join('')
  const charts = board.charts
    .map((c, i) => {
      const image = c.labels.length
        ? document.querySelectorAll('.charts .graph')[i].querySelector('canvas')?.toDataURL('image/png')
        : ''
      if (c.labels.length && !image) throw Error('图表尚未加载完成，请稍后再试。')
      const table = c.labels
        .map((label, j) => '<tr><td>' + e(label) + '</td><td>' + e(fmt(c.values[j], c)) + '</td></tr>')
        .join('')
      return (
        '<article class="' +
        (board.specs[i].wide ? 'wide' : '') +
        '"><h2>' +
        e(c.title) +
        '</h2><small>' +
        e(c.why) +
        '</small>' +
        (image ? '<img alt="' + e(c.title) + '" src="' + image + '">' : '') +
        (table ? '<details><summary>查看汇总数据</summary><table>' + table + '</table></details>' : '') +
        '</article>'
      )
    })
    .join('')
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>InsightFlow · 分析报告</title>
 <style>body{font:15px/1.6 system-ui,sans-serif;color:#172938;background:#f4f7f9;max-width:1050px;margin:3em auto;padding:0 4%;overflow-wrap:anywhere}
 b,summary{color:#00796c}h1{margin:.2em 0}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
 article,section div{background:white;padding:20px;border-radius:12px;break-inside:avoid}main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:18px}article{min-width:0}.wide,article:only-child{grid-column:1/-1}h2{margin:0;font-size:18px}@media(max-width:760px){main{grid-template-columns:1fr}}
 strong{display:block;font-size:25px}small{color:#506379}img{display:block;max-width:100%;margin:14px auto 12px}
 summary{cursor:pointer}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #dde6ea;padding:5px}td+td{text-align:right}</style>
 <b>InsightFlow</b><h1>${demoName ? e(demoName) + ' · 合成数据' : '数据分析报告'}</h1><p>${e(scope)} · ${board.total.toLocaleString('zh-CN')} 行 · ${new Date().toLocaleDateString('zh-CN')} 导出</p>
 <section>${cards}</section><main>${charts}</main></html>`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  download(url, 'InsightFlow-report.html')
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
