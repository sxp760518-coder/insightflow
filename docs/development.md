# InsightFlow 构建与发布

[返回项目首页](../README.md) · [验证记录](validation.md)

## 从源码运行

使用 Node.js 24 和 pnpm 11。在项目目录按顺序运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地地址。选择「销售经营」，点击「订单数」，检查 12,580 行商品明细为什么只有 8,000 笔订单。筛选华东后应为 3,200 单。样例均由本项目合成。

也可以拖入规范单表，在「字段与口径」核对角色和聚合，再生成看板。勾选不同口径前请确认单位、每行含义和金额是否重复。刷新、返回工作空间或关闭页面会清空当前分析。要复用设置，先点「存为模板」。

## 离线使用

运行 `pnpm portable` 生成 `dist/InsightFlow.html`，双击后可在本地浏览器使用导入、编辑和导出。这个文件包含软件和合成示例，每次打开都从工作空间开始。普通构建会重建 dist 目录，请在普通构建之后生成单文件版。

在 PowerShell 中设置 `$env:PORTABLE='1'` 后运行 `pnpm smoke`，浏览器会进入离线模式，直接读取单文件版测试。结束后可用 `Remove-Item Env:PORTABLE` 恢复默认测试目标。

## 开发与发布验证

```sh
pnpm test
pnpm build
pnpm smoke
pnpm preview
```

执行 `pnpm release:check` 可依次运行单元测试、生产构建、离线构建、Chrome 网页回归和 Edge 断网回归。运行前请清除自定义的 PORTABLE、BROWSER 环境变量。只安装了 Chrome 的环境可指定 OFFLINE_BROWSER=chrome。

浏览器测试使用本机 Chrome。设置环境变量 BROWSER=msedge 可改用 Edge，测试服务只监听 127.0.0.1:4196。截图位于不提交的 test-results 目录。

## 线上版本与验证

当前在线演示使用 [v0.5.1](https://github.com/sxp760518-coder/insightflow/releases/tag/v0.5.1) 的应用代码。网页首页另提供离线包和第三方声明。在线与离线模板可通过 JSON 互相导入，浏览器不会自动同步两处存储。

[Pages 工作流](../.github/workflows/pages.yml)仅在 main 分支手动触发，检查标签和提交一致后构建。公开目录仅包含网页入口、JS、CSS 和第三方声明。常规提交不触发部署。升级时应先验证新标签，再更新工作流中的标签和提交、离线下载地址以及相关文档。回退可重新运行上一次验证通过的部署。

安装依赖后运行 `node tests/pages.mjs` 可用 Chrome 验证线上版本。仅使用合成数据，结果写入本机 test-results 目录，详见[验证记录](validation.md)。
