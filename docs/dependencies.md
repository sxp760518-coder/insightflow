# 运行时组件

按本次安装的包清单记录，准确版本见 pnpm-lock.yaml。单文件构建由 portable.mjs 收集随包提供的许可证、版权和公告文件，嵌入 HTML 的 third-party-notices 节点。离线构建同时生成 dist/THIRD-PARTY-NOTICES.txt，发布网页构建时应一并携带。

| 组件 | 版本 | 包清单许可 | 用途 |
|---|---|---|---|
| Vue | 3.5.48 | MIT | 页面与交互 |
| @lucide/vue | 1.96.0 | ISC | 图标，保留随包的完整原始声明 |
| Papa Parse | 5.7.2 | MIT | CSV |
| SheetJS CE (xlsx) | 0.20.3 | Apache-2.0 | XLSX |
| Apache ECharts | 6.1.0 | Apache-2.0 | 图表 |
| zrender | 6.1.0 | BSD-3-Clause | 绘图 |
| tslib | 2.3.0 | 0BSD | 运行时辅助 |

项目内置数据与七月、八月及九月工作簿均由代码合成。外部业务表及个人材料不随项目分发。
