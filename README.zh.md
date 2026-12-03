<p align="center">
  <img src="https://raw.githubusercontent.com/Roland0511/dsh-marktext/main/icon.svg" width="72" alt="dsh-marktext 图标">
</p>

<h1 align="center">dsh-marktext</h1>

<p align="center">
  <b>写 Markdown，所见即成品。</b><br/>
  把 MarkText 的编辑器内核搬进 DeepSeek Harness 右侧栏。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-marktext"><img alt="npm 版本" src="https://img.shields.io/npm/v/dsh-marktext?color=cb3837"></a>
  <a href="https://www.npmjs.com/package/dsh-marktext"><img alt="npm 下载量" src="https://img.shields.io/npm/dm/dsh-marktext?color=brightgreen"></a>
  <a href="https://github.com/Roland0511/dsh-marktext/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/Roland0511/dsh-marktext?style=social"></a>
  <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="DSH 0.2.1+" src="https://img.shields.io/badge/DSH-0.2.1%2B-4d6bfe">
  <a href="https://github.com/Roland0511/dsh-marktext/actions/workflows/publish.yml"><img alt="publish" src="https://github.com/Roland0511/dsh-marktext/actions/workflows/publish.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh.md"><b>简体中文</b></a>
</p>

![dsh-marktext —— 在 DeepSeek Harness 右侧栏里编辑 Markdown](https://raw.githubusercontent.com/Roland0511/dsh-marktext/main/docs/assets/screenshot-dsh.png)

**点开侧栏里的 `.md`，它就是排版好的成品**——标题、表格、公式、图表、图片，全都能就地编辑。改一句话、删一段，或者**选中想聊的那段，直接引用到对话里**。没有左右分屏，没有「源码 ↔ 预览」来回切。`⌘S` 保存，文件经版本校验写回磁盘，不会盖掉别人的修改。

> MarkText 是 Electron 桌面应用，本插件**没有搬运它的桌面壳**，只用它拆出来的编辑器内核（[`@muyajs/core`](https://www.npmjs.com/package/@muyajs/core) / muya，MIT），外面套一层 DSH 集成。全部本地运行。

## 为什么它手感不一样

- **✍️ 你编辑的是文档，不是源码。** Markdown 标记全程隐藏，标题、列表、表格、引用都是真实元素——想改表格就点单元格，不用去数那一排竖线。
- **💬 引用直接进对话。** 选中任意文字，点顶栏 **引用**，一段带上文件路径的 Markdown 引用块就追加进输入框草稿。不用重打一遍，也不用说「第二节第三个列表项」。
- **📄 导出真正的图文 PDF。** 顶栏 **PDF**（或 `⌘P`）把当前文档写成 A4 的 `.pdf`，**就放在文档旁边**，并在侧栏打开让你当场验收——不经过打印对话框，没有下载提示。标题、正文、列表、表格和代码都是**可选中、可搜索的真文字**，字体内嵌；公式、图表和照片以清晰的图片嵌入。导出前先按页宽重排，所以字是正常大小，而不是侧栏那么窄的一条。
- **📊 公式和图表直接渲染。** KaTeX、Mermaid、Vega、PlantUML 随插件一起发，按需加载，**离线可用**，不依赖 CDN，也不用登录。
- **🖼️ 图片落在该在的位置。** `![](assets/diagram.png)` 按文档所在目录解析，在别处写的文档搬进来照样显示正常。
- **💾 保存这件事很无聊，但这正是它该有的样子。** 停手 2.5 秒自动保存，`⌘S` 立即保存；磁盘上的文件被别人改过，**侧栏会自动刷新成新内容**——除非你有还没保存的修改，那就弹冲突横幅让你决定，绝不静默覆盖。
- **🌗 长得就像 DSH。** 明暗跟随宿主，不会突然变成另一套皮肤。
- **⌨️ 手指不用重新学。** `⌘Z` / `⇧⌘Z` 撤销重做、`⌘S` 保存、`⌘P` 导出 PDF、`⌘F` 查找。

## 一行装好

```sh
dsh plugin --profile web add dsh-marktext
```

**用桌面 app？** 打开 **Plugins → Add plugin → Install a third-party plugin**，输入 `dsh-marktext`，点 **Enable now**，重启一次 app。（桌面 profile 由 app 自己管理，上面那行命令是给 `dsh web` 用的。）

<details>
<summary>手动安装、从 GitHub 安装、环境要求</summary>

**手动（desktop profile）** —— 编辑 `~/.dsh/profiles/desktop/package.json`：

```jsonc
{
  "dsh": { "profile": { "bundles": [..., "dsh-marktext"] } },
  "dependencies": { ..., "dsh-marktext": "^0.1.15" }
}
```

```sh
cd ~/.dsh/profiles/desktop && pnpm install
```

然后重启 app。

**从 GitHub 装：** 任何接受包名的地方都能换成 `github:Roland0511/dsh-marktext`——构建产物已入库，不需要再构建。

**环境要求：** DeepSeek Harness **0.2.1+**（需要 `ctx.sidebarRightTabs`、`ctx.slots`、`ctx.fs`、`ctx.webServer`；引用功能另外用到 `ctx.conversation`）。只有从源码构建时才需要 Node 20+。

</details>

## 你会得到什么

| | |
|---|---|
| **任何 Markdown 都能开**<br/>`*.md`、`*.markdown`、`*.mdown`、`*.mkd` 在侧栏直接以编辑页签打开。 | **真正的编辑**<br/>表格、代码块、引用、任务列表都能直接操作，不是拿文本改来改去。 |
| **引用到对话**<br/>选中 → **引用** → 带出处路径的引用块落进输入框草稿。 | **导出 PDF**<br/>`⌘P` 或顶栏按钮，真正的 A4 文件，文字可选中，图片内嵌，落在 `.md` 旁边并在侧栏打开。 |
| **公式与图表**<br/>KaTeX 行内/块级、Mermaid、Vega-Lite、PlantUML、Prism 高亮。 | **带版本校验的保存**<br/>乐观并发；没有未保存修改时外部改动自动刷新，否则暴露冲突而不是覆盖。 |
| **相对路径图片**<br/>按文档目录解析，走每个文档自己的令牌。 | **文件之间的链接**<br/>`[next](next.md)` 在另一个 MarkText 页签打开，而不是当纯文本。 |
| **原生快捷键**<br/>`⌘S` · `⌘Z` · `⇧⌘Z` · `⌘P`，自动保存，顶栏有未保存小圆点。 | **跟随 DSH**<br/>明暗主题、语言、宿主自己的侧栏外观。 |

## 内部长什么样

```
DSH Web (React)
  lib/client.js  ── 侧栏页签类型 `marktext`（匹配 *.md）
      │             tab body = <iframe src="/dsh-marktext/renderer/<token>/index.html">
      │ postMessage（统一信封：__dshmkt）
      ▼
renderer/（独立 Vite 构建，内含 muya + mermaid）
      │ fetch
      ▼
lib/index.js（宿主侧插件）
  · /dsh-marktext/renderer/<token>/*   静态资源；未命中回落到文档目录
  · /dsh-marktext/api/open|save|stat   经 ctx.fs；保存必须带 baseVersion
  · 渲染器每 2 秒轮询 stat，别处改的文件不重开页签也能看到
```

编辑器放在 iframe 里是刻意的：muya 把 CSS 变量声明在 `:root` 上，浮动工具栏又挂在 `document.body` 上，内联进宿主会漏样式。iframe 把这些全隔开，跨边界的只有文档、刷新、主题和保存。

**PDF 导出。** 渲染器先在一个 A4 宽的离屏舞台里把文档排好，再逐行读取文字位置，用 jsPDF 画进真正的 PDF：文字可选中、可搜索，内嵌 Noto Sans SC / 拉丁 / 等宽字体的子集；公式、Mermaid/Vega/PlantUML 图表和图片则栅格化成图片嵌入。字体数据（约 2 MB）只在点导出时加载。这条链路任何一步失败都会退回原来的整页图片导出版，所以 **PDF** 永远能出文件。

<details>
<summary>消息协议（v1）与文件策略兜底</summary>

信封：`{ __dshmkt: true, dir: 'down' | 'up', type, content }`

| 方向 | type | content |
|---|---|---|
| down | `doc` | `{ path, displayPath, cwd, text, version, dark, locale }` |
| down | `saved` | `{ version }` |
| down | `save-error` | `{ code, message }` |
| down | `theme` | `{ dark }` |
| down | `chat-inserted` | `{ mode: 'draft' \| 'clipboard' \| 'none' }` |
| down | `pdf-saved` | `{ path, size }` |
| down | `pdf-error` | `{ code, message }` |
| up | `ready` | — |
| up | `dirty` | `{ dirty }` |
| up | `save` | `{ text, baseVersion }` |
| up | `reload` | — |
| up | `reloaded` | `{ path, version }` |
| up | `insert-chat` | `{ text }` |
| up | `save-pdf` | `{ data }`（base64） |
| up | `open-external` | `{ href }` |

**引用怎么进对话。** 客户端先解析页签所属的 session，向 `ctx.conversation.input.for(sessionCtx)` 要输入框门面，再用 `setDraft` 把 `buildQuote(选区, 路径)` 追加到当前草稿后面——输入框自己的撤销栈还在，一次撤销就能退回去。宿主没有 conversation 服务时（老版本 DSH，或 profile 里没装对话插件），引用改放剪贴板，并在顶栏如实提示：功能降级，但不会消失。

**外部修改自动刷新。** 页签打开期间，渲染器每 2 秒向 `/dsh-marktext/api/stat` 问一次版本。版本变了且没有未保存修改时，它通过 `/api/open` 重新读盘、原地换掉编辑器内容（状态栏显示「已自动刷新」），再把新版本用 `reloaded` 上报给客户端，保证保存版本守卫同步。有未保存修改时绝不覆盖：弹冲突横幅，点「重新加载」才丢弃本地修改；文件被删除/移走时也会提示，并继续轮询等它回来。

**保存与文件策略。** 正常路径是 `ctx.fs.writeText(target, text, { kind: 'replaceIfVersion', version })`；版本过期返回 `FS_STALE_VERSION`，界面弹冲突横幅。宿主策略拒绝写入时（`FS_SANDBOX_DENIED`，例如 `workspace-write` / `read-only`），保存兜底到 Node 的 `fs.writeFile`，**但版本守卫照旧**——写前写后各校验一次。真正的 OS 错误（`EACCES` / `EPERM`）原样抛出。

</details>

## 出问题怎么办

如果 `.md` 打开了但页签提示类似「no viewer available」，说明客户端那半边没注册上页签体。读一下注册回执：

```sh
curl -s http://127.0.0.1:<DSH端口>/dsh-marktext/api/diag | python3 -m json.tool
```

`typeRegistered`、`bodyRegistered`、`conversation`、`errors` 会指出是哪一步挂了——`"conversation": false` 意味着**引用**会退到剪贴板。

## 常见问题

**这就是 MarkText 吗？** 不是。它是 MarkText 的编辑器内核（muya）套了 DSH 集成——没有 Electron，没有桌面壳，不用再装第二个 app。

**引用会进哪个对话？** 进这个页签所属 session 的草稿，不是你现在正在看的那个——从 A 会话打开的文件，在 B 会话里点引用，引用仍然落在 A，那是文件所属的会话。

**PDF 是真文件吗？** 是——点 **PDF** 后 `notes/plan.md` 旁边会出现 `notes/plan.pdf`（重名时加 `-1`、`-2`，不会覆盖），侧栏随即打开这个 PDF。按 A4 版式、半英寸页边距排版，而且是一份**真正的文字 PDF**：标题、正文、列表、表格和代码可选中、可搜索，字体已内嵌；公式/图表/图片以图片形式嵌入，清晰度不受页面缩放影响。相关依赖和字体都只在你点导出时才加载，运行时依旧零依赖、全离线。文字链路遇到处理不了的内容会自动退回整页图片版，保证一定能出文件。

**为什么是保存而不是下载？** 编辑器跑在 Electron 的 `dsh-app://` 壳里，它会把 `blob:` 下载当成「在新标签页打开」。改由宿主 `fs` 落盘就完全绕开了这个问题，文件也直接放在文档所在目录。

**会不会把我的文件重排？** 它保存的是编辑器序列化出来的结果，标准 CommonMark/GFM。真正保护你的是版本守卫：文件在下面被改了，你得到的是冲突，不是静默重写。

**离线能用吗？** 能。所有资源、字体、图表引擎、语法高亮都随插件发布。

**能部署在反向代理后面吗？** 能。路由用的是同源校验而不是写死的 loopback 白名单：浏览器发来的 `Origin` 与请求的 `Host` 一致就放行，所以在 `dsh web` 前面挂 nginx / Caddy 不需要额外配置。只有当代理把 `Host` 改写成了上游地址（`proxy_set_header Host $proxy_host`）时，需要同时转发 `proxy_set_header X-Forwarded-Host $host`；默认的 `proxy_set_header Host $host` 已经够用。

**会和其他 Markdown 插件打架吗？** 它和 `dsh-markdown-typora` 都在 `extension` 档抢 `*.md`，装一个就好。

**已知限制：** 绝对路径图片（`/abs/a.png`、`file://`）和跳出文档目录的相对图片（`../assets/a.png`）还解析不了；PDF 里的公式、Mermaid/Vega/PlantUML 图表、以及内嵌字体覆盖不到的字符会以图片形式嵌入（看得见，但不可选中），CJK 斜体也按正体绘制；引用需要是会话内文件（绝对路径页签会退到剪贴板）。PDF 的中文字体覆盖 GB2312 一级字（约 3750 个常用汉字），更生僻的字会退回图片渲染。包体约 6.3 MB——其中约 1.9 MB 是 PDF 字体，只在导出时加载。

## 开发

```sh
npm install
npm run build:renderer            # 写出 renderer/（已入库；只有改 src/renderer 时才需要）
npm test                          # 宿主路由、版本守卫、目录穿越、来源围栏、客户端注册、引用格式化
node scripts/verify-renderer.mjs  # headless Chrome：打开 → 渲染 → 保存 → 落盘
node scripts/verify-live.mjs      # headless Chrome：相对图片、外部修改自动刷新、冲突横幅
node scripts/verify-pdf.mjs       # headless Chrome：点 PDF → 校验文字可选 + 图片内嵌
PDF_MODE=raster node scripts/verify-pdf.mjs  # 同上，校验整页图片兜底
node scripts/screenshot.mjs       # 重新生成 docs/assets/screenshot-*.png
python3 scripts/make-fonts.py     # 重新生成内嵌 PDF 字体子集（需要 fonttools 和网络）
```

## 发布

发布走 **npm Trusted Publishing（OIDC）**——仓库里没有 token，也没有 secret。每次推 `main` 都会跑测试、校验入库的 `renderer/` 和 `src/renderer/` 是否一致，只有版本号是新的才发布，并发一个 **GitHub Release**（`v<version>`，自动生成 notes）。

```sh
npm version patch --no-git-tag-version
git commit -am "chore: release x.y.z"
git push
```

## Star 曲线

<a href="https://www.star-history.com/?type=date&repos=Roland0511%2Fdsh-marktext">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&legend=top-left" />
    <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&legend=top-left" />
  </picture>
</a>

## 许可证

MIT —— 见 [LICENSE](LICENSE)。第三方组件与 MarkText 署名见 [NOTICE.md](NOTICE.md)。
