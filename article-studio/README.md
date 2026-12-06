# Article Studio

A writing desk and a named writing partner for one DSH profile. The panel lives in
the sidebar **above Identities** (**文章**), so writing never competes with the chat
column: the agent conversation is collapsed away, and you summon it at the caret.

## What it does

- **Articles** — create, open, rename, delete. Each article is plain JSON under the
  profile's `article-studio/articles/` directory, so a later version or a shell
  script can read it.
- **Autosave + git history** — every pause saves automatically, and the plugin
  mirrors each article into a local git repository
  (`<profile>/article-studio/repo/articles/<id>.md`) and commits it. **版本历史**
  in the toolbar lists commits, previews any version, and restores it. The
  repository is ordinary git: inspect, diff, or push it with normal tools.
- **Editor** — Markdown source in a contenteditable canvas, a live word count, and
  autosave with revision checks (an agent edit never silently overwrites your
  unsaved text; the panel asks which version to keep).
- **Images** — use **插图** in the edit toolbar, paste a screenshot, or drag an
  image onto the draft. PNG, JPEG, WebP and GIF are supported, up to 8 MiB each.
  Images appear in place while editing. Click one to select it; press Delete or
  Backspace to remove it from the draft, with an undo action. Use **图片源码** to
  edit the alternative text between `![` and `]`. Both editing and **预览** fit
  pictures to the article column. Picture files live in the profile's
  `article-studio/media/` directory, and git snapshots include referenced images
  alongside the Markdown mirror. External publish targets receive the Markdown,
  not the local image bytes; upload the `media/` folder separately when needed.
- **Upload to Notion (optional)** — **⋯ → 上传到 Notion** copies the open article
  into one Notion database. Local JSON stays the source of truth; the copy is
  one-way. The first upload creates a page, later uploads replace the same page,
  and the page id is remembered in the local article. Pictures are uploaded
  through Notion file uploads, so the Notion copy has real images.
- **Document outline** — switch the left rail from **文章** to **大纲**. Markdown
  headings appear by level and update while you type. Click a heading to jump
  there in editing, preview, or review, or click the article title to return to
  the top. On narrow screens, open the rail with **导航**.
- **Styling** — font family (宋体/黑体/楷体/等宽), size, line height, paragraph
  spacing, column width, alignment, first-line indent, and a paper / sepia / dark
  canvas. The agent can apply the same controls through `article_style`.
- **Writing partner at the caret** — press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>
  while the caret is in the body, or select text and click the small **和…讨论**
  bubble. A slim bar opens at the caret. Ask for anything: keep writing, tighten
  a paragraph, restructure, restyle the page, turn the selection into a draft.
  Replies and tool names appear below the input; older turns stay behind a
  history toggle.
- **The partner is your identity** — the bar speaks as the identity selected in
  **身份** (Personal Agent): its name, persona, and memory, through the
  `personal` preset and its home directory. With no identity configured it falls
  back to the standalone `scribe` preset (写作助手 / Writing assistant).
- **No capability loss** — the `scribe` preset keeps shell, filesystem, search, and
  web tools, plus the `article_*` tools registered only on that Agent's scope.
  Publish elsewhere with `curl` through bash, an MCP tool, or the configured
  `pushTargets` HTTP API via `article_push`.

## Configuration

The bundle row accepts these fields (all optional):

