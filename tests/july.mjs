import * as XLSX from 'xlsx'
// A deterministic replacement file for the sales demo. No external data.
export function july() {
  const workbook = XLSX.utils.book_new()
  const rows = [['品类', '地区', '商品实付（元）', '订单编号', '客户编号', '订单日期', '渠道']]
  for (let i = 0; i < 310; i++) {
    const date = '2026-07-' + String(1 + Math.floor(i / 10)).padStart(2, '0')
    const region = ['华东', '华南', '华北', '西部'][i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3]
    const tail = ['J' + (1001 + i), 'C' + (1001 + (i % 240)), date, i % 2 ? '线上' : '门店']
    const total = 100 + (i % 10) * 10 + Math.floor(i / 10)
    const split = i % 5 === 0
    rows.push([['数码', '服饰', '家居'][i % 3], region, total - (split ? 30 : 0), ...tail])
    if (split) rows.push([['服饰', '家居', '数码'][i % 3], region, 30, ...tail])
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [10, 10, 19, 15, 15, 16, 12].map((wch) => ({ wch }))
  sheet['!autofilter'] = { ref: sheet['!ref'] }
  XLSX.utils.book_append_sheet(workbook, sheet, '七月销售明细（合成）')
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })
}
export function august() {
  const workbook = XLSX.utils.book_new()
  const rows = [['订单编号', '下单日期', '客户编号', '区域', '品类', '实收金额（元）', '原价（万元）']]
  for (let i = 0; i < 620; i++) {
    const date = '2026-08-' + String(1 + Math.floor(i / 20)).padStart(2, '0')
    const region = ['华东', '华南', '华北', '西部'][i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3]
    const base = ['A' + (1001 + i), date, 'C' + (1001 + (i % 475)), region]
    const total = 120 + (i % 20) * 4 + Math.floor(i / 20) * 2
    const add = i % 4 === 0 ? 30 : 0
    rows.push([...base, ['数码', '服饰', '家居'][i % 3], total - add, (total - add + 5) / 10000])
    if (add) rows.push([...base, ['服饰', '家居', '数码'][i % 3], add, (add + 5) / 10000])
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [14, 16, 15, 10, 10, 18, 18].map((wch) => ({ wch }))
  sheet['!autofilter'] = { ref: sheet['!ref'] }
  XLSX.utils.book_append_sheet(workbook, sheet, '八月销售明细（合成）')
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })
}
export function september() {
  const wb = XLSX.utils.book_new()
  const rows = [['区域', '客户编号', '实收金额（元）', '订单编号', '下单日期', '品类', '原价（万元）']]
  for (let i = 0; i < 600; i++) {
    const day = Math.floor(i / 20)
    const date = '2026-09-' + String(day + 1).padStart(2, '0')
    const region = ['华东', '华南', '华北', '西部'][i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3]
    const total = 110 + (i % 20) * 4 + day * 4
    const add = i % 5 === 0 ? 30 : 0
    const push = (amount, k) =>
      rows.push([
        region,
        'C' + (1001 + (i % 500)),
        amount,
        'S' + (1001 + i),
        date,
        ['数码', '服饰', '家居'][k % 3],
        (amount + 5) / 10000,
      ])
    push(total - add, i)
    if (add) push(add, i + 1)
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [10, 16, 21, 15, 16, 10, 19].map((wch) => ({ wch }))
  sheet['!autofilter'] = { ref: sheet['!ref'] }
  XLSX.utils.book_append_sheet(wb, sheet, '九月销售明细（合成）')
  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' })
}
