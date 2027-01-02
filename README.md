# DSH plugins

DeepSeek Harness (DSH) plugin bundles, released from this one repository.

| Directory | Package | Version | What it does |
| --- | --- | --- | --- |
| `artifacts/` | `@local/dsh-artifacts` | 0.2.2 | Artifacts as expandable cards in the chat plus a canvas panel: HTML, SVG, charts, Mermaid, Markdown, and code with versions and editing |
| `command-runner/` | `@local/command-runner` | 0.2.0 | Floating, tabbed shell window in DSH Web: one command at a time — a new command stops the previous one, and closing the window leaves the current one running |
| `codex-images/` | `@local/codex-images` | 0.1.6 | Project image gallery and Codex generation with cross-project concurrency and same-project queuing |
| `codex-login/` | `@local/codex-login` | 0.1.0 | **Sign in ChatGPT / Codex** from Settings → Models, so the `openai-codex` route spends the subscription instead of an API key; the device-code flow runs on the Host, the page never sees the token |
| `model-quota/` | `@local/model-quota` | 0.2.2 | Codex and Kimi Code subscription quota showing only the windows each plan actually has |
| `git-explorer/` | `@local/git-explorer` | 0.5.2 | Git browser for the current workspace |
| `mcp-settings/` | `@local/mcp-settings` | 0.1.1 | Manage MCP servers from DSH Web |
| `user-switcher/` | `@local/user-switcher` | 0.2.2 | Linux: choose the account every Bash command runs as (`setpriv`), and open each account its own DSH instance with its own home |
| `web-push-notify/` | `@local/web-push-notify` | 1.3.0 | Web Push task-completion notifications (Push API + Service Worker); notifies even while the page is in view, entry under **More** |
| `personal-agent/` | `@local/personal-agent` | 0.10.0 | Personal Bots with task handoffs, WeChat/WeCom identity binding, and memory index, topics, and change history |
| `system-usage/` | `@local/system-usage` | 1.1.0 | CPU, memory, and root-disk meter across the sidebar foot, with a hover readout and a click-to-refresh sample |
| `workspace-upload/` | `@local/workspace-upload` | 0.3.0 | Upload files or whole folders into any workspace subfolder from the Files page, with live progress, replace/cancel prompts on name conflicts, and name-safe publishing |
| `workspace-download/` | `@local/workspace-download` | 0.2.0 | Download a previewed file, any folder as ZIP (with an optional .git), or the whole workspace from the Files side panel, streamed by the Host |
| `article-studio/` | `@local/article-studio` | 0.4.0 | Writing desk with autosave, local Git history, inline images, a writing partner, and optional Notion publishing |
| `cache-cleaner/` | `@local/cache-cleaner` | 0.1.1 | Settings page that reports and clears **archived** session logs, their projection checkpoints, and canvas artifacts across every DSH home on the machine; unarchived and live sessions are never deleted |
| `feishu-bridge/` | `@local/feishu-bridge` | 0.1.2 | Talk to the Harness from Feishu over a WebSocket long connection: one durable Session per chat, streamed replies, no public callback URL |
| `codex-fast-mode/` | `@local/codex-fast-mode` | 0.2.1 | Per-conversation Fast Mode switch shown when an OpenAI Codex model is selected; supports Web subpaths and requires DSH 0.2.2-rc.5 |
| `shopify-graphql/` | `@local/shopify-graphql` | 0.4.0 | Shopify Admin GraphQL with per-user store settings, write approval by default, and per-store policy controls |
| `weixin-bridge/` | `@local/weixin-bridge` | 0.2.0 | WeChat Bot via iLink QR sign-in and outbound long polling, with optional Personal Agent identity binding |
| `wecom-bridge/` | `@local/wecom-bridge` | 0.1.0 | WeCom AI Bot over an outbound WebSocket, with a member allowlist and Personal Agent identity binding |
| `private-image-transfer/` | `@local/private-image-transfer` | 1.3.1 | Encrypted image conversations with previews, descriptions, and opt-in Host folder delivery |
| `save-chat-image/` | `@local/save-chat-image` | 1.0.0 | Save chat and preview images to the browser device via the local file picker |
| `evoxt-traffic/` | `@local/evoxt-traffic` | 1.1.2 | Evoxt VPS bandwidth in the sidebar footer, minute polling with rate-limit backoff |
| `openrouter-balance/` | `@local/openrouter-balance` | 0.1.0 | OpenRouter remaining credit beside the traffic row, with a write-only key stored on the Host |
| `quick-entries/` | `@local/quick-entries` | 1.2.1 | Sidebar key–value groups with optional browser encryption and offline TOTP |

