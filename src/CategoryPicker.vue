<script setup lang="ts">
import { ref, computed } from 'vue'
import { ChevronDown } from '@lucide/vue'
import type { Field } from './engine'
const p = defineProps<{ field: Field; selected: string[] }>()
const emit = defineEmits<{ apply: [values: string[]] }>()
const dialog = ref<HTMLDialogElement>()
const draft = ref<string[]>([])
const search = ref('')
const options = computed(() =>
  [...p.field.values, ...(p.field.missing ? [''] : [])].filter((x) =>
    (x || '（空白）').toLowerCase().includes(search.value.toLowerCase()),
  ),
)
function show() {
  search.value = ''
  draft.value = [...p.selected]
  dialog.value?.showModal()
}
function apply() {
  dialog.value?.close()
  emit('apply', draft.value)
}
</script>
<template>
  <button class="picker" :class="{ filtered: selected.length }" :aria-label="field.name" @click="show">
    {{ selected.length ? field.name + ' · ' + selected.length : '全部' + field.name }} <ChevronDown />
  </button>
  <dialog ref="dialog" class="pick-dialog" :aria-label="'筛选' + field.name">
    <h2>{{ field.name }}</h2>
    <small>可多选，同一字段内匹配任一项。留空表示不限。</small>
    <input v-if="field.values.length > 8" v-model="search" type="search" placeholder="查找类别" />
    <div class="choices">
      <label v-for="s in options" :key="s"
        ><input type="checkbox" v-model="draft" :value="s" />{{ s || '（空白）' }}</label
      >
      <small v-if="!options.length">没有匹配的类别</small>
    </div>
    <div class="actions">
      <button class="plain" @click="draft = []">清空</button
      ><button @click="dialog?.close()">取消</button
      ><button class="primary" @click="apply">
        应用{{ draft.length ? ' (' + draft.length + ')' : '' }}
      </button>
    </div>
  </dialog>
</template>
