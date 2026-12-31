<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { numeric, canRing, metricName, kinds, type View, type Field } from './engine'
const p = defineProps<{ item: View; fields: Field[]; adding: boolean }>()
const emit = defineEmits<{ save: [item: View]; close: [] }>()
const dialog = ref<HTMLDialogElement>()
const draft = ref({ ...p.item })
const dims = computed(() =>
  p.fields.filter(
    (f) =>
      f.role === 'date' ||
      (f.role === 'category' && f.values.length >= 2) ||
      (numeric(f.role) && !f.warning && f.unique >= 2),
  ),
)
const current = computed(() => p.fields[draft.value.field])
const measures = computed(() => p.fields.filter((f) => f.agg !== 'none'))
const types = computed<View['kind'][]>(() => {
  const f = current.value
  if (f.role === 'date') return ['line', 'column']
  if (numeric(f.role)) return ['hist']
  if (f.unique + Number(f.missing > 0) <= 5 && canRing(p.fields[draft.value.measure]))
    return ['bar', 'column', 'ring']
  return ['bar', 'column']
})
function adjust() {
  if (!types.value.includes(draft.value.kind)) draft.value.kind = types.value[0]
  if (draft.value.kind === 'hist') draft.value.measure = draft.value.field
  else if (draft.value.measure !== -1 && !measures.value.some((f) => f.i === draft.value.measure))
    draft.value.measure = -1
}
function save() {
  adjust()
  emit('save', { ...draft.value, title: draft.value.title.trim() })
}
onMounted(() => {
  adjust()
  dialog.value?.showModal()
})
</script>
<template>
  <dialog ref="dialog" @cancel="emit('close')" aria-label="图表设置">
    <form @submit.prevent="save">
      <h2>{{ adding ? '添加图表' : '编辑图表' }}</h2>
      <label
        >图表标题<input v-model="draft.title" maxlength="50" placeholder="留空使用自动标题"
      /></label>
      <label
        >分析字段<select aria-label="分析字段" v-model="draft.field" @change="adjust">
          <option v-for="f in dims" :key="f.i" :value="f.i">
            {{ f.name }}{{ numeric(f.role) ? ' · 分布' : '' }}
          </option>
        </select></label
      >
      <label v-if="!numeric(current.role)"
        >指标<select aria-label="指标" v-model="draft.measure" @change="adjust">
          <option :value="-1">记录数</option>
          <option v-for="f in measures" :key="f.i" :value="f.i">{{ metricName(f) }}</option>
        </select></label
      >
      <label
        >图表类型<select aria-label="图表类型" v-model="draft.kind">
          <option v-for="t in types" :key="t" :value="t">{{ kinds[t] }}</option>
        </select></label
      >
      <small v-if="current.role === 'category'"
        >环形图仅用于不超过 5 类的非负可加总量。去重计数不能直接计算构成。</small
      >
      <label v-if="current.role === 'category' && draft.kind !== 'ring'"
        >排名数量<select aria-label="排名数量" v-model="draft.top">
          <option v-for="n in [3, 5, 8, 10, 15]" :value="n" :key="n">前 {{ n }} 项</option>
        </select></label
      >
      <div class="actions">
        <button type="button" @click="emit('close')">取消</button
        ><button class="primary">应用图表</button>
      </div>
    </form>
  </dialog>
</template>
