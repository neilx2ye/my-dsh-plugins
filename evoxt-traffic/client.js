window.__ModuleLoader__.load({
  id: '@local/evoxt-traffic',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'evoxtTraffic';
    const URL = 'api/evoxt-traffic';
    const EN = {
      title: 'Evoxt traffic', network: 'Network', setup: 'Set up Evoxt',
      hint: 'Use the Username and keys from the Evoxt API Credentials page. On that page, allow the DSH host’s outbound IP address.',
      credentials: 'Open Evoxt API credentials', username: 'API Username', target: 'Service ID or primary IP',
      publicKey: 'API public key', privateKey: 'API private key', save: 'Save', saving: 'Saving…', cancel: 'Cancel',
      edit: 'Click to change the Evoxt connection', invalid: 'Check the Service ID or primary IP and all credential fields.',
      'save-failed': 'Could not save the credentials. Try again.', offline: 'DSH host unreachable.',
      unconfigured: 'Evoxt is not configured.', waiting: 'Waiting for the first Evoxt sample.',
      unauthorized: 'Evoxt denied access. Check the keys, username and permitted outbound IP.',
      unavailable: 'Could not get Evoxt usage.',
      'diag.allowlist': 'Evoxt rejected the request’s IP. Allow the DSH server’s outbound IP on the Evoxt API Credentials page.',
      'diag.account': 'Evoxt did not accept the API Username. Copy it from the Evoxt API Credentials page.',
      'diag.target': 'Evoxt could not find this VPS. Try the numeric Service ID from its details page.',
      'diag.parameters': 'Evoxt reported missing request parameters. If you entered an IP, try the numeric Service ID.',
      'diag.auth': 'Evoxt denied access. Check the username, keys and allowed IPs.',
      'diag.limited': 'Evoxt is limiting requests.',
      cached: 'Last reading: {used} / {total} GB at {time} (Beijing time).',
      retry: 'Retrying automatically.', nextRetry: 'Next retry: {time} (Beijing time).',
      saveAfter: 'Try saving again after {time} (Beijing time).',
      retryShort: 'Retrying', limitedShort: 'Rate limited', deniedShort: 'Denied', timeoutShort: 'Timeout',
      networkShort: 'No connection', serverShort: 'API error', dataShort: 'Invalid data',
      'diag.api-error': 'Evoxt reported an error without a recognized reason.',
      'diag.http': 'The Evoxt API returned an HTTP error.',
      'diag.non-json': 'Evoxt returned a response that is not JSON.',
      'diag.fields': 'The response did not provide usable traffic figures. Total: {total}; used: {used}.',
      'diag.field.missing': 'missing', 'diag.field.invalid': 'invalid format', 'diag.field.valid': 'valid',
      'diag.timeout': 'The DSH server timed out waiting for Evoxt.',
      'diag.network': 'The DSH server could not complete the request to Evoxt.',
      'diag.httpStatus': 'Evoxt HTTP {status}',
      paused: 'Overnight pause (Beijing time). Next check: {time}.',
      pendingOvernight: 'Settings saved. No check yet; next check: {time} (Beijing time).',
      pendingOvernightShort: 'Saved · not checked', pausedShort: 'Paused', waitingShort: 'Pending', failedShort: 'Check failed', offlineShort: 'Offline',
      detail: 'Used {used} / {total} GB · Sampled {time} (Beijing time)',
    };
    const ZH = {
      title: 'Evoxt 流量', network: '网络', setup: '配置 Evoxt',
      hint: '填写 Evoxt API 凭据页的 Username 和密钥，并在该页放行 DSH 宿主的出口 IP。',
      credentials: '打开 Evoxt API 凭据页', username: 'API Username', target: 'Service ID 或主 IP',
      publicKey: 'API 公钥', privateKey: 'API 私钥', save: '保存', saving: '保存中…', cancel: '取消',
      edit: '点击修改 Evoxt 连接设置', invalid: '检查 Service ID 或主 IP，以及各项凭据是否填写正确。',
      'save-failed': '凭据保存失败，请重试。', offline: '无法连接 DSH 宿主。',
      unconfigured: '尚未配置 Evoxt。', waiting: '等待 Evoxt 首次采样。',
      unauthorized: 'Evoxt 拒绝访问，请检查密钥、用户名和放行的出口 IP。',
      unavailable: '未能获取 Evoxt 用量。',
      'diag.allowlist': 'Evoxt 拒绝了请求 IP。请在 Evoxt API 凭据页放行 DSH 服务器的出口 IP。',
      'diag.account': 'Evoxt 没有接受这个 API Username。请从 Evoxt API 凭据页复制该字段。',
      'diag.target': 'Evoxt 找不到这台 VPS。请试用详情页里的数字 Service ID。',
      'diag.parameters': 'Evoxt 报告缺少请求参数。如果填的是 IP，请试用数字 Service ID。',
      'diag.auth': 'Evoxt 拒绝访问，请检查用户名、密钥和放行的出口 IP。',
      'diag.limited': 'Evoxt 暂时限制了请求频率。',
      cached: '上次用量：{used} / {total} GB（北京时间 {time}）。',
      retry: '正在自动重试。', nextRetry: '下次重试：北京时间 {time}。',
      saveAfter: '请在北京时间 {time} 后重新保存。',
      retryShort: '重试中', limitedShort: '限流中', deniedShort: '访问被拒', timeoutShort: '查询超时',
      networkShort: '连接失败', serverShort: '服务异常', dataShort: '数据异常',
      'diag.api-error': 'Evoxt 报告了错误，但没有给出可识别的原因。',
      'diag.http': 'Evoxt 接口返回 HTTP 错误。',
      'diag.non-json': 'Evoxt 返回的不是 JSON。',
      'diag.fields': 'Evoxt 没返回可用的流量数据。总额：{total}；已用：{used}。',
      'diag.field.missing': '缺失', 'diag.field.invalid': '格式不符', 'diag.field.valid': '正常',
      'diag.timeout': 'DSH 等待 Evoxt 响应超时。',
      'diag.network': 'DSH 未能完成到 Evoxt 的请求。',
      'diag.httpStatus': 'Evoxt HTTP {status}',
      paused: '夜间暂停查询，下次查询：北京时间 {time}。',
      pendingOvernight: '设置已保存，尚未验证。下次查询：北京时间 {time}。',
      pendingOvernightShort: '已保存，待验证', pausedShort: '夜间暂停', waitingShort: '待查询', failedShort: '查询失败', offlineShort: '离线',
      detail: '已用 {used} / {total} GB · 北京时间 {time} 采样',
    };

    const CSS = `
.evoxt-traffic-seat{box-sizing:border-box;width:100%;min-width:0;flex:1 1 auto}
.evoxt-traffic-meter{display:flex;flex-direction:column;justify-content:center;gap:3px;width:100%;height:36px;
  margin:0;padding:0 10px;box-sizing:border-box;border:0;border-radius:8px;background:none;cursor:pointer;font:inherit}
.evoxt-traffic-meter:hover{background:var(--dsw-alias-interactive-bg-hover)}
.evoxt-traffic-meter:focus-visible,.evoxt-traffic-dialog :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.evoxt-traffic-line{display:flex;width:100%;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;line-height:1}
.evoxt-traffic-key{display:flex;min-width:0;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-secondary);
  white-space:nowrap}
.evoxt-traffic-host{min-width:0;text-overflow:ellipsis;overflow:hidden}
.evoxt-traffic-value{flex:none;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.evoxt-traffic-state{margin-inline-start:5px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.evoxt-traffic-sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.evoxt-traffic-track{width:100%;height:3px;border-radius:999px;overflow:hidden;
  background:color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent)}
.evoxt-traffic-fill{display:block;height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary);transition:width .35s ease}
.evoxt-traffic-meter[data-tone="warn"] .evoxt-traffic-fill{background:var(--dsw-alias-state-warn-primary)}
.evoxt-traffic-meter[data-tone="error"] .evoxt-traffic-fill{background:var(--dsw-alias-state-error-primary)}
.evoxt-traffic-meter[data-stale="true"] .evoxt-traffic-fill{opacity:.5}
.evoxt-traffic-meter[data-stale="true"] .evoxt-traffic-value{color:var(--dsw-alias-label-tertiary)}
@media(prefers-reduced-motion:reduce){.evoxt-traffic-fill{transition:none}}
.evoxt-traffic-dialog{width:min(420px, calc(100vw - 32px));box-sizing:border-box;max-height:calc(100dvh - 32px);overflow:auto;
  padding:22px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.evoxt-traffic-dialog::backdrop{background:var(--dsw-alias-bg-mask-1)}
.evoxt-traffic-dialog h2{font-size:18px;line-height:1.35;margin:0}
.evoxt-traffic-dialog p{margin:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.evoxt-traffic-dialog p[role="alert"]{color:var(--dsw-alias-state-error-primary)}
.evoxt-traffic-dialog a{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:2px}
.evoxt-traffic-dialog form,.evoxt-traffic-dialog label{display:grid;gap:12px}
.evoxt-traffic-dialog label{gap:4px;font-size:13px}
.evoxt-traffic-dialog input,.evoxt-traffic-dialog button{box-sizing:border-box;min-width:0;padding:8px 10px;border-radius:6px;
  border:1px solid var(--dsw-alias-border-l2);color:inherit;background:var(--dsw-alias-bg-layer-1);font:inherit}
.evoxt-traffic-dialog footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.evoxt-traffic-dialog button:not(:disabled){cursor:pointer}
.evoxt-traffic-dialog button[type="submit"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.evoxt-traffic-dialog button:disabled{opacity:.6}
`;

    const diagnosticCodes = new Set([
      'allowlist', 'account', 'target', 'parameters', 'auth', 'api-error', 'http', 'non-json', 'fields', 'timeout', 'network',
    ]);
    function failureCaption({ status, diagnostic, retrying }) {
      if (retrying) return 'retryShort';
      if (status === 'unauthorized') return 'deniedShort';
      const { code, httpStatus } = diagnostic ?? {};
      if (httpStatus === 429) return 'limitedShort';
      if (httpStatus >= 500) return 'serverShort';
      if (httpStatus === 408 || code === 'timeout') return 'timeoutShort';
      if (code === 'network') return 'networkShort';
      if (code === 'fields' || code === 'non-json') return 'dataShort';
      return 'failedShort';
    }
    function diagnosticText(tr, key, diagnostic) {
      const { code, httpStatus, total, used } = diagnostic ?? {};
      if (!diagnosticCodes.has(code)) return tr(key);
      const field = status => tr(`diag.field.${['missing', 'invalid', 'valid'].includes(status) ? status : 'invalid'}`);
      const message = tr(httpStatus === 429 ? 'diag.limited' : `diag.${code}`,
        code === 'fields' ? { total: field(total), used: field(used) } : {});
      return Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599
        ? `${message} (${tr('diag.httpStatus', { status: httpStatus })})` : message;
    }

    function meter(tr) {
      return function Seat({ wide }) {
        return wide === false ? null : h(Meter, { tr });
      };
    }

    function Meter({ tr }) {
      const [view, setView] = React.useState(null);
      const [offline, setOffline] = React.useState(false);
      const [revision, reload] = React.useReducer(count => count + 1, 0);
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState(null);
      const dialog = React.useRef(null);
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
            if (data.retrying || (data.status === 'waiting' && data.inWindow)) delay = 2000;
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
              key: ['invalid', 'unauthorized', 'unavailable'].includes(code) ? code : 'save-failed',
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
          if (!controller.signal.aborted) setError({ key: 'save-failed' });
        } finally {
          post.current = null;
          if (!controller.signal.aborted) setSaving(false);
        }
      }

      const sample = view?.sample;
      const used = sample ? sample.used / sample.total : null;
      const status = view?.status;
      const name = sample ? `${sample.host}：${tr('network')}` : tr(status === 'unconfigured' ? 'setup' : 'title');
      const tone = used >= .9 ? 'error' : used >= .7 ? 'warn' : 'normal';
      const percent = used === null ? '—' : `${Math.round(used * 100)}%`;
      const failure = offline || status === 'unavailable' || status === 'unauthorized';
      const date = value => new Date(value).toLocaleString(undefined, {
        timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      });
      const number = value => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
      const usage = sample && tr(failure ? 'cached' : 'detail', {
        used: number(sample.used), total: number(sample.total), time: date(sample.sampledAt),
      });
      const paused = view?.inWindow === false && view.nextPollAt !== null;
      let stateCaption, stateText;
      if (offline) {
        stateCaption = tr('offlineShort');
        stateText = tr('offline');
      } else if (failure) {
        stateCaption = tr(failureCaption(view));
        stateText = diagnosticText(tr, status, view.diagnostic);
        if (view.retrying) stateText += ` ${tr('retry')}`;
        else if (view.nextPollAt) stateText += ` ${tr(paused ? 'paused' : 'nextRetry', { time: date(view.nextPollAt) })}`;
      } else if (paused || status === 'waiting') {
        const state = paused ? (status === 'waiting' ? 'pendingOvernight' : 'paused') : 'waiting';
        stateCaption = tr(`${state}Short`);
        stateText = tr(state, paused ? { time: date(view.nextPollAt) } : {});
      }
      const details = [name, usage, stateText, tr('edit')].filter(Boolean);
      const field = (key, type = 'text', maxLength = 256) => h('label', null, tr(key), h('input', {
        name: key, type, maxLength, required: true, autoComplete: type === 'password' ? 'new-password' : 'off', spellCheck: false,
      }));

      // The device usage plugin uses explicit grid rows 1 and 2. With no
      // template rows, line -1 is line 1; this gives us the preceding row.
      return h('div', { className: 'evoxt-traffic-seat', style: { gridRow: '-2 / -1', gridColumn: '1 / -1' } },
        h('style', null, CSS),
        h('button', {
          type: 'button', className: 'evoxt-traffic-meter', title: details.join('\n'),
          'aria-label': [name, used !== null ? percent : null, stateText].filter(Boolean).join(' · '), 'aria-haspopup': 'dialog',
          'data-tone': tone, 'data-stale': failure, onClick: () => dialog.current?.showModal(),
        },
        h('span', { className: 'evoxt-traffic-line' },
          h('span', { className: 'evoxt-traffic-key' }, sample
            ? [h('span', { key: 'hostname', className: 'evoxt-traffic-host' }, sample.host), `：${tr('network')}`]
            : h('span', { className: 'evoxt-traffic-host' }, name)),
          h('span', { className: 'evoxt-traffic-value' },
            (used !== null || !stateCaption) && percent,
            stateCaption && h('span', { className: 'evoxt-traffic-state' }, stateCaption))),
        h('span', { className: 'evoxt-traffic-track', 'aria-hidden': true },
          h('span', { className: 'evoxt-traffic-fill', style: { width: `${used > 0 ? Math.min(100, Math.max(2, Math.round(used * 100))) : 0}%` } }))),
        h('span', { className: 'evoxt-traffic-sr', role: 'status' }, stateText),
        h('dialog', {
          className: 'evoxt-traffic-dialog', ref: dialog, 'aria-labelledby': dialogTitle, 'aria-describedby': formStatus,
          onCancel: event => { if (saving) event.preventDefault(); },
          onClose: event => { event.currentTarget.querySelector('form')?.reset(); setError(null); },
        }, h('form', { onSubmit: submit, autoComplete: 'off' },
          h('h2', { id: dialogTitle }, tr('setup')),
          !saving && !error && failure && h('p', { role: 'status' }, [stateText, usage].filter(Boolean).join(' ')),
          h('p', { id: formStatus }, tr('hint'), ' ', h('a', {
            href: 'https://console.evoxt.com/apicredentials.php', target: '_blank', rel: 'noopener noreferrer',
          }, tr('credentials'))),
          field('username'), field('target', 'text', 64), field('publicKey', 'password', 512), field('privateKey', 'password', 512),
          error && h('p', { role: 'alert' }, diagnosticText(tr, error.key, error.diagnostic),
            Number.isFinite(error.retryAt) && ` ${tr('saveAfter', { time: date(error.retryAt) })}`),
          h('footer', null,
            h('button', { type: 'button', disabled: saving, onClick: () => dialog.current?.close() }, tr('cancel')),
            h('button', { type: 'submit', disabled: saving }, tr(saving ? 'saving' : 'save'))))));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'evoxt-traffic: locale');
        const translate = ctx.locale.bind(NS);
        const tr = (key, vars = {}) => translate(key).replace(/\{(\w+)\}/g, (whole, name) => vars[name] ?? whole);
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'evoxt-traffic', order: 90, locale: NS, label: () => tr('title'),
        }, meter(tr)));
      },
    };
  },
});
