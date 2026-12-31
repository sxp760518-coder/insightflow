<script setup lang="ts">
import { formatValue } from './units'
import { computed, ref, shallowRef } from 'vue'
import { aggs, type Board, type Field, type Filters, type View } from './engine'
import {
  capture,
  readLibrary,
  writeLibrary,
  backup,
  validate,
  type Connections,
  type MatchPlan,
  type Layout,
} from './templates'
import { Download, Trash2, FileSpreadsheet } from '@lucide/vue'
export type Staged = {
  board: Board
  defaults: View[]
  fields: Field[]
  count: number
  duplicates: number
  preview: string[][]
  q: Filters
  notes: string[]
}
const props = defineProps<{
  makeWorker: () => Worker
  fields: Field[]
  count: number
  board?: Board
  period: Filters['period']
}>()
const emit = defineEmits<{ apply: [worker: Worker, m: Staged, file: File, sheet: string] }>()
const modal = ref<HTMLDialogElement>(),
  json = ref<HTMLInputElement>(),
  title = ref(''),
  problem = ref(''),
  library = ref<Layout[]>([])
const mode = ref<'save' | 'choose' | 'review' | 'library' | 'map'>('library'),
  picked = shallowRef<Layout>(),
  result = shallowRef<Staged>(),
  sheets = ref<string[]>([]),
  waiting = ref(false)
const plan = shallowRef<MatchPlan>(),
  links = ref<Connections>({})
const aliasOptions = computed(() =>
  props.fields.flatMap((f) => (f.aliases ?? []).map((alias) => ({ i: f.i, name: f.name, alias }))),
)
const checked = ref<number[]>([])
function aliasCount(t: Layout) {
  return t.columns.reduce((n, c) => n + (c.aliases?.length ?? 0), 0)
}
const autofilled = computed(
  () => plan.value?.missing.filter((m) => m.suggested && links.value[m.i] === m.suggested).length ?? 0,
)
function toggleAll() {
  checked.value =
    checked.value.length === aliasOptions.value.length ? [] : aliasOptions.value.map((_, i) => i)
}
const unresolved = computed(
  () => plan.value?.missing.filter((m) => m.required && !links.value[m.i]).length ?? 0,
)
const taken = computed(() => new Set(Object.values(links.value).filter(Boolean)))
let pending: Worker | undefined,
  file: File | undefined,
  sheet = '',
  timer: number