Each plugin is a plain npm package with a `dsh.bundle.patch` layer. Releases attach
`npm pack` tarballs; DSH installs them straight from the release URL, so target devices
need neither git nor registry credentials — only HTTPS.

## Install on a device

Open DSH Web → **Plugins** → **Add plugin** and paste one tarball URL per plugin
(replace `<owner>/<repo>` and `v0.31.0` to match the repository and release you want):

```
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-dsh-artifacts-0.2.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-command-runner-0.2.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-codex-images-0.1.6.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-codex-login-0.1.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.41.0/local-model-quota-0.2.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-feishu-bridge-0.1.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-git-explorer-0.5.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-mcp-settings-0.1.1.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-user-switcher-0.2.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-web-push-notify-1.3.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.36.0/local-personal-agent-0.10.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-system-usage-1.1.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-workspace-upload-0.3.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-workspace-download-0.2.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-article-studio-0.4.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-cache-cleaner-0.1.1.tgz
https://github.com/<owner>/<repo>/releases/download/v0.32.0/local-codex-fast-mode-0.2.1.tgz
https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-shopify-graphql-0.4.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.35.0/local-weixin-bridge-0.2.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.36.0/local-wecom-bridge-0.1.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.39.0/local-private-image-transfer-1.3.1.tgz
https://github.com/<owner>/<repo>/releases/download/v0.37.0/local-save-chat-image-1.0.0.tgz
https://github.com/<owner>/<repo>/releases/download/v0.40.0/local-quick-entries-1.2.1.tgz
https://github.com/<owner>/<repo>/releases/download/v0.42.0/local-evoxt-traffic-1.1.2.tgz
https://github.com/<owner>/<repo>/releases/download/v0.42.0/local-openrouter-balance-0.1.0.tgz
```

After each install click **Enable now**, then restart `dsh web` when the profile has no HMR.

CLI equivalent:

```bash
dsh plugin --profile web add \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-dsh-artifacts-0.2.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-command-runner-0.2.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-codex-images-0.1.6.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-codex-login-0.1.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.41.0/local-model-quota-0.2.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-feishu-bridge-0.1.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-git-explorer-0.5.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-mcp-settings-0.1.1.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-user-switcher-0.2.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-web-push-notify-1.3.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.36.0/local-personal-agent-0.10.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-system-usage-1.1.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-workspace-upload-0.3.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-workspace-download-0.2.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-article-studio-0.4.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.31.0/local-cache-cleaner-0.1.1.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.32.0/local-codex-fast-mode-0.2.1.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.34.0/local-shopify-graphql-0.4.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.35.0/local-weixin-bridge-0.2.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.36.0/local-wecom-bridge-0.1.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.39.0/local-private-image-transfer-1.3.1.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.37.0/local-save-chat-image-1.0.0.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.40.0/local-quick-entries-1.2.1.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.42.0/local-evoxt-traffic-1.1.2.tgz \
  https://github.com/<owner>/<repo>/releases/download/v0.42.0/local-openrouter-balance-0.1.0.tgz
```

Installing only records the dependency. To load a bundle, click **Enable now**, or append its
package name to `~/.dsh/profiles/web/package.json` → `dsh.profile.bundles`.

