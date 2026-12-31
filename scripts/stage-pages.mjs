import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [dist, site] = process.argv.slice(2)
assert(dist && site, 'Usage: node scripts/stage-pages.mjs dist NEW_DIRECTORY')
const html = await readFile(join(dist, 'index.html'), 'utf8')
const assets = await readdir(join(dist, 'assets'), { withFileTypes: true })
assert(
  assets.length > 0 && assets.every((f) => f.isFile() && /^[a-zA-Z0-9._-]+\.(js|css)$/.test(f.name)),
)
assert(html.includes('</body>') && html.includes('./assets/'))
const footer = `<style>
.demo-links{display:none}
body:has(#app main.home) > .demo-links{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:6px 14px;font-size:12px;line-height:1.6;color:#54697c;padding:0 16px 12px}
.demo-links a{color:#007c6d;text-underline-offset:3px}
</style>
<footer class="demo-links">
<span>在线演示建议使用合成数据</span>
<a rel="noreferrer" href="https://github.com/sxp760518-coder/insightflow/releases/download/v0.5.1/InsightFlow-v0.5.1.zip">下载离线体验包</a>
<a href="./THIRD-PARTY-NOTICES.txt" target="_blank" rel="noreferrer">第三方声明</a>
</footer>`
// Only the deployment wrapper differs from the release. Keep the offline app out of the site.
await mkdir(site)
await mkdir(join(site, 'assets'))
for (const file of assets)
  await copyFile(join(dist, 'assets', file.name), join(site, 'assets', file.name))
await copyFile(join(dist, 'THIRD-PARTY-NOTICES.txt'), join(site, 'THIRD-PARTY-NOTICES.txt'))
await writeFile(
  join(site, 'index.html'),
  html.replace('</body>', () => footer + '\n</body>'),
)
console.log('Staged web app, notices and', assets.length, 'assets')