function stop() {
  clearTimeout(timer)
  pending?.terminate()
  pending = undefined
  waiting.value = false
  plan.value = undefined
  links.value = {}
  result.value = undefined
  sheets.value = []
}
function close() {
  stop()
  file = undefined
  modal.value?.close()
}
function failure(e: unknown) {
  stop()
  mode.value = 'choose'
  problem.value = e instanceof Error ? e.message : '请检查文件。'
}
function current() {
  const selected: string[][] = props.fields.map(() => [])
  for (const j of checked.value) {
    const row = aliasOptions.value[j]
    if (row) selected[row.i].push(row.alias)
  }
  return capture(
    title.value,
    props.fields,
    props.count,
    props.board!.specs,
    props.board!.date,
    props.period,
    selected,
  )
}
function begin(action: 'save' | 'choose' | 'library') {
  stop()
  problem.value = ''
  mode.value = action
  title.value = '我的看板'
  checked.value = action === 'choose' ? aliasOptions.value.map((_, i) => i) : []
  modal.value?.showModal()
  try {
    if (action === 'choose') picked.value = current()
    if (action === 'library') library.value = readLibrary()
  } catch {
    problem.value =
      action === 'library'
        ? '无法读取本机模板，仍可打开 JSON 文件。'
        : '当前字段或布局无法保存为模板，请检查列名和图表。'
    picked.value = undefined
  }
}
defineExpose({ begin })
function save(download = false) {
  try {
    const t = current()
    if (download) backup(t)
    else {
      const list = readLibrary()
      if (list.some((x) => x.title === t.title) && !confirm('已存在同名模板，确定覆盖？')) return
      writeLibrary([t, ...list.filter((x) => x.title !== t.title)])
      begin('library')
      return
    }
    close()
  } catch {
    problem.value = '保存失败。请检查名称、字段和浏览器存储权限，也可以尝试下载 JSON。'
  }
}
function remove(t: Layout) {
  if (!confirm('删除本机模板「' + t.title + '」？')) return
  try {
    const next = readLibrary().filter((x) => x.title !== t.title)
    writeLibrary(next)
    library.value = next
  } catch {
    problem.value = '无法删除，请检查本机存储权限。'
  }
}
function choose(t: Layout) {
  picked.value = validate(t)
  problem.value = ''
  mode.value = 'choose'
}
function take(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  return f
}
async function importJSON(e: Event) {
  const f = take(e)
  if (!f) return
  try {
    if (f.size > 1024 * 1024) throw Error()
    choose(JSON.parse(await f.text()))
  } catch {
    problem.value = '模板无效。请选择本应用导出的 JSON 文件（最大 1 MB）。'
  }
}
function stage(e: Event) {
  const f = take(e)
  if (!f) return
  stop()
  file = f
  try {
    pending = props.makeWorker()
    pending.onerror = () => failure(Error('无法打开新文件，请重试。'))
    pending.onmessage = ({ data: m }) => {
      clearTimeout(timer)
      waiting.value = false
      if (m.error) {
        if (plan.value) {
          problem.value = m.error
          return
        }
        return failure(Error(m.error))
      }
      if (m.plan) {
        plan.value = m.plan
        links.value = Object.fromEntries((m.plan as MatchPlan).missing.map((v) => [v.i, v.suggested]))
        mode.value = 'map'
        return
      }
      if (m.sheets) {
        sheets.value = m.sheets
        return
      }
      result.value = m
      mode.value = 'review'
    }
    load('')
  } catch (e) {
    failure(e)
  }
}
function load(s: string) {
  problem.value = ''
  sheets.value = []
  waiting.value = true
  sheet = s
  timer = window.setTimeout(() => failure(Error('处理超时，请缩小文件后重试。')), 45000)
  pending!.postMessage({ action: 'load', file, sheet, template: validate(picked.value!) })
}
function retry() {
  stop()
  file = undefined
  mode.value = 'choose'
  problem.value = ''
}
function match() {
  if (unresolved.value || waiting.value || !pending) return
  problem.value = ''
  waiting.value = true
  timer = window.setTimeout(() => failure(Error('处理超时，请缩小文件后重试。')), 45000)
  pending.postMessage({ action: 'map', template: validate(picked.value!), links: { ...links.value } })
}
function apply() {
  if (!pending || !result.value || !file) return
  pending.postMessage({ action: 'release' })
  emit('apply', pending, result.value, file, sheet)
  pending = undefined
  close()
}
</script>
<template>
  <dialog
    ref="modal"
    class="layouts"
    :class="{ 'schema-dialog': mode === 'map' || mode === 'review' }"
    @cancel.prevent="close"
  >
    <form v-if="mode === 'save'" @submit.prevent="save()">
      <h2>存为模板</h2>
      <label>模板名称<input required maxlength="60" v-model.trim="title" /></label>
      <p>保留字段名、汇总方式、时间粒度和图表布局。不会保存原表、日期范围或选中的分类。</p>
      <section v-if="aliasOptions.length" class="alias-panel">
        <div>
          <b>保存列名别名</b
          ><button type="button" class="plain" @click="toggleAll">
            {{ checked.length === aliasOptions.length ? '全部取消' : '全部选中' }}
          </button>
        </div>
        <small>下次会预选勾选的对应关系。别名会写入本机模板或 JSON。</small>
        <div class="alias-options">
          <label v-for="(entry, j) in aliasOptions" :key="j">
            <input type="checkbox" :value="j" v-model="checked" />
            <span>{{ entry.name }}</span><span aria-hidden="true">←</span><b>{{ entry.alias }}</b>
          </label>
        </div>
      </section>
      <small
        >本机模板与浏览器和页面地址关联。换设备或移动离线文件前，请下载
        JSON。分享前请核对字段名和标题。</small
      >
      <div class="actions">
        <button type="button" class="plain" @click="close">取消</button
        ><button type="button" @click="save(true)">下载 JSON</button
        ><button class="primary">保存到本机</button>
      </div>
    </form>
    <template v-if="mode === 'library'">
      <h2>我的模板</h2>
      <p v-if="!library.length">在看板中点击「存为模板」，下次打开同结构的新表即可复用。</p>
      <div v-for="t in library" :key="t.title" class="template-row">
        <button class="plain" @click="choose(t)">{{ t.title }}</button><small
          >{{ t.views.length }} 张图<span v-if="aliasCount(t)">
            · {{ aliasCount(t) }} 个别名</span
          ></small
        >
        <button title="下载模板" @click="backup(t)"><Download /></button>
        <button title="删除模板" @click="remove(t)"><Trash2 /></button>
      </div>
      <input hidden ref="json" type="file" accept=".json" @change="importJSON" />
      <div class="actions">
        <button @click="close">关闭</button
        ><button class="primary" @click="json?.click()">打开 JSON 模板</button>
      </div>
    </template>
    <template v-if="mode === 'choose'">
      <h2>{{ picked?.title }} · 更换数据</h2>
      <template v-if="waiting"><p>正在检查新文件…</p></template>
      <template v-else-if="sheets.length"
        ><p>选择工作表</p>
        <button v-for="s in sheets" :key="s" @click="load(s)">{{ s }}</button></template
      >
      <template v-else-if="picked"
        ><p>模板含 {{ picked.columns.length }} 个字段，列序可以不同。改名的列可在下一步手动匹配。</p>
        <small v-if="aliasCount(picked)" class="alias-note"
          >含 {{ aliasCount(picked) }} 个列名别名，匹配后可修改。</small
        >
        <small class="schema">{{ picked.columns.map((c) => c.name).join('、') }}</small>
        <label class="replace-input"
          ><FileSpreadsheet />选择新的 CSV 或 XLSX<input type="file" accept=".csv,.xlsx" @change="stage"
        /></label>
      </template>
      <div class="actions"><button @click="close">取消</button></div>
    </template>
    <template v-if="mode === 'map' && plan && file">
      <h2>匹配新表字段</h2>
      <p>
        {{ file.name }} {{ sheet }} · 同名匹配 {{ plan.matched }} 列
        <span class="alias-note" v-if="autofilled"> · 别名预选 {{ autofilled }} 列</span>
      </p>
      <small>缺少模板字段时，请在右侧选择对应列。每列只能匹配一次，跳过的字段不再提供筛选。</small>
      <div class="mapping">
        <div v-for="m in plan.missing" :key="m.i" class="map-row">
          <div>
            <b>{{ m.name }}</b>
            <span v-if="m.suggested && links[m.i] === m.suggested" class="alias-badge">别名预选</span>
            <small v-if="m.conflict && !links[m.i]" class="risk"
              >别名有冲突，请核对「{{ m.candidates.join('、') }}」</small
            >
            <small>{{ m.required ? m.uses.join(' · ') : '可跳过' }}</small>
          </div>
          <select
            :aria-label="m.name + '对应列'"
            v-model="links[m.i]"
            :disabled="waiting"
            @change="problem = ''"
          >
            <option value="">{{ m.required ? '请选择对应列' : '跳过此列' }}</option>
            <option
              v-for="h in plan.available"
              :key="h"
              :value="h"
              :disabled="links[m.i] !== h && taken.has(h)"
            >
              {{ h }}
            </option>
          </select>
        </div>
      </div>
      <p v-if="unresolved" class="risk">
        {{ unresolved }} 个必需字段待匹配{{
          unresolved > plan.available.length - taken.size ? '，可用列不足，请检查文件。' : '。'
        }}
      </p>
      <p v-if="problem" class="risk" role="alert">{{ problem }}</p>
      <div class="actions">
        <button class="plain" @click="close">取消</button><button @click="retry">重选文件</button
        ><button class="primary" @click="match" :disabled="!!unresolved || waiting">
          {{ waiting ? '正在核对…' : '复核数据' }}
        </button>
      </div>
    </template>
    <template v-if="mode === 'review' && result && file">
      <h2>复核新数据</h2>
      <p>
        {{ file.name }} {{ sheet }} · {{ result.count.toLocaleString() }} 行 ·
        {{ result.fields.length }} 列
      </p>
      <div class="explain">
        <span>按新表全部记录计算，请核对单位和每行的含义。</span>
        <div v-if="result.board.date >= 0">
          {{ result.fields[result.board.date].name }} · {{ result.fields[result.board.date].range }}
        </div>
        <div v-for="f in result.fields.filter((f) => f.agg !== 'none')" :key="f.i">
          {{ f.name }} · {{ aggs[f.agg] }} {{ f.unit }}
        </div>
      </div>
      <div class="new-metrics">
        <div v-for="m in result.board.cards" :key="m.field">
          <small>{{ m.name }}</small><b>{{ formatValue(m.value, m) }}</b>
        </div>
      </div>
      <p v-if="result.duplicates">保留 {{ result.duplicates }} 条额外重复行。</p>
      <div class="review-notes" v-if="result.notes.length">
        <p v-for="(note, i) in result.notes" :key="i" :class="note.startsWith('新表「') ? '' : 'risk'">
          {{ note }}
        </p>
      </div>
      <p v-if="board">确认后将替换当前数据，无法撤销。</p>
      <div class="actions">
        <button class="plain" @click="close">取消</button
        ><button v-if="plan" @click="mode = 'map'">修改匹配</button
        ><button class="primary" @click="apply">确认并应用</button>
      </div>
    </template>
    <p v-if="problem && mode !== 'map'" class="risk" role="alert">{{ problem }}</p>
  </dialog>
</template>
