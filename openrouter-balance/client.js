/**
 * Browser half of the OpenRouter balance bundle.
 *
 * One compact meter in the sidebar foot, beside the Evoxt network meter: a
 * label, the remaining credit balance, and a bar for the remaining share of
 * purchased credits. It shares the network row by keeping Evoxt's meter in the
 * left half while this seat is mounted, and falls back to the full row when
 * Evoxt is not installed. Clicking opens a dialog that saves a write-only API
 * key on the Host; the page never receives the key back.
 */
window.__ModuleLoader__.load({
  id: '@local/openrouter-balance',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'openrouterBalance';
    const URL = 'api/openrouter-balance';
    const EN = {
      title: 'OpenRouter balance', label: 'Balance', setupValue: 'Set up',
      setup: 'Set up OpenRouter',
      hint: 'Create an API key on the OpenRouter keys page, then paste it here. The key stays in the DSH Host credential store; this page never reads it back.',
      credentials: 'Open the OpenRouter keys page', keyLabel: 'API key',
      save: 'Save', saving: 'Saving…', cancel: 'Cancel',
      invalid: 'Enter an OpenRouter API key.',
      saveFailed: 'Could not save the key. Try again.', offline: 'DSH Host unreachable.',
      unconfigured: 'No OpenRouter key is saved yet.', waiting: 'Waiting for the first balance reading.',
      unauthorized: 'OpenRouter rejected the key. Create or paste another one.',
      unavailable: 'Could not read the OpenRouter balance.',
      detail: 'Remaining {remaining} of {total} · used {used} · sampled {time} (Beijing time).',
      cached: 'Last balance: {remaining} at {time} (Beijing time).',
      retry: 'Retrying automatically.', nextRetry: 'Next check: {time} (Beijing time).',
      saveAfter: 'Try again after {time} (Beijing time).',
      edit: 'Click to set or replace the OpenRouter API key',
      'aria': 'OpenRouter balance {amount}',
      'aria.setup': 'OpenRouter balance not configured; click to set an API key',
      'aria.error': ', last reading unavailable',
      'diag.auth': 'OpenRouter rejected the key. Create or paste another one.',
      'diag.http': 'The OpenRouter API returned an HTTP error.',
      'diag.non-json': 'OpenRouter returned a response that is not JSON.',
      'diag.fields': 'OpenRouter did not return usable balance figures.',
      'diag.timeout': 'The DSH server timed out waiting for OpenRouter.',
      'diag.network': 'The DSH server could not complete the request to OpenRouter.',
      'diag.api': 'OpenRouter reported an error without a readable balance.',
      'diag.internal': 'The balance check failed inside DSH.',
      'diag.httpStatus': 'OpenRouter HTTP {status}',
    };
    const ZH = {
      title: 'OpenRouter 余额', label: '余额', setupValue: '设置',
      setup: '配置 OpenRouter',
      hint: '在 OpenRouter 的密钥页创建 API 密钥，然后粘贴到这里。密钥保存在 DSH 宿主的凭据库，页面不会读回。',
      credentials: '打开 OpenRouter 密钥页', keyLabel: 'API 密钥',
      save: '保存', saving: '保存中…', cancel: '取消',
      invalid: '请输入 OpenRouter API 密钥。',
      saveFailed: '密钥保存失败，请重试。', offline: '无法连接 DSH 宿主。',
      unconfigured: '尚未保存 OpenRouter 密钥。', waiting: '等待首次余额查询。',
      unauthorized: 'OpenRouter 拒绝了这个密钥，请换一个有效的密钥。',
      unavailable: '未能获取 OpenRouter 余额。',
      detail: '剩余 {remaining} / 总额 {total} · 已用 {used} · 北京时间 {time} 采样。',
      cached: '上次余额：{remaining}（北京时间 {time}）。',
      retry: '正在自动重试。', nextRetry: '下次查询：北京时间 {time}。',
      saveAfter: '请在北京时间 {time} 后再试。',
      edit: '点击设置或更换 OpenRouter API 密钥',
      'aria': 'OpenRouter 余额 {amount}',
      'aria.setup': 'OpenRouter 余额未配置，点击设置 API 密钥',
      'aria.error': '，最近一次查询失败',
      'diag.auth': 'OpenRouter 拒绝了这个密钥，请换一个有效的密钥。',
      'diag.http': 'OpenRouter 接口返回 HTTP 错误。',
      'diag.non-json': 'OpenRouter 返回的不是 JSON。',
      'diag.fields': 'OpenRouter 没有返回可用的余额数据。',
      'diag.timeout': 'DSH 等待 OpenRouter 响应超时。',
      'diag.network': 'DSH 未能完成到 OpenRouter 的请求。',
      'diag.api': 'OpenRouter 报告了错误，但没有返回可读的余额。',
      'diag.internal': 'DSH 内部查询余额时出错。',
      'diag.httpStatus': 'OpenRouter HTTP {status}',
    };

    const CSS = `
.orx-seat{box-sizing:border-box;min-width:0;flex:1 1 0}
/* The Evoxt traffic meter owns the left half while this seat is mounted. */
.evoxt-traffic-seat{grid-row:-2 / -1 !important;grid-column:1 / 2 !important;flex:1 1 0 !important}
[class*="footArea"]:not(:has(.evoxt-traffic-seat)) .orx-seat{grid-column:1 / -1 !important}
.orx-meter{display:flex;flex-direction:column;justify-content:center;gap:3px;width:100%;height:36px;
  margin:0;padding:0 10px;box-sizing:border-box;border:0;border-radius:8px;background:none;cursor:pointer;font:inherit}
.orx-meter:hover{background:var(--dsw-alias-interactive-bg-hover)}
.orx-meter:focus-visible,.orx-dialog :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.orx-line{display:flex;width:100%;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;line-height:1}
.orx-key{flex:none;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.orx-value{flex:1 1 auto;min-width:0;font-size:12px;font-variant-numeric:tabular-nums;text-align:right;
  color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.orx-value[data-setup="true"]{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.orx-sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.orx-track{width:100%;height:3px;border-radius:999px;overflow:hidden;
  background:color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent)}
.orx-fill{display:block;height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary);transition:width .35s ease}
.orx-meter[data-tone="warn"] .orx-fill{background:var(--dsw-alias-state-warn-primary)}
.orx-meter[data-tone="error"] .orx-fill{background:var(--dsw-alias-state-error-primary)}
.orx-meter[data-stale="true"] .orx-fill{opacity:.4}
.orx-meter[data-stale="true"] .orx-value{color:var(--dsw-alias-label-tertiary)}
@media(prefers-reduced-motion:reduce){.orx-fill{transition:none}}
.orx-dialog{width:min(420px, calc(100vw - 32px));box-sizing:border-box;max-height:calc(100dvh - 32px);overflow:auto;
  padding:22px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.orx-dialog::backdrop{background:var(--dsw-alias-bg-mask-1)}
.orx-dialog h2{font-size:18px;line-height:1.35;margin:0}
.orx-dialog p{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.orx-dialog p[role="alert"]{color:var(--dsw-alias-state-error-primary)}
.orx-dialog a{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px}
.orx-dialog form,.orx-dialog label{display:grid;gap:12px}
.orx-dialog label{gap:4px;font-size:13px}
.orx-dialog input,.orx-dialog button{box-sizing:border-box;min-width:0;padding:8px 10px;border-radius:6px;
  border:1px solid var(--dsw-alias-border-l2);color:inherit;background:var(--dsw-alias-bg-layer-1);font:inherit}
.orx-dialog footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.orx-dialog button:not(:disabled){cursor:pointer}
.orx-dialog button[type="submit"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.orx-dialog button:disabled{opacity:.6}
`;

    const diagnosticCodes = new Set(['auth', 'http', 'non-json', 'fields', 'timeout', 'network', 'api', 'internal']);

    /**
     * Translate one diagnostic code, appending the HTTP status when present.
     * @param tr - bound translator.
     * @param fallbackKey - key to use for an unknown code.
     * @param diagnostic - classified host diagnostic.
     * @returns the message.
     */
    function diagnosticText(tr, fallbackKey, diagnostic) {
      const { code, httpStatus } = diagnostic ?? {};
      if (!diagnosticCodes.has(code)) return tr(fallbackKey);
      const message = tr(`diag.${code}`);
      return Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599
        ? `${message} (${tr('diag.httpStatus', { status: httpStatus })})` : message;
    }

    /**
     * Format a dollar amount without hiding small balances.
     * @param value - amount in US dollars.
     * @returns a short currency string.
     */
    function money(value) {
      if (!Number.isFinite(value)) return '—';
      const digits = Math.abs(value) >= 1 ? 2 : Math.abs(value) >= 0.01 ? 3 : 4;
      return `$${value.toFixed(digits)}`;
    }

    /**
     * Build the sidebar-foot seat component.
     * @param tr - translate function bound to this namespace.
     * @returns the registered React component.
     */
    function seat(tr) {
      return function Seat({ wide }) {
        return wide === false ? null : h(SeatMeter, { tr });
      };
    }

    function SeatMeter({ tr }) {
      const [view, setView] = React.useState(null);
      const [offline, setOffline] = React.useState(false);
      const [revision, reload] = React.useReducer(count => count + 1, 0);
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState(null);
      const dialog = React.useRef(null);
      const keyInput = React.useRef(null);
      const post = React.useRef(null);
      const dialogTitle = React.useId();
      const formStatus = React.useId();
      React.useEffect(() => () => post.current?.abort(), []);
      React.useEffect(() => {
        let current;
        let timer;
        const stop = () => {
          clearTimeout(timer);
          current?.abort();
        };
        async function load() {
          stop();
          if (document.hidden) return;
          const controller = new AbortController();
          current = controller;
          let delay = 30_000;
          try {
            const response = await fetch(URL, {
              cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
            });
            if (!response.ok) throw new Error('offline');
            const data = await response.json();
            if (controller.signal.aborted) return;
            setView(data);
            setOffline(false);
            if (data.retrying || data.status === 'waiting') delay = 2000;
            else if (data.diagnostic && data.nextPollAt > Date.now()) {
              delay = Math.min(delay, Math.max(2000, data.nextPollAt - Date.now() + 250));
            }
          } catch {
            if (!controller.signal.aborted) setOffline(true);
          } finally {
            if (!controller.signal.aborted) timer = setTimeout(load, delay);
          }
        }
        document.addEventListener('visibilitychange', load);
        void load();
        return () => { stop(); document.removeEventListener('visibilitychange', load); };
      }, [revision]);

      async function submit(event) {
        event.preventDefault();
        if (post.current) return;
        const controller = new AbortController();
        post.current = controller;
        const form = event.currentTarget;
        setError(null);
        setSaving(true);
        try {
          const response = await fetch(URL, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
          });
          if (controller.signal.aborted) return;
          const data = await response.json().catch(() => null);
          if (controller.signal.aborted) return;
          if (!response.ok || !data) {
            const code = data?.error;
            setError({
              key: code === 'invalid' ? 'invalid' : code === 'unauthorized' ? 'unauthorized' : 'saveFailed',
              diagnostic: data?.diagnostic, retryAt: data?.retryAt,
            });
            return;
          }
          setView(data);
          setOffline(false);
          form.reset();
          dialog.current?.close();
          reload();
        } catch {
          if (!controller.signal.aborted) setError({ key: 'saveFailed' });
        } finally {
          post.current = null;
          if (!controller.signal.aborted) setSaving(false);
        }
      }

      const sample = view?.sample;
      const status = view?.status;
      const remaining = sample ? sample.remaining : null;
      const fraction = sample ? (sample.total > 0
        ? Math.max(0, Math.min(1, sample.remaining / sample.total))
        : (sample.remaining > 0 ? 1 : 0)) : null;
      const tone = remaining !== null && remaining <= 0 ? 'error' : fraction !== null && fraction < 0.2 ? 'warn' : 'normal';
      const value = sample ? money(remaining)
        : status === 'unconfigured' ? tr('setupValue') : status === undefined ? '…' : '—';
      const failure = offline || status === 'unauthorized' || status === 'unavailable';
      const date = value => new Date(value).toLocaleString(undefined, {
        timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      });
      const usage = sample && tr(failure ? 'cached' : 'detail', {
        remaining: money(sample.remaining), total: money(sample.total), used: money(sample.used), time: date(sample.sampledAt),
      });
      let stateText;
      if (offline) stateText = tr('offline');
      else if (failure) {
        stateText = status === 'unauthorized' ? tr('unauthorized') : diagnosticText(tr, 'unavailable', view.diagnostic);
        if (view.retrying) stateText += ` ${tr('retry')}`;
        else if (view.nextPollAt) stateText += ` ${tr('nextRetry', { time: date(view.nextPollAt) })}`;
      } else if (status === 'waiting') stateText = tr('waiting');
      else if (status === 'unconfigured') stateText = tr('unconfigured');
      const setup = !sample;
      const aria = sample
        ? tr('aria', { amount: value }) + (failure ? tr('aria.error') : '')
        : tr('aria.setup');
      const details = [tr('title'), usage, stateText, tr('edit')].filter(Boolean);
      const field = h('label', null, tr('keyLabel'), h('input', {
        name: 'apiKey', type: 'password', required: true, maxLength: 512, autoComplete: 'new-password', spellCheck: false, ref: keyInput,
      }));

      return h('div', {
        className: 'orx-seat', style: { gridRow: '-2 / -1', gridColumn: '2 / 3' },
      },
        h('style', null, CSS),
        h('button', {
          type: 'button', className: 'orx-meter', title: details.join('\n'),
          'aria-label': aria, 'aria-haspopup': 'dialog',
          'data-tone': tone, 'data-stale': failure, onClick: () => {
            dialog.current?.showModal();
            keyInput.current?.focus();
          },
        },
        h('span', { className: 'orx-line' },
          h('span', { className: 'orx-key' }, tr('label')),
          h('span', { className: 'orx-value', 'data-setup': setup ? 'true' : 'false' }, value)),
        h('span', { className: 'orx-track', 'aria-hidden': true },
          h('span', { className: 'orx-fill', style: { width: fraction === null || fraction <= 0 ? '0%' : `${Math.max(2, Math.round(fraction * 100))}%` } }))),
        h('span', { className: 'orx-sr', role: 'status' }, stateText ?? ''),
        h('dialog', {
          className: 'orx-dialog', ref: dialog, 'aria-labelledby': dialogTitle, 'aria-describedby': formStatus,
          onCancel: event => { if (saving) event.preventDefault(); },
          onClose: event => { event.currentTarget.querySelector('form')?.reset(); setError(null); },
        }, h('form', { onSubmit: submit, autoComplete: 'off' },
          h('h2', { id: dialogTitle }, tr('setup')),
          h('p', { id: formStatus }, tr('hint'), ' ', h('a', {
            href: 'https://openrouter.ai/settings/keys', target: '_blank', rel: 'noopener noreferrer',
          }, tr('credentials'))),
          usage && h('p', null, usage),
          !usage && stateText && h('p', null, stateText),
          field,
          error && h('p', { role: 'alert' }, error.key === 'unauthorized'
            ? tr('unauthorized') : error.key === 'invalid' ? tr('invalid') : diagnosticText(tr, error.key, error.diagnostic),
          Number.isFinite(error.retryAt) && ` ${tr('saveAfter', { time: date(error.retryAt) })}`),
          h('footer', null,
            h('button', { type: 'button', disabled: saving, onClick: () => dialog.current?.close() }, tr('cancel')),
            h('button', { type: 'submit', disabled: saving }, tr(saving ? 'saving' : 'save'))))));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'openrouter-balance: locale');
        const translate = ctx.locale.bind(NS);
        const tr = (key, vars = {}) => translate(key).replace(/\{(\w+)\}/g, (whole, name) => vars[name] ?? whole);
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'openrouter-balance', order: 95, locale: NS, label: () => tr('title'),
        }, seat(tr)));
      },
    };
  },
});
