<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { init, use, type ECharts } from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { Chart } from './engine'
use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])
const p = defineProps<{ chart: Chart }>()
const emit = defineEmits<{ pick: [key: string] }>()
const el = ref<HTMLElement>()
let instance: ECharts, observer: ResizeObserver
const colors = ['#068778', '#5b87df', '#f6b449', '#906cd3', '#63bace']
function draw() {
  const { kind, labels, values, unit, ratio } = p.chart
  const horizontalLabels = kind === 'column'
  const bar = kind === 'bar',
    line = kind === 'line',
    ring = kind === 'ring'
  const fmt = (v: number) =>
    v == null
      ? '—'
      : unit +
        new Intl.NumberFormat('zh-CN', {
          maximumFractionDigits: 2,
          notation: Math.abs(v) >= 10000 ? 'compact' : 'standard',
          style: ratio ? 'percent' : 'decimal',
        }).format(v)
  const category = {
    type: 'category',
    data: labels,
    inverse: bar,
    boundaryGap: !line || labels.length <= 12,
    axisTick: { show: false },
    axisLine: { show: false },
    axisLabel: {
      width: bar ? 84 : 94,
      overflow: 'truncate',
      hideOverlap: true,
      color: '#586979',
      formatter: (s: string) => (s.length === 10 && line ? s.slice(5) : s),
    },
  }
  const value = {
    type: 'value',
    splitNumber: 4,
    axisLabel: { formatter: fmt, color: '#768493' },
    splitLine: { lineStyle: { type: 'dashed', color: '#e0e8ec' } },
  }
  instance.setOption(
    {
      animation: false,
      color: colors,
      textStyle: { fontFamily: '"Segoe UI","Microsoft YaHei",sans-serif' },
      tooltip: {
        trigger: ring ? 'item' : 'axis',
        renderMode: 'richText',
        confine: true,
        valueFormatter: (v: number) => fmt(v),
      },
      ...(ring
        ? {
            legend: {
              orient: 'vertical',
              right: '5%',
              top: 'middle',
              icon: 'circle',
              itemGap: 14,
              formatter: (s: string) =>
                s +
                '   ' +
                (
                  (100 * values[labels.indexOf(s)]!) /
                  values.reduce<number>((a, b) => a + (b ?? 0), 0)
                ).toFixed(1) +
                '%',
              textStyle: { width: 130, overflow: 'truncate' },
              selectedMode: false,
            },
          }
        : {
            grid: { left: 10, right: bar ? 83 : 32, bottom: 10, top: line ? 25 : 8 },
            xAxis: bar ? { ...value, show: false } : category,
            yAxis: bar ? category : value,
          }),
      series: [
        ring
          ? {
              type: 'pie',
              center: ['29%', '50%'],
              radius: ['51%', '82%'],
              label: { show: false },
              itemStyle: { borderColor: '#fff', borderWidth: 2 },
              data: labels.map((name, i) => ({
                name,
                value: values[i],
                itemStyle: { color: colors[(p.chart.colors?.[i] ?? i) % colors.length] },
              })),
            }
          : {
              type: line ? 'line' : 'bar',
              data: values,
              cursor: p.chart.keys ? 'pointer' : 'default',
              barMaxWidth: 20,
              barCategoryGap: kind === 'hist' ? '4%' : '40%',
              symbolSize: 7,
              showSymbol: labels.length <= 18,
              lineStyle: { width: 2.7 },
              itemStyle: { color: colors[0], borderRadius: bar ? [0, 3, 3, 0] : [3, 3, 0, 0] },
              label: {
                show: bar || ((line || horizontalLabels) && labels.length <= 8),
                position: bar ? 'right' : 'top',
                formatter: (v: { value: number }) => fmt(v.value),
                color: '#22334a',
              },
            },
      ],
    },
    true,
  )
}
onMounted(() => {
  instance = init(el.value!, undefined, {
    devicePixelRatio: Math.min(2, Math.max(window.devicePixelRatio, 1.5)),
  })
  instance.on('click', ({ dataIndex }) => {
    const key = p.chart.keys?.[dataIndex]
    if (key !== undefined) emit('pick', key)
  })
  observer = new ResizeObserver(() => instance.resize())
  observer.observe(el.value!)
  draw()
})
watch(() => p.chart, draw)
onBeforeUnmount(() => {
  observer?.disconnect()
  instance?.dispose()
})
</script>
<template>
  <div
    ref="el"
    class="plot"
    :class="{ interactive: chart.keys }"
    role="img"
    :aria-label="chart.title + '，' + chart.why"
  ></div>
</template>
