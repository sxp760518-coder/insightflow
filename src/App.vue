<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import {
  ShieldCheck,
  ArrowRight,
  ArrowUpFromLine,
  FileSpreadsheet,
  RotateCcw,
  ChevronRight,
  X,
  SlidersHorizontal,
  ChevronLeft,
  TriangleAlert,
  BarChart3,
  Table2,
  Database,
  ShoppingBag,
  Activity,
  Users,
  Info,
} from '@lucide/vue'
import { aggs, roles, blank, choices, type Agg, type Role, type Board, type Field } from './engine'
const Plot = defineAsyncComponent(() => import('./Plot.vue'))
const examples = [
  {
    name: '销售经营',
    desc: '订单、地区与品类',
    icon: ShoppingBag,
    path: 'M0 34L12 30L24 31L36 19L48 24L60 15L72 16L84 6L96 10L108 2',
  },
  {
    name: '用户行为',
    desc: '访问渠道与活跃用户',
    icon: Users,
    path: 'M0 35L12 29L24 20L36 24L48 12L60 25L72 28L84 16L96 21L108 7',
  },
  {
    name: '设备测量',
    desc: '站点、温度与湿度',
    icon: Activity,
    path: 'M0 23L12 15L24 29L36 20L48 22L60 5L72 19L84 27L96 12L108 17',
  },
]
const screen = ref<'home' | 'data' | 'board'>('home'),
  name = ref(''),
  size = ref(''),
  sheet = ref(''),
  demo = ref(false),
  drag = ref(false)
const fields = ref<Field[]>([]),
  preview = ref<string[][]>([]),
  page = ref(0),
  count = ref(0),
  dups = ref(0),
  q = ref(blank())
const board = ref<Board>(),
  selected = ref(-1),
  tab = ref('数据预览'),
  input = ref<HTMLInputElement>(),
  sheets = ref<string[]>([]),
  busy = ref(false),
  error = ref('')
const metric = computed(() => board.value?.cards[selected.value]),
  source = computed(() => fields.value[metric.value?.field ?? -1])
const warnings = computed(() => fields.value.filter((f) => f.warning))
const fmt = (v: number) => v.toLocaleString('zh-CN')
const value = (m: Board['cards'][0]) =>
  m.value === null
    ? '—'
    : m.unit +
      m.value.toLocaleString('zh-CN', {
        maximumFractionDigits: 2,
        style: m.ratio ? 'percent' : 'decimal',
      })
