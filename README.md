<p align="center">
  <img src="https://raw.githubusercontent.com/Roland0511/dsh-marktext/main/icon.svg" width="72" alt="dsh-marktext icon">
</p>

<h1 align="center">dsh-marktext</h1>

<p align="center">
  <b>Write Markdown the way it will look.</b><br/>
  MarkText's editor engine, living in the DeepSeek Harness right sidebar.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-marktext"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-marktext?color=cb3837"></a>
  <a href="https://www.npmjs.com/package/dsh-marktext"><img alt="npm downloads" src="https://img.shields.io/npm/dm/dsh-marktext?color=brightgreen"></a>
  <a href="https://github.com/Roland0511/dsh-marktext/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/Roland0511/dsh-marktext?style=social"></a>
  <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="DSH 0.2.1+" src="https://img.shields.io/badge/DSH-0.2.1%2B-4d6bfe">
  <a href="https://github.com/Roland0511/dsh-marktext/actions/workflows/publish.yml"><img alt="publish" src="https://github.com/Roland0511/dsh-marktext/actions/workflows/publish.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="README.md"><b>English</b></a> · <a href="README.zh.md">简体中文</a>
</p>

![dsh-marktext — the MarkText editor inside the DeepSeek Harness right sidebar](https://raw.githubusercontent.com/Roland0511/dsh-marktext/main/docs/assets/screenshot-dsh.png)

**Click a `.md` and it opens as the document it will become** — headings, tables, math, diagrams and images, all editable where they stand. Fix a sentence, delete a paragraph, or **select the part you want to talk about and quote it into the chat**. No split pane, no source-and-preview dance. `⌘S` saves through a version guard, so you never overwrite someone else's edit.

> MarkText is an Electron desktop app. This plugin doesn't ship its shell — it takes the editor core MarkText extracts ([`@muyajs/core`](https://www.npmjs.com/package/@muyajs/core) / muya, MIT) and adds only the DSH integration. Everything runs locally.

## Why it feels different

- **✍️ You edit the document, not the source.** Markdown markers stay hidden; headings, lists, tables and quotes are real elements. Put the caret in a table cell and fix the cell, not a row of pipes.
- **💬 Quote straight into the chat.** Select any text, hit **Quote** in the toolbar, and a Markdown blockquote — with the file path on top — is appended to the composer draft. No retyping, no "the third bullet under section 2".
- **📄 Export a real PDF, with real text.** **PDF** in the toolbar (or `⌘P`) writes an A4 `.pdf` **next to the document** and opens it in the sidebar — no print dialog, no download prompt. Headings, paragraphs, lists, tables and code stay **selectable, searchable text** with embedded fonts; formulas, diagrams and photos are embedded as crisp images. Text is laid out at page width first, so it's a normal size instead of a sidebar-width strip.
- **📊 Diagrams and math just render.** KaTeX, Mermaid, Vega and PlantUML ship with the plugin and load on demand — offline, no CDN, no account.
- **🖼️ Images land where you expect.** `![](assets/diagram.png)` resolves against the document's own folder, so docs written in your editor look right here.
- **💾 Saving is boring, in the best way.** Autosave 2.5 s after you stop typing; `⌘S` saves immediately. A file changed on disk **reloads itself in the sidebar** — unless you have unsaved edits, in which case you get a conflict banner instead of a silent overwrite.
- **🌗 It looks like DSH.** Light and dark follow the host, and the editor never adopts a foreign theme.
- **⌨️ Your fingers already know it.** `⌘Z` / `⇧⌘Z` undo and redo, `⌘S` saves, `⌘P` exports a PDF, `⌘F` finds — nothing to relearn.

## Install in one line

```sh
dsh plugin --profile web add dsh-marktext
```

**Using the Desktop app?** Open **Plugins → Add plugin → Install a third-party plugin**, enter `dsh-marktext`, click **Enable now**, then restart the app once. (The desktop profile is managed by the app, so the CLI line above is for `dsh web` only.)

<details>
<summary>Manual install, GitHub install, requirements</summary>

**Manual (desktop profile)** — edit `~/.dsh/profiles/desktop/package.json`:

```jsonc
{
  "dsh": { "profile": { "bundles": [..., "dsh-marktext"] } },
  "dependencies": { ..., "dsh-marktext": "^0.1.15" }
}
```

```sh
cd ~/.dsh/profiles/desktop && pnpm install
```

Then restart the app.

**From GitHub instead of npm:** `github:Roland0511/dsh-marktext` works anywhere a package name does — the built renderer is committed, so there is no build step.

**Requirements:** DeepSeek Harness **0.2.1+** (`ctx.sidebarRightTabs`, `ctx.slots`, `ctx.fs`, `ctx.webServer`; the quote action also uses `ctx.conversation`). Node 20+ only if you build from source.

</details>

## What you get

| | |
|---|---|
| **Open any Markdown**<br/>`*.md`, `*.markdown`, `*.mdown`, `*.mkd` in the sidebar open in an editing tab. | **Real editing**<br/>Tables, code blocks, quotes, task lists — direct manipulation, not text surgery. |
| **Quote into the chat**<br/>Select → **Quote** → a blockquote with its source path lands in the composer draft. | **PDF export**<br/>`⌘P` or the toolbar button; a real A4 file saved beside the `.md`, with selectable text and embedded images. |
| **Math & diagrams**<br/>KaTeX inline/block, Mermaid, Vega-Lite, PlantUML, Prism highlighting. | **Version-guarded saves**<br/>Optimistic concurrency; external edits auto-reload when clean, otherwise conflicts surface instead of clobbering. |
| **Relative images**<br/>Resolved against the document folder through a per-document token. | **Links between files**<br/>`[next](next.md)` opens in another MarkText tab, not as raw text. |
| **Native shortcuts**<br/>`⌘S` · `⌘Z` · `⇧⌘Z` · `⌘P`, autosave, and a dirty-state dot in the toolbar. | **Follows DSH**<br/>Light/dark theme, locale, and the host's own sidebar chrome. |

## Under the hood

```
DSH Web (React)
  lib/client.js  ── sidebar tab kind `marktext` (patterns: *.md)
      │             tab body = <iframe src="/dsh-marktext/renderer/<token>/index.html">
      │ postMessage (single envelope: __dshmkt)
      ▼
renderer/ (standalone Vite build, contains muya + mermaid)
      │ fetch
      ▼
lib/index.js (host plugin)
  · /dsh-marktext/renderer/<token>/*   static assets; misses fall back to the document folder
  · /dsh-marktext/api/open|save|stat   through ctx.fs; save requires baseVersion
  · the renderer polls stat every 2 s, so edits made elsewhere show up without reopening the tab
```

The editor runs in an iframe on purpose: muya declares its CSS variables on `:root` and appends floating toolbars to `document.body`, so inlining it would leak styles into the host. The iframe isolates all of that; only document, refresh, theme and save calls cross the boundary.

**PDF export.** The renderer lays the document out in an A4-wide offscreen frame, then walks every line and paints it into a real PDF with jsPDF: text stays selectable and searchable, with subsets of Noto Sans SC / Latin / mono fonts embedded. Formulas, Mermaid/Vega/PlantUML diagrams and images are rasterised and embedded as images. The font data (~2 MB) loads only when you export. If anything in that path fails, it falls back to the earlier page-image export, so **PDF** always produces a file.

<details>
<summary>Message protocol (v1) and the file-policy fallback</summary>

Envelope: `{ __dshmkt: true, dir: 'down' | 'up', type, content }`

| Direction | type | content |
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
| up | `save-pdf` | `{ data }` (base64) |
| up | `open-external` | `{ href }` |

**Quoting into the chat.** The client resolves the tab's session, asks `ctx.conversation.input.for(sessionCtx)` for the composer facade, and appends `buildQuote(selection, path)` to the current draft with `setDraft`. The composer keeps its own history, so the quote is one undo step away. If the host doesn't expose the conversation service (older DSH, or a profile without the conversation plugin), the quote goes to the clipboard instead and the toolbar says so — the feature degrades, it doesn't disappear.

**Live reload.** The renderer polls `/dsh-marktext/api/stat` every 2 s while the tab is open. When the version changes and there is nothing unsaved, it re-reads the document through `/api/open` and swaps the content in place (status: *reloaded*), then reports the fresh version up as `reloaded` so the client's save guard stays in sync. With unsaved edits it never touches the buffer: a conflict banner offers *reload* (discarding local changes) instead. If the file disappears, the banner says so and the poll keeps watching for it to come back.

**Saving and the file policy.** The normal path is `ctx.fs.writeText(target, text, { kind: 'replaceIfVersion', version })`; a stale version returns `FS_STALE_VERSION` and the UI shows a conflict banner. If the host policy refuses the write (`FS_SANDBOX_DENIED`, e.g. `workspace-write` / `read-only`), the save falls back to Node's `fs.writeFile` **with the version guard intact** — the version is checked before and re-read after. Real OS errors (`EACCES` / `EPERM`) still surface as-is.

</details>

## Troubleshooting

If a `.md` opens but the tab says something like "no viewer available", the client half didn't register its tab body. Read the registration report:

```sh
curl -s http://127.0.0.1:<DSH-port>/dsh-marktext/api/diag | python3 -m json.tool
```

`typeRegistered`, `bodyRegistered`, `conversation` and `errors` point at the failing step — `"conversation": false` means **Quote** will fall back to the clipboard.

## FAQ

**Is this the MarkText app?** No. It's MarkText's editor core (muya) wrapped for DSH — no Electron, no desktop shell, no second app to install.

**Where does a quote go?** Into the composer draft of the tab's own session, not the one in front of you — open a file from session A while working in session B and the quote still lands in A, the session that file belongs to.

**Is the PDF a real file?** Yes — click **PDF** and `notes/plan.pdf` appears next to `notes/plan.md` (a `-1`, `-2` suffix avoids overwriting), and the tab that opens shows the result. It is generated in the page and laid out on A4 with half-inch margins. It is a **real text PDF**: headings, paragraphs, lists, tables and code are selectable and searchable, fonts are embedded, and formulas/diagrams/images are embedded as images. Everything is lazy-loaded on export, so the plugin stays offline and dependency-free at runtime; if the text path hits something it cannot handle, a page-image PDF is produced instead.

**Why does it save instead of downloading?** The editor runs inside an Electron `dsh-app://` shell that treats a `blob:` download as "open this in a tab". Writing through the host's `fs` avoids that entirely and puts the PDF where the document already lives.

**Will it reformat my file?** It saves what the editor serializes, which is standard CommonMark/GFM. The version guard is what protects you: if the file changed underneath, you get a conflict, not a silent rewrite.

**Does it work offline?** Yes — every asset, font, diagram engine and syntax highlighter ships with the plugin.

**Does it work behind a reverse proxy?** Yes. Routes are guarded by a same-origin check rather than a hardcoded loopback allowlist: a request passes when the browser's `Origin` matches the `Host` it was sent to, so nginx/Caddy in front of `dsh web` needs no extra configuration. If your proxy rewrites `Host` to the upstream address (`proxy_set_header Host $proxy_host`), also forward `proxy_set_header X-Forwarded-Host $host`; the default `proxy_set_header Host $host` is enough.

**Does it fight with other Markdown plugins?** Both it and `dsh-markdown-typora` claim `*.md` in the `extension` band, so install one of them, not both.

**Known limits:** absolute image paths (`/abs/a.png`, `file://`) and relative images that climb out of the document folder (`../assets/a.png`) aren't resolved yet; in the PDF, formulas, Mermaid/Vega/PlantUML diagrams and any character outside the bundled glyph set are embedded as images (visible, not selectable), and italic CJK is drawn upright; quoting needs a session-scoped file (an absolute-path tab falls back to the clipboard). The PDF's CJK font covers GB2312 level-1 (~3.7k common hanzi); rarer characters fall back to a rendered image. Package size ≈6.3 MB tarball — the ~1.9 MB of PDF fonts are loaded only when you export.

## Development

```sh
npm install
npm run build:renderer            # writes renderer/ (committed; only needed when src/renderer changes)
npm test                          # host routes, version guard, traversal, origin fence, client registration, quote formatting
node scripts/verify-renderer.mjs  # headless Chrome: open → render → save → disk
node scripts/verify-live.mjs      # headless Chrome: relative images, external-change auto-reload, conflict banner
node scripts/verify-pdf.mjs       # headless Chrome: click PDF → assert selectable text + embedded images
PDF_MODE=raster node scripts/verify-pdf.mjs  # same, for the page-image fallback
node scripts/screenshot.mjs       # regenerates docs/assets/screenshot-*.png
python3 scripts/make-fonts.py     # regenerates the bundled PDF font subsets (needs fonttools + network)
```

## Release

Publishing uses **npm Trusted Publishing (OIDC)** — no token or secret in the repo. Every push to `main` runs tests, verifies the committed `renderer/` matches `src/renderer/`, publishes only when the version is new, and creates a **GitHub Release** (`v<version>`, generated notes).

```sh
npm version patch --no-git-tag-version
git commit -am "chore: release x.y.z"
git push
```

## Star history

<a href="https://www.star-history.com/?type=date&repos=Roland0511%2Fdsh-marktext">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&legend=top-left" />
    <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=Roland0511/dsh-marktext&type=date&legend=top-left" />
  </picture>
</a>

## License

MIT — see [LICENSE](LICENSE). Third-party components and MarkText attribution: [NOTICE.md](NOTICE.md).
