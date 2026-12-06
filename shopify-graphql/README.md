# Shopify GraphQL

A DeepSeek Harness plugin that runs Shopify Admin GraphQL from chat under your control.

- **Read queries** execute immediately with a store's locally stored read-only token.
- **Mutations** wait for your approval in a persistent right-side panel that shows a human summary, affected resources, variables, the selected field tree, and the raw document. The write token is read on demand from Infisical.
- **Saved tools**: after any execution you can expose some variables and save the operation as a reusable tool. Saved writes still require approval on every agent call.
- **Per-user isolation**: stores, tokens, policies, history, and saved tools all live under this DSH home. A store configured by one system user is invisible to every other user. Keep `stateDir` inside the DSH home; pointing it at a shared directory breaks that isolation.

There are no preset Shopify domain tools and no MCP. The only model-facing entry point is `shopify_graphql`.

## Install and configure

Open the Shopify sidebar and choose **Settings**. Select a store, or add one using its Shopify domain. To run queries, paste its read-only access token and save. No write token or Infisical connection is needed. Write access, store policy, and store management are separate choices for the selected store; you do not need to open them during read-only setup.

A store entry has two independent token slots. In **Settings**, add the store first without credentials, then configure **Read token**, **Write token**, or both. Queries never use the write token, and mutations never use the read token. Newly added stores leave writes disabled until a write source is explicitly enabled; existing stores keep their source. To disable writes for a store in YAML, set `writeToken: { provider: none }`.

```yaml
stores:
  - id: example-store
    domain: your-store.myshopify.com
    apiVersion: "2026-04"
    readToken:
      provider: local
      ref: SHOPIFY_EXAMPLE_READ_TOKEN
    writeToken:
      provider: infisical
      service: shopify
      key: ADMIN_ACCESS_TOKEN
```

- `readToken` uses the local credential store (or the process environment). It is sent to Shopify when running a query, but never fetched from an external vault.
- `writeToken` is read on demand from Infisical after the store policy passes and before the approval prompt. It is cached for 30 seconds.
- The Infisical secret path is `<secretPathPrefix>/<storeId>/<service>` and the key is normalized to uppercase.
- The Infisical machine identity (`clientIdRef`, `clientSecretRef`) is resolved from the local credential store as well.

Set the read token in the panel's **Settings** view, or export the reference before starting DSH. Infisical-managed write tokens are read-only in the panel; rotate them in Infisical.

The loader config can also carry a store list when you do not want a runtime file. Store ids must be unique across both sources.

## History

Every execution is kept in the panel's **History** view (last 200). **Clear history** removes those records from this DSH home; the append-only `audit.jsonl` trail is deliberately kept. Saved tools are separate and are not removed.

## Approval

A mutation creates a pending request and the agent's tool call waits. The Shopify tab opens (or shows a count) with the request. Approve or reject there. Approval binds to the stored document and variables; the browser never resends them. A request expires after `approvalTimeoutMs` (default 10 minutes).

## Policy

Per-store guardrails are editable in **Settings → Store policy**: read-only mode, blocked root fields, **which mutation endpoints may skip approval**, document/variable limits, and the approval timeout. Changes apply to the next Agent call. The endpoint picker loads the live Admin API mutation catalog for the selected store, so choices match its API version.

```yaml
readOnly: false
blockedRootFields:
  - appUninstall
autoApproveRootFields:
  - tagsAdd
limits:
  maxDocumentBytes: 65536
  maxVariablesBytes: 65536
  approvalTimeoutMs: 600000
```

The file is read on every call. Invalid YAML or unknown keys fail closed. `readOnly: true` rejects every mutation. `autoApproveRootFields` must name exact mutation root fields; a document with several root fields skips approval only when every one is listed. Blocked fields and read-only still win. Direct writes still use the write token, and history records them as `direct (policy)`. Leave this list empty to require approval for every write.

## Files

Everything is under `$DSH_HOME/shopify-graphql` by default:

```text
stores.yaml       per-user store registry (optional; loader config also works)
policies/         per-store guardrails
history.json      last 200 executions
audit.jsonl       append-only audit trail
tools.json        saved tool definitions
```

## Limits

- The panel is a right-side tab; it depends on the Web GUI sidebar.
- Approval requires the browser to be open. A closed browser leaves the tool call waiting until it times out or the turn is cancelled.
- Read-token scope is enforced by Shopify, not by this plugin.
- Saved tools are global to the profile; their names must start with `shopify_`.
- There is no batch approval: every mutation gets its own decision.