let worker: Worker, timer: number
function clear() {
  clearTimeout(timer)
  busy.value = false
}
function home() {
  worker?.terminate()
  clear()
  screen.value = 'home'
  sheets.value = []
  fields.value = []
  board.value = undefined
  error.value = ''
  preview.value = []
  q.value = blank()
  selected.value = -1
}
function send(msg: object) {
  busy.value = true
  error.value = ''
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    home()
    error.value = '处理超时，请缩小数据范围后重试。'
  }, 45000)
  worker.postMessage(msg)
}
function open(file?: File, sample?: number) {
  if (!file && sample == null) return
  home()
  page.value = 0
  demo.value = sample != null
  sheet.value = ''
  tab.value = '数据预览'
  name.value = file?.name ?? examples[sample!].name + '分析'
  size.value = file ? (file.size / 1024).toFixed(1) + ' KB' : '合成数据'
  worker = new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = () => {
    clear()
    error.value = '加载分析模块失败，请刷新后重试。'
  }
  worker.onmessage = ({ data: m }) => {
    clear()
    if (m.error) {
      error.value = m.error
      return
    }
    if (m.sheets) {
      sheets.value = m.sheets
      return
    }
    if (m.fields) {
      fields.value = m.fields
      count.value = m.count
      dups.value = m.duplicates
      if (screen.value === 'home') screen.value = demo.value ? 'board' : 'data'
    }
    if (m.preview) preview.value = m.preview
    if (m.board) board.value = m.board
  }
  send({ action: 'load', file, sample })
}
function filter() {
  selected.value = -1
  if (q.value.start && q.value.end && q.value.start > q.value.end) {
    ;[q.value.start, q.value.end] = [q.value.end, q.value.start]
  }
  send({ action: 'filter', q: JSON.parse(JSON.stringify(q.value)) })
}
function reset() {
  q.value = blank()
  filter()
}
function paginate(i: number) {
  page.value = i
  send({ action: 'page', page: i })
}
function showData(t = '数据预览') {
  selected.value = -1
  tab.value = t
  screen.value = 'data'
}
function change(f: Field, kind: string, e: Event) {
  const v = (e.target as HTMLSelectElement).value
  const role = kind === 'role' ? (v as Role) : f.role
  const agg =
    kind === 'agg' ? (v as Agg) : role === 'number' ? 'median' : role === 'id' ? 'distinct' : 'none'
  if (
    agg === 'sum' &&
    f.warning &&
    !window.confirm('请确认每一行均为独立、可相加的数值。若整单金额出现在多行中，求和会重复计算。')
  ) {
    ;(e.target as HTMLSelectElement).value = f.agg
    return
  }
  page.value = 0
  q.value = blank()
  send({ action: 'change', i: f.i, role, agg })
}
function pickSheet(s: string) {
  sheet.value = s
  sheets.value = []
  send({ action: 'load', sheet: s })
}
function pickFilter(e: Event, index?: number) {
  const val = (e.target as HTMLSelectElement).value
  if (index === undefined) q.value.date = Number(val)
  else q.value.groups[index] = val
  filter()
}
function drop(e: DragEvent) {
  drag.value = false
  open(e.dataTransfer?.files[0])
}
</script>
<template>
  <header>
    <button class="brand plain" @click="home" title="返回工作空间">
      <svg width="33" height="33" viewBox="0 0 34 34" fill="none" aria-hidden="true">
        <g stroke="currentColor" stroke-width="2.7" stroke-linecap="round">
          <path d="M5 6h7c5 0 8 11 14 11M5 17h22M5 28h7c5 0 8-11 14-11" />
        </g>
        <g fill="currentColor">
          <circle cx="5" cy="6" r="3.3" />
          <circle cx="5" cy="17" r="3.3" />
          <circle cx="5" cy="28" r="3.3" />
          <circle cx="28" cy="17" r="4" />
        </g></svg
      >InsightFlow
    </button>
    <template v-if="screen !== 'home'">
      <button class="crumb plain" @click="home">工作空间</button
      ><ChevronRight class="crumb" :size="15" /><span class="filename" :title="name">{{ name }}</span>
      <nav>
        <button :class="{ active: screen === 'data' }" @click="showData()"><Table2 />数据</button>
        <button :class="{ active: screen === 'board' }" @click="screen = 'board'">
          <BarChart3 />看板
        </button>
      </nav>
    </template>
    <span class="local"><ShieldCheck />本机处理</span>
    <button v-if="screen === 'data'" class="primary" @click="screen = 'board'">
      生成看板 <ArrowRight />
    </button>
    <button v-if="screen === 'board'" @click="showData('字段与口径')">
      <SlidersHorizontal />调整口径
    </button>
  </header>
  <div v-if="error" role="alert" class="alert">
    <TriangleAlert />{{ error
    }}<button class="plain" aria-label="关闭" @click="error = ''"><X /></button>
  </div>
  <main
    v-if="screen === 'home'"
    class="home"
    @dragover.prevent="drag = true"
    @dragleave.self="drag = false"
    @drop.prevent="drop"
  >
    <template v-if="!sheets.length">
      <div class="intro">
        <h1>从一张表格开始分析</h1>
        <p>导入数据，自动识别字段，生成可以核对每个数字的交互看板。</p>
      </div>
      <input
        ref="input"
        hidden
        type="file"
        accept=".csv,.xlsx"
        @change="
          open(($event.target as HTMLInputElement).files?.[0])
          ;($event.target as HTMLInputElement).value = ''
        "
      />
      <button class="dropzone" :class="{ drag }" @click="input?.click()" @dragleave="drag = false">
        <span class="fileart"
          ><FileSpreadsheet /><i><ArrowUpFromLine /></i
        ></span>
        <strong>{{ drag ? '松开即可导入' : '将 CSV 或 XLSX 文件拖到这里' }}</strong>
        <span class="primary choose">选择文件</span>
        <small>支持单表分析 · 文件上限 15 MB</small>
      </button>
      <div class="sample-head">
        <h2>试用示例数据</h2>
        <small>合成数据，可直接探索</small>
      </div>
      <div class="samples">
        <button v-for="(s, i) in examples" :key="s.name" @click="open(undefined, i)">
          <span class="sample-name"><component :is="s.icon" />{{ s.name }}<ArrowRight /></span
          ><span class="muted">{{ s.desc }}</span>
          <svg class="spark" viewBox="0 0 108 42" preserveAspectRatio="none" aria-hidden="true">
            <path :d="s.path + ' V42 H0 Z'" fill="currentColor" opacity=".07" />
            <path
              :d="s.path"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
      <p class="footer"><ShieldCheck />文件在浏览器内分析，刷新或离开后需重新导入。</p>
    </template>
    <section class="sheet panel" v-else>
      <h2>选择工作表</h2>
      <p>{{ name }}</p>
      <button
        v-for="s in sheets"
        :key="s"
        @click="pickSheet(s)"
      >
        <Table2 />{{ s }}<ChevronRight />
      </button>
      <button @click="home">取消</button>
    </section>
  </main>
  <main v-else-if="screen === 'data'" class="dataset">
    <div class="title">
      <h1>{{ name }}</h1>
      <span class="badge">{{ sheet || size }}</span>
    </div>
    <div class="summary panel">
      <div
        v-for="s in [
          ['数据行', count],
          ['字段', fields.length],
          ['空白单元格', fields.reduce((s, f) => s + f.missing, 0)],
          ['额外重复行', dups],
        ]"
        :key="s[0]"
      >
        <small>{{ s[0] }}</small
        ><strong>{{ fmt(Number(s[1])) }}</strong>
      </div>
    </div>
    <div class="notice" v-if="warnings.length || dups">
      <Info /><span v-if="dups">{{ fmt(dups) }} 行与先前记录相同，均已保留。</span
      ><button class="plain" v-if="warnings.length" @click="tab = '字段与口径'">
        {{ warnings.length }} 个字段有提示，查看口径 <ChevronRight />
      </button>
    </div>
    <section class="panel tablebox">
      <nav>
        <button
          v-for="t in ['数据预览', '字段与口径']"
          :key="t"
          :class="{ active: tab === t }"
          @click="tab = t"
        >
          {{ t }}
        </button>
      </nav>
      <div class="scroll" v-if="tab === '数据预览'">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th v-for="f in fields" :key="f.i">
                {{ f.name }} <small>{{ roles[f.role] }}</small>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in preview" :key="i">
              <td>{{ page * 12 + i + 1 }}</td>
              <td v-for="(v, j) in r" :key="j" :title="v">{{ v || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="scroll">
        <table>
          <thead>
            <tr>
              <th>字段</th>
              <th>角色</th>
              <th>默认聚合</th>
              <th>空值</th>
              <th>不同值</th>
              <th>识别依据与提示</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in fields" :key="f.i">
              <td :title="f.name">{{ f.name }}</td>
              <td>
                <select
                  :aria-label="f.name + '角色'"
                  :value="f.role"
                  @change="change(f, 'role', $event)"
                >
                  <option v-for="(v, k) in roles" :value="k" :key="k">{{ v }}</option>
                </select>
              </td>
              <td>
                <select :aria-label="f.name + '聚合'" :value="f.agg" @change="change(f, 'agg', $event)">
                  <option v-for="k in choices(f.role)" :key="k" :value="k">{{ aggs[k] }}</option>
                </select>
              </td>
              <td>{{ f.missing }} ({{ ((100 * f.missing) / count).toFixed(1) }}%)</td>
              <td>{{ fmt(f.unique) }}</td>
              <td class="reason">
                {{ f.why }}
                <div v-if="f.warning">{{ f.warning }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="tab === '数据预览'" class="pages">
        <span>共 {{ fmt(count) }} 行</span
        ><button :disabled="!page" aria-label="上一页" @click="paginate(page - 1)">
          <ChevronLeft /></button
        >{{ page + 1 }} / {{ Math.ceil(count / 12)
        }}<button aria-label="下一页" :disabled="(page + 1) * 12 >= count" @click="paginate(page + 1)">
          <ChevronRight />
        </button>
      </div>
      <p class="note" v-else>
        修改会重置筛选。看板按金额、订单、客户和字段顺序优先显示最多四项，可将无需展示的字段设为“不汇总”。
      </p>
    </section>
  </main>
  <div v-else-if="board" class="analysis">
    <main class="dashboard">
      <div class="title">
        <h1>{{ name.replace(/\.(xlsx|csv)$/i, '') }}</h1>
        <span class="badge" v-if="demo">示例数据</span>
        <span class="muted">{{ fmt(board.total) }} / {{ fmt(count) }} 行</span>
        <button class="warnlink" v-if="warnings.length" @click="showData('字段与口径')">
          <TriangleAlert />{{ warnings.length }} 项提示
        </button>
      </div>
      <section class="filters">
        <template v-if="board.date >= 0">
          <select
            v-if="board.dates.length > 1"
            :value="board.date"
            aria-label="时间字段"
            @change="pickFilter($event)"
          >
            <option v-for="i in board.dates" :key="i" :value="i">{{ fields[i].name }}</option>
          </select>
          <span v-else>{{ fields[board.date].name }}</span>
          <input type="date" aria-label="开始日期" v-model="q.start" @change="filter" />至<input
            type="date"
            aria-label="结束日期"
            v-model="q.end"
            @change="filter"
          />
          <select aria-label="时间粒度" v-model="q.period" @change="filter">
            <option value="auto">自动粒度</option>
            <option value="day">按日</option>
            <option value="month">按月</option>
            <option value="year">按年</option>
          </select>
        </template>
        <select
          v-for="i in board.cats"
          :key="i"
          :aria-label="fields[i].name"
          :value="q.groups[i] || ''"
          @change="pickFilter($event, i)"
        >
          <option value="">全部{{ fields[i].name }}</option>
          <option v-for="s in fields[i].values" :value="s" :key="s">{{ s }}</option>
        </select>
        <button v-if="board.date >= 0 || board.cats.length" class="plain" @click="reset">
          <RotateCcw />重置
        </button>
      </section>
      <template v-if="board.total">
        <section class="metrics panel">
          <button
            v-for="(m, i) in board.cards"
            :key="i"
            :class="{ chosen: selected === i }"
            @click="selected = selected === i ? -1 : i"
            title="查看计算依据"
          >
            <span>{{ m.name }} <Info /></span><strong>{{ value(m) }}</strong>
          </button>
        </section>
        <section class="charts">
          <article
            v-for="(c, i) in board.charts"
            :key="i"
            class="panel graph"
            :class="{ full: i === 0 && board.charts.length !== 2 }"
          >
            <h2>{{ c.title }}</h2>
            <small>{{ c.why }}</small
            ><Plot :chart="c" />
          </article>
        </section>
        <section class="panel empty" v-if="!board.charts.length">
          <Database />
          <h2>当前字段适合查看统计摘要</h2>
          <p>可检查日期、分类与数值字段，或调整筛选范围。</p>
          <button @click="showData('字段与口径')">查看字段</button>
        </section>
      </template>
      <section v-else class="empty panel">
        <h2>当前筛选没有匹配记录</h2>
        <button @click="reset">清除筛选</button>
      </section>
    </main>
    <aside v-if="metric" @keydown.esc="selected = -1">
      <div class="sidehead">
        <h2>计算依据</h2>
        <button class="plain" aria-label="关闭" @click="selected = -1"><X /></button>
      </div>
      <p>{{ metric.name }}</p>
      <strong>{{ value(metric) }}</strong>
      <dl>
        <dt v-if="source">来源字段</dt>
        <dd v-if="source">{{ source.name }}</dd>
        <dt>聚合方式</dt>
        <dd>{{ metric.field === -2 ? '金额 ÷ 订单数' : aggs[metric.agg] }}</dd>
        <dt>筛选后记录</dt>
        <dd>{{ fmt(board.total) }} 行</dd>
        <dt>有效明细</dt>
        <dd>{{ fmt(metric.valid) }} 行</dd>
        <dt v-if="source">空值处理</dt>
        <dd v-if="source">不参与计算</dd>
      </dl>
      <div class="explain">
        <b>{{ metric.agg === 'distinct' ? '为什么去重？' : '如何计算？' }}</b>
        <p>{{ metric.reason }}</p>
        <span v-if="source">汇总方式为{{ aggs[metric.agg] }}。</span>{{ source?.warning }}
      </div>
      <div class="explain" v-if="metric.agg === 'distinct' && metric.value != null">
        当前按 {{ source?.name }} 去重<br />{{ fmt(metric.valid) }} 行有效明细 →
        {{ fmt(metric.value) }} 个不同值
      </div>
      <div class="proof" v-if="board.examples[metric.field]">
        <b>当前明细示例</b>
        <div v-for="(k, j) of board.examples[metric.field]" :key="j">
          {{ k }}<small>{{ j === 1 ? '已计入上方订单' : '计 1 单' }}</small>
        </div>
      </div>
      <button class="adjust" @click="showData('字段与口径')"><SlidersHorizontal />修改口径</button>
    </aside>
  </div>
  <div v-if="busy" class="busy" role="status">
    <div class="panel"><i></i>正在分析数据… <button @click="home">取消</button></div>
  </div>
</template>