| Field | Default | Meaning |
| --- | --- | --- |
| `agentPreset` | `scribe` | Fallback preset when no Personal Agent identity exists. |
| `identityPreset` | `personal` | Preset used when the conversation runs as a Personal Agent identity. |
| `hiddenPresets` | `['scribe']` | Presets this bundle keeps out of the workspace session roster. |
| `git` | `true` | Mirror articles into a local git repository and commit autosaves. |
| `gitCommitDelayMs` | `2500` | Debounce for those commits. |
| `notion.token` | `$NOTION_TOKEN` | Optional Notion Internal Integration secret; upload is disabled without it. |
| `notion.parentPageId` | `''` | Parent page the uploader may create/find the database under. |
| `notion.databaseId` | `''` | Use an existing database instead of a parent page. |
| `notion.databaseTitle` | `Article Studio` | Title of the database the uploader creates/finds. |
| `notion.autoCreate` | `true` | Create the database when the parent page has none. |
| `notion.apiBase` | `https://api.notion.com/v1` | Override only for a proxy or a test server. |
| `notion.timeoutMs` | `30000` | One Notion request's timeout. |
| `identityName` | `''` | Optional override; empty uses the localized fallback name. |
| `cwd` | profile default | Working directory for the writing Sessions. |
| `dataDir` | `<profile>/article-studio` | Where articles and transcripts are stored. |
| `pushTargets` | `[]` | HTTP endpoints for `article_push`: `{ id, name, url, method, format, headers }`. |
| `pushTimeoutMs` | `20000` | One push request's timeout. |
| `allowAdHocPush` | `false` | Let `article_push` accept an arbitrary `url` when no target is configured. |

Example:

```yaml
- id: article-studio
  name: '@local/article-studio'
  config:
    pushTargets:
      - id: feishu
        name: 飞书文档
        url: https://example.com/api/publish
        headers:
          authorization: Bearer xxxx
        format: json
```

## Upload to Notion (optional)

This is a one-way copy, not a second source of truth: the plugin keeps writing
local JSON and git history exactly as before. Use it when you want the article
to also live in Notion.

1. Create an Internal Integration at
   <https://www.notion.so/profile/integrations>, copy its token, and share the
   target parent page with the integration (**••• → Connections**).
2. Add the token and the page to the bundle config:

   ```yaml
   - id: article-studio
     name: '@local/article-studio'
     config:
       notion:
         token: $NOTION_TOKEN
         parentPageId: 0123456789abcdef0123456789abcdef
         # Or use an existing database:
         # databaseId: abcdef0123456789abcdef0123456789
   ```

3. Open an article and choose **⋯ → 上传到 Notion**. The first upload finds a
   child database named **Article Studio** under the parent page, creates it if
   needed, and writes one page. The menu then reads **更新 Notion 页面** for that
   article; later uploads replace the same page's title, properties, and body.

What to expect:

- **Properties** — `Name` (title), `Style` (the canvas style as JSON), and
  `ArticleId` (the local id). Missing properties are added to an existing
  database; a property with the wrong type stops the upload with a clear error.
- **Body** — headings, paragraphs, lists, to-dos, quotes, code, dividers, and
  images are converted to Notion blocks. Inline bold/italic/strike/code/links are
  preserved.
- **Pictures** — local `media/` files are uploaded through Notion file uploads.
  A missing or unsupported picture fails before the Notion page is touched.
- **Re-upload** — the whole body is replaced. Edits made in Notion are
  overwritten; this is deliberately not a two-way sync.
- **Deletion** — deleting the local article leaves the Notion page alone.
  Deleting the Notion page makes the next upload create a fresh page.
- **Secrets** — prefer `token: $NOTION_TOKEN` (read from the Host environment)
  over a literal token in YAML.


## Tools the writing partner gets

| Tool | Purpose |
| --- | --- |
| `article_list` | List every article with id, title, word count, last edit. |
| `article_read` | Read title, full Markdown body, style, revision. |
| `article_update` | Replace the title and/or whole body. |
| `article_replace` | Replace one exact passage. |
| `article_append` | Continue the draft at the end. |
| `article_style` | Apply a recipe (`essay`, `blog`, `wechat`, `note`, `warm`) or individual style fields. |
| `article_create` / `article_delete` | CRUD from the conversation. |
| `article_push` | POST/PUT the article to a configured `pushTargets` endpoint (an ad-hoc `url` only when `allowAdHocPush` is true). |

## Limits

- The popover renders replies and tool names, not approval prompts or
  `ask_user_question`. Use a full-access permission preset for the writing
  Session, or approve tools from the session in a normal chat.
- Writer Sessions are ordinary DSH Sessions (one per article). The panel hides
  them from the sidebar list; they remain in the profile's session storage.
- Turning the plugin off removes the panel and the tools. Stored articles stay.
- Notion upload is manual and one-way. It does not read Notion back, and it
  does not change the local article, media files, or git history.