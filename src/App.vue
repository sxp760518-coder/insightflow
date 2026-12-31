<script setup lang="ts">
import { formatValue } from './units'
import { computed, defineAsyncComponent, ref } from 'vue'
import {
  BookOpen,
  ShieldCheck,
  ArrowRight,
  ArrowUpFromLine,
  FileSpreadsheet,
  RotateCcw,
  ChevronRight,
  X,
  SlidersHorizontal,
  Pencil,
  Plus,
  GripVertical,
  ArrowLeft,
  Trash2,
  Maximize2,
  Download,
  Columns2,
  MoveVertical,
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
import CategoryPicker from './CategoryPicker.vue'
import Layouts, { type Staged } from './Layouts.vue'
const layouts = ref<InstanceType<typeof Layouts>>()
const guide = ref<HTMLDialogElement>()
function guidedExample() {
  guide.value?.close()
  open(undefined, 0)
  focusOrder = true
}
let focusOrder = false
import Editor from './Editor.vue'
import { saveChart, saveReport } from './export'
import {
  view,
  numeric,
  type View,
  aggs,
  roles,
  blank,
  choices,
  type Agg,
  type Role,
  type Board,
  type Field,
} from './engine'
const Plot = defineAsyncComponent(() => import('./Plot.vue'))
const examples = [
  {
    name: '销售经营',
    desc: '12,580 行明细，多少笔订单？',
    icon: ShoppingBag,
    path: 'M0 34L12 30L24 31L36 19L48 24L60 15L72 16L84 6L96 10L108 2',
  },
  {
    name: '用户行为',
    desc: '哪个渠道的活跃用户最多？',
    icon: Users,
    path: 'M0 35L12 29L24 20L36 24L48 12L60 25L72 28L84 16L96 21L108 7',
  },
  {
    name: '设备测量',
    desc: '哪个站点的温度中位数最高？',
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
const value = (m: Board['cards'][0]) => formatValue(m.value, m)

const editing = ref(false),
  editor = ref<View>(),
  enlarged = ref(-1),
  zoom = ref<HTMLDialogElement>(),
  report = ref<HTMLDialogElement>()
const defaults = ref<View[]>([]),
  undo = ref<View[][]>([])
const specs = computed(() => board.value?.specs ?? [])
const adding = computed(() => !specs.value.some((s) => s.id === editor.value?.id))
const canAdd = computed(() =>
  fields.value.find(
    (f) => f.role === 'date' || f.values.length >= 2 || (numeric(f.role) && !f.warning && f.unique >= 2),
  ),
)
const selectedGroups = computed(() =>
  Object.entries(q.value.groups).flatMap(([i, keys]) =>
    keys.map((key) => ({
      field: Number(i),
      key,
      text: fields.value[+i].name + ' · ' + (key || '（空白）'),
    })),
  ),
)
const scope = computed(() => {
  const date = board.value?.date ?? -1
  const time =
    date >= 0 && (q.value.start || q.value.end)
      ? [fields.value[date].name + ' ' + (q.value.start || '最早') + ' 至 ' + (q.value.end || '最晚')]
      : []
  return [...time, ...selectedGroups.value.map((s) => s.text)].join('，') || '全部数据'
})
function applyGroup(i: number, values: string[]) {
  q.value.groups[i] = values
  filter()
}
function toggle(i: number, key: string) {
  const prev = q.value.groups[i] || []
  applyGroup(i, prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key])
}
function update(next: View[], remember = true) {
  if (remember) undo.value = [...undo.value.slice(-19), specs.value]
  editor.value = undefined
  selected.value = -1
  send({ action: 'filter', q: copy(q.value), views: copy(next) })
}
function copy<T>(x: T): T {
  return JSON.parse(JSON.stringify(x))
}
function saveItem(item: View) {
  update(
    !specs.value.some((s) => s.id === item.id)
      ? [...specs.value, item]
      : specs.value.map((s) => (s.id === item.id ? item : s)),
  )
}
function addItem() {
  const f = canAdd.value
  if (f)
    editor.value = view(
      crypto.randomUUID(),
      f.role === 'date' ? 'line' : 'bar',
      f.i,
      fields.value.find((f) => f.agg !== 'none')?.i ?? -1,
    )
}
function move(i: number, to: number) {
  if (i < 0 || to < 0 || to >= specs.value.length || i === to) return
  const next = [...specs.value]
  next.splice(to, 0, next.splice(i, 1)[0])
  update(next)
}
let moving = -1
function dropChart(i: number) {
  if (editing.value) move(moving, i)
  moving = -1
}
function pickZoom(key: string) {
  const field = board.value?.charts[enlarged.value].field
  zoom.value?.close()
  if (field !== undefined) toggle(field, key)
}
function enlarge(i: number) {
  enlarged.value = i
  zoom.value?.showModal()
}
function exportReport() {
  if (!board.value) return
  try {
    saveReport(board.value, scope.value, demo.value ? name.value : '')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '报告导出失败，请稍后再试。'
  }
  report.value?.close()
}
function startEditing() {
  editing.value = !editing.value
  selected.value = -1
}
let worker: Worker, timer: number
function clear() {
  clearTimeout(timer)
  busy.value = false
}
function home() {
  focusOrder = false
  editing.value = false
  editor.value = undefined
  enlarged.value = -1
  defaults.value = []
  undo.value = []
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
  worker = makeWorker()
  bindWorker()
  send({ action: 'load', file, sample })
}
function makeWorker() {
  return new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' })
}
function applyLayout(next: Worker, m: Staged, file: File, s: string) {
  home()
  worker = next
  bindWorker()
  name.value = file.name
  size.value = (file.size / 1024).toFixed(1) + ' KB'
  sheet.value = s
  demo.value = false
  page.value = 0
  fields.value = m.fields
  count.value = m.count
  dups.value = m.duplicates
  defaults.value = m.defaults
  preview.value = m.preview
  q.value = m.q
  board.value = m.board
  screen.value = 'board'
}
function bindWorker() {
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
      defaults.value = copy(m.board.specs)
      undo.value = []
      fields.value = m.fields
      count.value = m.count
      dups.value = m.duplicates
      if (screen.value === 'home') screen.value = demo.value ? 'board' : 'data'
    }
    if (m.preview) preview.value = m.preview
    if (m.board) {
      board.value = m.board
      if (focusOrder) {
        selected.value = m.board.cards.findIndex((c: Board['cards'][0]) => c.name === '订单数')
        focusOrder = false
      }
    }
  }
}
function filter() {
  selected.value = -1
  if (q.value.start && q.value.end && q.value.start > q.value.end) {
    ;[q.value.start, q.value.end] = [q.value.end, q.value.start]
  }
  send({ action: 'filter', q: copy(q.value), views: copy(specs.value) })
}
function reset() {
  const date = q.value.date
  q.value = { ...blank(), date }
  filter()
}
function paginate(i: number) {
  page.value = i
  send({ action: 'page', page: i })
}
function showData(t = '数据预览') {
  editing.value = false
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
  if (
    JSON.stringify(specs.value) !== JSON.stringify(defaults.value) &&
    !window.confirm('字段口径变更后将重新推荐图表并清空当前布局，确定继续？')
  ) {
    ;(e.target as HTMLSelectElement).value = kind === 'role' ? f.role : f.agg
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
function pickFilter(e: Event) {
  const prev = board.value?.date
  q.value.date = Number((e.target as HTMLSelectElement).value)
  update(
    specs.value.map((s) => (s.field === prev ? { ...s, field: q.value.date } : s)),
    false,
  )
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
    <button v-if="screen === 'home'" class="guide-btn plain" @click="guide?.showModal()">
      <BookOpen />使用指南
    </button>
    <button v-if="screen === 'home'" class="library-btn" @click="layouts?.begin('library')">
      我的模板
    </button>
    <span class="local"><ShieldCheck />本机处理</span>
    <button v-if="screen === 'data'" class="primary" @click="screen = 'board'">
      生成看板 <ArrowRight />
    </button>
    <template v-if="screen === 'board'">
      <button @click="startEditing" :class="{ primary: editing }">
        <Pencil />{{ editing ? '完成编辑' : '编辑看板' }}
      </button>
      <button class="primary report-btn" :disabled="!board?.total" @click="report?.showModal()">
        <Download />导出
      </button></template
    >
  </header>
  <div v-if="error" role="alert" class="alert">
    <TriangleAlert />{{ error
    }}<button class="plain" aria-label="关闭" @click="error = ''"><X /></button>
  </div>
  <dialog ref="guide" class="quick-guide" aria-labelledby="guide-title">
    <div class="sidehead">
      <h2 id="guide-title">为什么三行明细只有两笔订单？</h2>
      <button class="plain" aria-label="关闭指南" @click="guide?.close()"><X /></button>
    </div>
    <p>订单 A 购买两件商品，订单 B 购买一件。表里有三行，实际只有两笔订单。</p>
    <div class="guide-proof">
      <span>3 行明细</span><b>A</b><b>A</b><b>B</b><ArrowRight /><strong>2 笔订单</strong>
    </div>
    <ol>
      <li><b>核对数字</b>　下方示例会打开「计算依据」，展示哪些订单号只计一次。</li>
      <li><b>筛选地区</b>　关闭面板，点击华东条形，查看订单数如何变化。点击「重置」返回全部数据。</li>
      <li>
        <b>换成自己的表</b>　点左上角返回，导入 CSV 或 XLSX，在「字段与口径」确认每行含义后生成看板。
      </li>
    </ol>
    <small>文件不上传。限 15 MB、20 万行、200 列、100 万个数据单元格。关闭页面后需要重新导入。</small>
    <div class="actions">
      <button class="plain" @click="guide?.close()">返回</button
      ><button class="primary" @click="guidedExample">查看订单去重示例<ArrowRight /></button>
    </div>
  </dialog>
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
        <p>导入数据生成交互看板，点击指标核对计算依据，下个月换表继续用。</p>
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
      <button v-for="s in sheets" :key="s" @click="pickSheet(s)">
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
        <small>{{ s[0] }}</small><strong>{{ fmt(Number(s[1])) }}</strong>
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
          v-for="t in ['数据预览', '字段与口径', '统计概览']"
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
                <div v-if="f.sourceName">源列 · {{ f.sourceName }}</div>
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
      <div v-else-if="tab === '统计概览'" class="scroll">
        <table>
          <thead>
            <tr>
              <th
                v-for="x in [
                  '字段',
                  '有效值',
                  '最小值',
                  '下四分位',
                  '中位数',
                  '上四分位',
                  '最大值',
                  '平均值',
                  '标准差',
                  '潜在离群值',
                ]"
                :key="x"
              >
                {{ x }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in fields.filter((f) => f.stats)" :key="f.i">
              <td>{{ f.name }}</td>
              <td>{{ fmt(count - f.missing - f.bad) }}</td>
              <td
                v-for="(n, i) in [
                  f.stats!.min,
                  f.stats!.q1,
                  f.stats!.median,
                  f.stats!.q3,
                  f.stats!.max,
                  f.stats!.mean,
                  f.stats!.sd,
                ]"
                :key="i"
              >
                {{
                  Number.isFinite(n)
                    ? n.toLocaleString('zh-CN', {
                        maximumFractionDigits: 4,
                        style: f.role === 'ratio' ? 'percent' : 'decimal',
                      })
                    : '—'
                }}
              </td>
              <td>{{ fmt(f.stats!.outliers) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!fields.some((f) => f.stats)" class="note">
          暂无可统计的数值。请在「字段与口径」中检查角色。
        </p>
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
                <div v-if="f.sourceName">新表原列名 · {{ f.sourceName }}</div>
                {{ f.why }} {{ f.range }}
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
      <p class="note" v-else-if="tab === '统计概览'">
        基于全表有效数值，按行计算总体标准差。四分位数用线性插值，低于下四分位或高于上四分位超过 1.5
        倍四分位距的值仅标记，不剔除。
      </p>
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
        <button class="plain field-btn" @click="showData('字段与口径')">
          <SlidersHorizontal />调整口径
        </button>
        <button class="plain layout-btn" @click="layouts?.begin('choose')">换数据</button>
        <button class="plain layout-btn" @click="layouts?.begin('save')">存为模板</button>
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
        <CategoryPicker
          v-for="i in board.cats"
          :key="i"
          :field="fields[i]"
          :selected="q.groups[i] || []"
          @apply="applyGroup(i, $event)"
        />
        <button v-if="board.date >= 0 || board.cats.length" class="plain" @click="reset">
          <RotateCcw />重置
        </button>
      </section>

      <div class="pills" v-if="selectedGroups.length">
        <button v-for="(s, index) in selectedGroups" :key="index" @click="toggle(s.field, s.key)">
          {{ s.text }} <X />
        </button>
      </div>
      <div class="editbar panel" v-if="editing">
        <b>看板布局</b><small>拖动手柄排序，或用箭头移动</small>
        <button @click="addItem" :disabled="!canAdd || specs.length >= 12"><Plus />添加图表</button>
        <button @click="update(undo.pop()!, false)" :disabled="!undo.length">撤销</button>
        <button @click="update(defaults)">恢复默认</button>
      </div>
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
            :key="specs[i].id"
            class="panel graph"
            :class="{ full: specs[i].wide, tall: specs[i].tall }"
            :style="
              c.kind === 'bar' && c.labels.length > 6
                ? { '--min-height': c.labels.length * 28 + 30 + 'px' }
                : {}
            "
            @dragover.prevent
            @drop.prevent="dropChart(i)"
          >
            <div class="tools" v-if="editing">
              <span class="grip" draggable="true" @dragstart="moving = i" @dragend="moving = -1"
                ><GripVertical
              /></span>
              <button title="前移" :disabled="i === 0" @click="move(i, i - 1)"><ArrowLeft /></button>
              <button title="后移" :disabled="i === specs.length - 1" @click="move(i, i + 1)">
                <ArrowRight />
              </button>
              <button
                title="切换全宽或半宽"
                :aria-pressed="specs[i].wide"
                @click="saveItem({ ...specs[i], wide: !specs[i].wide })"
              >
                <Columns2 />
              </button>
              <button
                title="切换高度"
                :aria-pressed="specs[i].tall"
                @click="saveItem({ ...specs[i], tall: !specs[i].tall })"
              >
                <MoveVertical />
              </button>
              <button title="编辑图表" @click="editor = specs[i]"><Pencil />编辑</button>
              <button title="移除图表" @click="update(specs.filter((_, j) => j !== i))">
                <Trash2 />
              </button>
            </div>
            <div class="graphhead">
              <h2>{{ c.title }}</h2>
              <div v-if="c.labels.length" class="tools">
                <button title="下载 PNG" @click="saveChart(i, c)"><Download /></button>
                <button title="放大图表" @click="enlarge(i)"><Maximize2 /></button>
              </div>
            </div>
            <small>{{ c.why }}<span v-if="c.keys" class="hint"> · 点击筛选</span></small>
            <Plot v-if="c.labels.length" :chart="c" @pick="toggle(c.field, $event)" />
            <div v-else class="plot empty">暂无可绘制的数据</div>
          </article>
        </section>
        <section class="panel empty" v-if="!board.charts.length">
          <Database />
          <h2>{{ editing ? '暂无图表，可添加或恢复默认' : '当前看板仅显示统计摘要' }}</h2>
          <p>可检查日期、分类与数值字段，或调整筛选范围。</p>
          <button @click="showData('字段与口径')">查看字段</button>
        </section>
      </template>
      <section v-else class="empty panel">
        <h2>当前筛选没有匹配记录</h2>
        <button @click="reset">清除筛选</button>
      </section>
    </main>
    <Editor
      v-if="editor"
      :item="editor"
      :fields="fields"
      :adding="adding"
      @save="saveItem"
      @close="editor = undefined"
    />
    <dialog ref="zoom" class="zoom" @close="enlarged = -1">
      <template v-if="enlarged >= 0 && board.charts[enlarged]">
        <div class="sidehead">
          <h2>{{ board.charts[enlarged].title }}</h2>
          <button class="plain" aria-label="退出放大" @click="zoom?.close()"><X /></button>
        </div>
        <small>{{ board.charts[enlarged].why }} · {{ scope }}</small>
        <Plot :chart="board.charts[enlarged]" @pick="pickZoom($event)" />
      </template>
    </dialog>
    <dialog ref="report">
      <h2>导出离线 HTML 报告</h2>
      <p>包含当前指标、图表、汇总表和筛选范围。接收者可以离线查看，无需安装应用。</p>
      <div class="explain">{{ scope }} · {{ fmt(board.total) }} 行</div>
      <p>不附原表和明细示例。字段名、图表标题、分类和筛选值可能含敏感信息，请确认后分享。</p>
      <div class="actions">
        <button @click="report?.close()">取消</button
        ><button class="primary" @click="exportReport">下载 HTML</button>
      </div>
    </dialog>
    <aside v-if="metric" @keydown.esc="selected = -1">
      <div class="sidehead">
        <h2>计算依据</h2>
        <button class="plain" aria-label="关闭" @click="selected = -1"><X /></button>
      </div>
      <p>{{ metric.name }}</p>
      <strong>{{ value(metric) }}</strong>
      <dl>
        <dt v-if="source">来源字段</dt>
        <dd v-if="source">{{ source.sourceName || source.name }}</dd>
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
  <Layouts
    ref="layouts"
    :make-worker="makeWorker"
    :fields="fields"
    :count="count"
    :board="board"
    :period="q.period"
    @apply="applyLayout"
  />
  <div v-if="busy" class="busy" role="status">
    <div class="panel"><i></i>正在分析数据… <button @click="home">取消</button></div>
  </div>
</template>