`@local/personal-agent` installs into an existing profile without replacing the project
sidebar: an identity module appears directly above the Workspace browser, and project
workspaces/sessions keep their original display and interaction. See its README
for the recommended `autoOpen: false` setting.

## Upgrade

1. Bump the version inside the plugin directory:
   `npm version patch --no-git-tag-version` (or edit `package.json`).
2. Commit, then `git tag v0.1.1 && git push --tags`. CI packs and publishes every plugin.
3. On each device, repeat **Add plugin** with the new URL, or uninstall/reinstall the bundle.
   Tarball-sourced bundles have no automatic update check.

> Always use versioned asset file names, never a fixed `latest/download/plugin.tgz`.
> pnpm pins the URL's resolution in the lockfile: replacing the bytes at the same URL
> leaves the old content installed.

## Release locally (no CI)

```bash
./scripts/pack.sh                       # writes out/*.tgz for every plugin
```

Then on GitHub: **Releases → Draft a new release**, choose/create the tag, attach the
`out/*.tgz` files, publish. Asset URLs follow the pattern above.

## Sync with this machine

See [SYNC.md](SYNC.md). `node scripts/scan.mjs` reports every installed `@local/*`
bundle that differs from its directory here; `--apply` copies the package files in.

## Notes

- **Personal agent profiles**: `@local/personal-agent` works in a profile created
  from the shipped `web` template and in an existing profile. For a dedicated
  personal profile, see its README for moving session/workspace storage into the
  profile so the identities do not inherit the device's history; for an existing
  profile, the project UI remains the shipped one.
- **Subagents and Bot handoffs are per conversation**: a private Bot chat starts with delegation off. In 0.7.0, enable **Allow subagents and Bot handoffs** in that chat’s model menu and use **Work** to see task status, answer questions, and open task conversations. The choice is stored in the profile per conversation and identity, and legacy subagent choices do not grant Bot handoffs. Generic direct messages remain disabled; legacy groups keep `ask_identity`.
- **`/new` handoff**: since 0.6.2 `/new` in an identity chat creates the blank Session first and archives the identity's earlier conversations only after the browser has the new one open. A switch that never opens leaves the old history intact, and `/new` is not registered in project, group, or subagent conversations.
- **A stuck turn says what it is on**: since 0.6.7 the working bubble stays quiet for an ordinary wait and adds one flat line after two minutes without finishing — `两分钟没有结果了 —— 停在 bash` — naming the tool the turn is stuck on. No live timer and no click-through; the line belongs to the bubble and leaves with the turn.
- **Bubble width on a phone**: the identity chat caps a bubble at 60% of the column, which left a 185px ribbon on a 412px phone column. Since 0.6.5 the cap is `min(100%, max(60%, 480px))` (user bubbles: `min(88%, max(60%, 440px))`), so a narrow column uses its full width while a wide one keeps the 60% layout.
- **Money vs. math**: since 0.6.4 the browser half puts quoted prose back when the shipped markdown read a `$…$` pair as inline math. A reply that writes `$811.82 拿 18.5 单 … CPC $1.76` used to render the sentence between the two dollar signs as one unbreakable math span — wider than the message column, clipped instead of wrapped. TeX that carries a command, or holds no Han text, is left alone.
- **Personal preset scope**: since 0.5.0 `@local/personal-agent` reserves the `personal`
  preset for identity and group homes. It is hidden from the preset roster and refused for
  workspace Sessions, which keep the profile's ordinary preset (`standard` by default).
- **User switcher requirements**: `@local/user-switcher` needs Linux, `setpriv`
  (`util-linux`), and a `/<account>/` nginx location per account for that account's own
  instance. It switches the identity of shell commands, not of the Host process.
- **System usage**: `@local/system-usage` reads `/proc/meminfo` and `os.cpus()` on the Host;
  it has no configuration beyond `minSampleMs` and stores nothing.
