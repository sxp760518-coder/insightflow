// Build a self-contained local app without changing the lazy-loaded web build.
import { build } from 'vite'
import { dirname, join } from 'node:path'
import { mkdir, writeFile, readFile, realpath, readdir } from 'node:fs/promises'
import vue from '@vitejs/plugin-vue'
const output = { codeSplitting: false }
const result = await build({
  configFile: false,
  base: './',
  plugins: [
    {
      name: 'inline-analysis-worker',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('/App.vue')) return
        const needle = "new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' })"
        if (!code.includes(needle)) throw Error('Worker entry changed')
        return code
          .replace(
            '<script setup lang="ts">',
            `<script setup lang="ts">
       import LocalWorker from './data.worker.ts?worker&inline'`,
          )
          .replace(needle, 'new LocalWorker()')
      },
    },
    vue(),
  ],
  worker: { format: 'iife', rolldownOptions: { output } },
  build: { write: false, cssCodeSplit: false, rolldownOptions: { output }, modulePreload: false },
})
const files = result.output
if (files.length !== 3) throw Error('Unexpected output: ' + files.map((f) => f.fileName).join(', '))
const js = files.find((f) => f.type === 'chunk').code
const css = files.find((f) => f.fileName.endsWith('.css')).source
const html = files.find((f) => f.fileName.endsWith('.html')).source
const app = html
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
await mkdir('dist', { recursive: true })
// Include third-party notices in the portable copy. Resolve transitive packages from ECharts.
const notices = []
for (const name of ['vue', '@lucide/vue', 'papaparse', 'xlsx', 'echarts', 'zrender', 'tslib']) {
  const dir = ['zrender', 'tslib'].includes(name)
    ? join(dirname(await realpath('node_modules/echarts')), name)
    : join('node_modules', name)
  const files = (await readdir(dir)).filter((f) => /^(license|notice|copyright)(\.|$)/i.test(f))
  if (!files.length) throw Error('Missing license for ' + name)
  notices.push(name)
  for (const file of files) notices.push(await readFile(join(dir, file), 'utf8'))
}
await writeFile('dist/THIRD-PARTY-NOTICES.txt', notices.join('\n'))
const credits = notices.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
await writeFile(
  'dist/InsightFlow.html',
  app.replace(
    /<\/body>(?=\s*<\/html>\s*$)/i,
    () => '<pre hidden id="third-party-notices">' + credits + '</pre></body>',
  ),
)