- **Workspace upload**: `@local/workspace-upload` streams browser picks into the Session's own
  working directory (500 MiB per file by default, configurable, `onConflict: rename`); no agent tool is added.
- **Article Studio**: `@local/article-studio` keeps articles and their git history under the profile's `article-studio/` directory; its writing partner speaks as the identity selected in Personal Agent, and falls back to a hidden `scribe` preset. The panel sits above Identities in the sidebar.
- **Cache cleaner**: `@local/cache-cleaner` deletes permanently — session logs, projection checkpoints, and canvas documents are real data, not rebuildable caches. Since 0.1.1 session logs and their checkpoints are deleted **only for sessions listed in that home's `storages/workspace.json` → `global.archivedSessionIds`**; unarchived conversations are never candidates, and a home whose registry is missing or unreadable has its session target refused instead of guessed. Canvas documents are still removed in full, because they are not archived per session. It discovers every `/home/<account>/.dsh` plus `/root/.dsh`, refuses homes it cannot read/write, and skips sessions any running DSH process still holds open.
- **Codex login**: `@local/codex-login` adds **登录 ChatGPT** to Settings → Models for the `llm-pi-ai` card whose provider is `openai-codex`. The device-code attempt runs on the Host through `ctx.authorization.begin()` and the page only polls account/expiry; the token itself never reaches the browser. Signing out deletes the `llm-pi-ai/openai-codex` credential record.
- **Model quota**: `@local/model-quota` reads `GET https://chatgpt.com/backend-api/codex/usage` with that Codex grant and shows the 5-hour and weekly windows as one composer-dock pill. It renews an expired access token (or one refused with 401/403) from the refresh token under the credential lock, so it only asks for a new sign-in when renewal itself is refused; percentages and reset times are the only things that leave the Host.
- **Feishu bridge**: `@local/feishu-bridge` needs a Feishu custom app with the bot capability and the message events above; it dials out to Feishu, so no public IP or callback URL is required. Credentials are entered in Settings.
- **First push quirk**: pushing a brand-new branch and its first `v*` tag in one
  `git push` does not start the workflow. Push the branch first, then the tag
  (`git push -u origin main` then `git push origin v0.23.0`), or re-push the tag alone.

## Layout

```
.github/workflows/release.yml   tag push -> npm pack -> GitHub Release assets
scripts/pack.sh                 packs every plugin that declares dsh.bundle
scripts/scan.mjs                compares this repo with the installed profile
SYNC.md                         the sync runbook (scan -> copy -> bump -> release)
artifacts/                      plugin source (artifacts + canvas panel)
command-runner/                 plugin source
codex-images/                   plugin source
git-explorer/                   plugin source
mcp-settings/                   plugin source
user-switcher/                  plugin source (Linux only)
personal-agent/                 plugin source (profile-scoped personal agent)
system-usage/                   plugin source (CPU/memory meter)
workspace-upload/               plugin source (upload files/folders into the Session workspace)
workspace-download/             plugin source (download files/folders/workspace from Files)
feishu-bridge/                  plugin source (Feishu long-connection bridge)
article-studio/                 plugin source (writing desk + writing partner)
codex-login/                    plugin source (ChatGPT / Codex sign-in for Settings → Models)
model-quota/                    plugin source (ChatGPT / Codex subscription quota pill)
cache-cleaner/                  plugin source (Settings page: clear session/canvas caches)
web-push-notify/                plugin source (Web Push notifications)
codex-fast-mode/                plugin source (session-local Codex Fast Mode)
shopify-graphql/                plugin source (Shopify Admin GraphQL and approval panel)
weixin-bridge/                  plugin source (WeChat iLink Bot)
wecom-bridge/                   plugin source (WeCom AI Bot)
private-image-transfer/        plugin source (private image transfer)
save-chat-image/               plugin source (save loaded chat images locally)
tools/notify.py                 push a message to WeChat channels (config in notify.env)
```

`dist/`, `out/`, `output/`, `node_modules/` and `.dsh-timing-patch/` are ignored by git.