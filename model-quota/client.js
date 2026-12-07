/**
 * Show quota for the provider selected in this session's model picker.
 * Account credentials stay on the Host; the composer only receives readings.
 */

window.__ModuleLoader__.load({
  id: '@local/model-quota',
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;

    /** Dictionary namespace owned by this plugin. */
    const NS = 'modelQuota';
    /** Composer dock the pill joins, next to `activity` and `usage`. */
    const SLOT = 'conversation.composer.dock';
    /** Host route returning the subscription windows. */
    const QUOTA_PATH = 'api/model-quota';
    /** Refresh cadence while the page is visible. */
    const POLL_MS = 60_000;
    /** Countdown cadence while the panel is open. */
    const TICK_MS = 1_000;
    const KIMI_CONSOLE = 'https://www.kimi.com/code/console';

    const EN = {
      'pill.remaining': '{provider} {percent}% left',
      'pill.kimiRemaining': 'Kimi {label} {percent}% left',
      'pill.window': '{label} {percent}%',
      'pill.quota': '{provider} quota',
      'panel.loading': 'Reading quota…',
      'panel.unavailable': 'Quota is temporarily unavailable.',
      'panel.requestFailed': 'Could not reach the DSH quota service. Check your connection and retry.',
      'panel.dshAuth': 'DSH denied the quota request (HTTP {status}). Reload the page and check your DSH login.',
      'panel.dshHttp': 'The DSH quota service returned HTTP {status}.',
      'panel.badResponse': 'The DSH quota response was not recognized. Reload the page and retry.',
      'panel.kimiKey': 'Kimi did not allow this API key to read subscription quota. Check the Kimi Code Console for your remaining quota.',
      'panel.kimiMissingKey': 'No API key is configured for this Kimi route.',
      'panel.kimiConsole': 'Open Kimi Code Console',
      'label.monthTotal': 'Monthly total',
      'label.monthCode': 'Monthly coding',
      'panel.plan': 'Plan · {plan}',
      'panel.window': '{label} window',
      'panel.remaining': '{percent}% left',
      'panel.used': '{percent}% used',
      'panel.resetsIn': 'resets in',
      'panel.resetsAt': 'at {time}',
      'panel.exhausted': 'Limit reached — requests may fail until the window resets.',
      'panel.credits': 'Extra credits are available on this account.',
      'panel.updated': 'read {time}',
      'panel.refresh': 'Refresh now',
      'panel.refreshing': 'Refreshing…',
      'panel.stale': 'Not signed in to Codex yet, so there is no quota to show.',
      'panel.expired': 'The Codex grant expired and could not be renewed — sign in again in Settings → Models.',
      'panel.unauthorized': 'ChatGPT refused the grant and the renewal failed — sign in again in Settings → Models.',
      'panel.network': 'Could not reach the ChatGPT usage endpoint.',
      'panel.upstream': 'The ChatGPT usage endpoint answered unusably.',
      'panel.close': 'Close',
      'label.fiveHours': '5h',
      'label.week': 'week',
      'label.days': '{days}d',
    };

    const ZH = {
      'pill.remaining': '{provider} 剩 {percent}%',
      'pill.kimiRemaining': 'Kimi {label}剩 {percent}%',
      'pill.window': '{label} {percent}%',
      'pill.quota': '{provider} 额度',
      'panel.loading': '正在读取额度…',
      'panel.unavailable': '暂时无法读取额度。',
      'panel.requestFailed': '无法连接 DSH 额度服务，请检查网络后重试。',
      'panel.dshAuth': 'DSH 拒绝了额度请求（HTTP {status}）。请刷新网页并检查 DSH 登录状态。',
      'panel.dshHttp': 'DSH 额度服务返回 HTTP {status}。',
      'panel.badResponse': '无法识别 DSH 的额度响应，请刷新网页后重试。',
      'panel.kimiKey': 'Kimi 不允许当前 API Key 读取订阅额度，请到 Kimi Code 控制台查看。',
      'panel.kimiMissingKey': '此 Kimi 路由尚未配置 API Key。',
      'panel.kimiConsole': '打开 Kimi Code 控制台',
      'label.monthTotal': '月总额度',
      'label.monthCode': '每月编程额度',
      'panel.plan': '方案 · {plan}',
      'panel.window': '{label}窗口',
      'panel.remaining': '剩 {percent}%',
      'panel.used': '已用 {percent}%',
      'panel.resetsIn': '距重置',
      'panel.resetsAt': '重置于 {time}',
      'panel.exhausted': '额度已用尽，重置前请求可能失败。',
      'panel.credits': '这个账号还有额外额度可用。',
      'panel.updated': '读取于 {time}',
      'panel.refresh': '立即刷新',
      'panel.refreshing': '刷新中…',
      'panel.stale': '尚未登录 Codex，没有可显示的额度。',
      'panel.expired': 'Codex 授权过期且续期失败 —— 请到 设置 → 模型 重新登录。',
      'panel.unauthorized': 'ChatGPT 拒绝了授权，自动续期也没成功 —— 请到 设置 → 模型 重新登录。',
      'panel.network': '连不上 ChatGPT 的用量接口。',
      'panel.upstream': 'ChatGPT 用量接口返回了无法解析的内容。',
      'panel.close': '关闭',
      'label.fiveHours': '5 小时',
      'label.week': '每周',
      'label.days': '{days} 天',
    };

    const STYLE = `
.mq-wrap { display: inline-flex; align-items: center; min-width: 0; }
.mq { display: inline-flex; align-items: center; gap: 5px; min-height: 24px; min-width: 0; font-size: 12px; line-height: 1; color: var(--dsw-alias-label-tertiary); white-space: nowrap; cursor: pointer; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; padding: 2px 4px; font-family: inherit; }
.mq:hover, .mq[aria-expanded=true] { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-interactive-bg-hover); }
.mq-primary { overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 560px) { .mq .mq-secondary, .mq .mq-sep { display: none; } }
.mq:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; border-radius: var(--dsw-radius-xs); }
.mq[data-tone=warn] { color: var(--dsw-alias-state-warn-label); }
.mq[data-tone=danger] { color: var(--dsw-alias-state-error-primary); }
.mq-sep { opacity: 0.55; }
.mq-icon { display: block; flex: none; }
.mq-panel { position: fixed; z-index: 60; width: min(272px, calc(100vw - 16px)); max-height: calc(100dvh - 16px); overflow: auto; box-sizing: border-box; padding: 12px 14px 10px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.45; }
.mq-console { color: var(--dsw-alias-label-primary); text-decoration: underline; }
.mq-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.mq-title { font-size: 12px; font-weight: 500; }
.mq-plan { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.mq-window { padding: 8px 0; border-top: 1px solid var(--dsw-alias-border-l3); }
.mq-window:first-of-type { border-top: 0; padding-top: 0; }
.mq-window-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.mq-window-label { color: var(--dsw-alias-label-secondary); }
.mq-window-value { font-variant-numeric: tabular-nums; }
.mq-window-value[data-tone=warn] { color: var(--dsw-alias-state-warn-label); }
.mq-window-value[data-tone=danger] { color: var(--dsw-alias-state-error-primary); }
.mq-bar { position: relative; height: 4px; margin: 6px 0 5px; border-radius: 999px; background: var(--dsw-alias-border-l3); overflow: hidden; }
.mq-bar-fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: var(--dsw-alias-state-business-primary); }
.mq-bar-fill[data-tone=warn] { background: var(--dsw-alias-state-warn-label); }
.mq-bar-fill[data-tone=danger] { background: var(--dsw-alias-state-error-primary); }
.mq-count { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.mq-count-value { font-family: var(--ds-font-family-code); font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mq-note { margin: 8px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.mq-note[data-tone=danger] { color: var(--dsw-alias-state-error-primary); }
.mq-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l3); }
.mq-updated { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.mq-refresh { font: inherit; font-size: 11px; padding: 4px 8px; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l3); background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; }
.mq-refresh:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.mq-refresh:disabled { opacity: 0.55; cursor: default; }
`;

    /**
     * Fill `{name}` placeholders.
     * @param text - dictionary string.
     * @param vars - replacement values.
     * @returns the rendered string.
     */
    function interpolate(text, vars) {
      return String(text).replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
    }

    /**
     * Render a countdown from milliseconds left.
     * @param ms - milliseconds until the window resets.
     * @returns text such as `4h 10m 32s`, `6d 4h 12m`, or `12s`.
     */
    function countdown(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
      const total = Math.max(0, Math.floor(ms / 1000));
      const days = Math.floor(total / 86400);
      const hours = Math.floor((total % 86400) / 3600);
      const minutes = Math.floor((total % 3600) / 60);
      const seconds = total % 60;
      if (days > 0) return `${days}d ${hours}h ${String(minutes).padStart(2, '0')}m`;
      if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
      return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    }

    /**
     * Format an absolute time in the browser's clock.
     * @param at - epoch milliseconds.
     * @returns a local time, or null when unknown.
     */
    function clockTime(at) {
      if (typeof at !== 'number' || !Number.isFinite(at)) return null;
      return new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    /**
     * Format a reset instant as a local date and time.
     * @param at - epoch milliseconds.
     * @returns a local stamp, or null when unknown.
     */
    function resetTime(at) {
      if (typeof at !== 'number' || !Number.isFinite(at)) return null;
      return new Date(at).toLocaleString(undefined, {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
      });
    }

    /**
     * Localize one window label.
     * @param tr - translate function bound to this namespace.
     * @param label - the Host's neutral label.
     * @returns the displayed label.
     */
    function windowName(tr, label) {
      if (label === '5h') return tr('label.fiveHours');
      if (label === 'week') return tr('label.week');
      if (label === 'monthTotal' || label === 'monthCode') return tr(`label.${label}`);
      const days = /^(\d+)d$/.exec(label);
      if (days !== null) return interpolate(tr('label.days'), { days: days[1] });
      return label;
    }

    /**
     * Tone for one percentage: quiet, warning below 20%, danger at zero.
     * @param remaining - percent left.
     * @returns `warn`, `danger`, or undefined.
     */
    function toneOf(remaining) {
      if (remaining <= 0) return 'danger';
      if (remaining < 20) return 'warn';
      return undefined;
    }

    /**
     * A gauge glyph matching the shipped pills' weight.
     * @returns the icon element.
     */
    function GaugeIcon() {
      return h('svg', {
        className: 'mq-icon',
        width: 12,
        height: 12,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        'aria-hidden': true,
      },
        h('path', { d: 'M2.5 12.5a6.5 6.5 0 1 1 11 0', strokeLinecap: 'round' }),
        h('path', { d: 'M8 9.4 10.6 6.6', strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 10.1, r: 1.05, fill: 'currentColor', stroke: 'none' }));
    }

    /**
     * Build the pill and its countdown panel.
     * @param tr - translate function bound to this namespace.
     * @returns the registered React component.
     */
    function makePill(tr) {
      return function ModelQuotaPill({ provider, providerName, routeGroup }) {
        const [reading, setReading] = React.useState(null);
        const quota = reading?.routeGroup === routeGroup ? reading?.data ?? null : null;
        const [loading, setLoading] = React.useState(false);
        const [open, setOpen] = React.useState(false);
        const show = quota !== null && quota.reason !== 'UNSUPPORTED';
        const showPanel = open && show;
        const [now, setNow] = React.useState(() => Date.now());
        const [anchor, setAnchor] = React.useState(null);
        const inFlight = React.useRef(null);
        const buttonRef = React.useRef(null);
        const panelRef = React.useRef(null);
        const focusPanel = React.useRef(false);

        const load = React.useCallback(async (force) => {
          if (inFlight.current !== null) return;
          const controller = new AbortController();
          inFlight.current = controller;
          setLoading(true);
          try {
            const url = new URL(QUOTA_PATH, document.baseURI);
            url.searchParams.set('provider', provider);
            if (force) url.searchParams.set('fresh', '1');
            const options = {
              cache: 'no-store',
              credentials: 'same-origin',
              signal: controller.signal,
              headers: { accept: 'application/json' },
            };
            const transport = globalThis.__DSH_TRANSPORT__;
            const response = typeof transport?.fetch === 'function'
              ? await transport.fetch(url.href, options)
              : await fetch(url.href, options);
            let data;
            if (!response.ok) {
              const status = response.status;
              data = { available: false, reason: status === 401 || status === 403 ? 'DSH_AUTH' : 'DSH_HTTP', status };
            } else {
              const body = await response.json().catch(() => null);
              // A Host still running the Codex-only route does not tag responses.
              // Never use its reading for Kimi or accept a different explicit provider.
              const legacyCodex = provider === 'openai-codex' && body?.provider === undefined;
              data = typeof body?.available === 'boolean' && (body.provider === provider || legacyCodex)
                ? body : { available: false, reason: 'BAD_RESPONSE' };
            }
            if (!controller.signal.aborted) {
              setReading({ routeGroup, data });
              setNow(Date.now());
            }
          } catch {
            if (!controller.signal.aborted) setReading({ routeGroup, data: { available: false, reason: 'REQUEST_FAILED' } });
          } finally {
            if (inFlight.current === controller) {
              inFlight.current = null;
              setLoading(false);
            }
          }
        }, [provider, routeGroup]);

        React.useEffect(() => {
          let timer = null;
          const start = () => {
            if (timer !== null) return;
            void load(false);
            // Kimi Code is for interactive use: load on activation or a manual refresh only.
            if (provider === 'openai-codex') timer = window.setInterval(() => { void load(false); }, POLL_MS);
          };
          const stop = () => {
            if (timer === null) return;
            window.clearInterval(timer);
            timer = null;
          };
          const onVisibility = () => {
            if (document.visibilityState === 'hidden') stop();
            else start();
          };
          document.addEventListener('visibilitychange', onVisibility);
          if (document.visibilityState !== 'hidden') start();
          return () => {
            inFlight.current?.abort();
            inFlight.current = null;
            stop();
            document.removeEventListener('visibilitychange', onVisibility);
          };
        }, [load, provider]);

        React.useEffect(() => {
          if (!showPanel) return undefined;
          const tick = window.setInterval(() => setNow(Date.now()), TICK_MS);
          return () => window.clearInterval(tick);
        }, [showPanel]);

        const place = React.useCallback(() => {
          const button = buttonRef.current;
          if (button === null) return;
          const rect = button.getBoundingClientRect();
          const width = Math.min(272, window.innerWidth - 16);
          const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
          const top = Math.max(8, rect.top - 12);
          setAnchor({ left, top, maxHeight: top - 8 });
        }, []);

        React.useLayoutEffect(() => {
          if (!showPanel) return undefined;
          place();
          if (focusPanel.current) {
            panelRef.current?.focus({ preventScroll: true });
            focusPanel.current = false;
          }
          const onScroll = () => place();
          window.addEventListener('resize', onScroll);
          window.addEventListener('scroll', onScroll, true);
          return () => {
            window.removeEventListener('resize', onScroll);
            window.removeEventListener('scroll', onScroll, true);
          };
        }, [showPanel, place]);

        React.useEffect(() => {
          if (!showPanel) return undefined;
          const onPointer = (event) => {
            if (panelRef.current?.contains(event.target)) return;
            if (buttonRef.current?.contains(event.target)) return;
            setOpen(false);
          };
          const onKey = (event) => {
            if (event.key !== 'Escape') return;
            if (panelRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
            setOpen(false);
          };
          document.addEventListener('pointerdown', onPointer, true);
          document.addEventListener('click', onPointer, true);
          document.addEventListener('keydown', onKey);
          return () => {
            document.removeEventListener('pointerdown', onPointer, true);
            document.removeEventListener('click', onPointer, true);
            document.removeEventListener('keydown', onKey);
          };
        }, [showPanel]);

        if (!show) return null;

        const available = quota?.available === true;
        const windows = available && Array.isArray(quota.windows) ? quota.windows : [];
        const [primary, secondary] = windows;
        const worst = windows.reduce((low, window) => Math.min(low, window.remainingPercent), 100);
        const tone = quota?.limitReached === true ? 'danger' : toneOf(worst);
        const codex = provider === 'openai-codex';
        const title = tr('pill.quota', { provider: providerName });
        const parts = [primary === undefined ? title : tr(codex ? 'pill.remaining' : 'pill.kimiRemaining', {
          provider: providerName, label: windowName(tr, primary.label), percent: Math.round(primary.remainingPercent),
        })];
        if (secondary !== undefined) parts.push(tr('pill.window', {
          label: windowName(tr, secondary.label), percent: Math.round(secondary.remainingPercent),
        }));

        const reason = quota?.reason;
        const statusText = quota === null ? tr('panel.loading')
          : reason === 'REQUEST_FAILED' ? tr('panel.requestFailed')
          : reason === 'DSH_AUTH' ? tr('panel.dshAuth', { status: quota.status })
          : reason === 'DSH_HTTP' ? tr('panel.dshHttp', { status: quota.status })
          : reason === 'BAD_RESPONSE' ? tr('panel.badResponse')
          : !codex && reason === 'UNAUTHORIZED' ? tr('panel.kimiKey')
          : !codex && reason === 'NO_KEY' ? tr('panel.kimiMissingKey')
          : codex && reason === 'EXPIRED' ? tr('panel.expired')
          : codex && reason === 'UNAUTHORIZED' ? tr('panel.unauthorized')
          : codex && reason === 'NO_GRANT' ? tr('panel.stale')
          : codex && reason === 'NETWORK' ? tr('panel.network')
          : codex && reason === 'UPSTREAM' ? tr('panel.upstream')
          : tr('panel.unavailable');
        const hint = available
          ? windows.filter((window) => typeof window.resetAt === 'number')
            .map((window) => `${windowName(tr, window.label)} ${tr('panel.resetsIn')} ${countdown(window.resetAt - now)}`).join(' · ')
          : statusText;

        const windowRows = windows.map((window) => {
          const remaining = Math.round(window.remainingPercent);
          const windowTone = toneOf(window.remainingPercent);
          const resetAt = window.resetAt;
          const left = typeof resetAt === 'number' ? resetAt - now : null;
          return h('div', { className: 'mq-window', key: `${window.label}-${window.lengthSeconds}` },
            h('div', { className: 'mq-window-head' },
              h('span', { className: 'mq-window-label' }, interpolate(tr('panel.window'), { label: windowName(tr, window.label) })),
              h('span', { className: 'mq-window-value', 'data-tone': windowTone },
                `${interpolate(tr('panel.remaining'), { percent: remaining })} · ${interpolate(tr('panel.used'), { percent: Math.round(window.usedPercent) })}`)),
            h('div', { className: 'mq-bar', role: 'presentation' },
              h('span', { className: 'mq-bar-fill', 'data-tone': windowTone, style: { width: `${Math.max(0, Math.min(100, window.usedPercent))}%` } })),
            left === null ? null : h('div', { className: 'mq-count' },
              h('span', null, tr('panel.resetsIn')),
              h('span', { className: 'mq-count-value' }, countdown(left))),
            resetTime(resetAt) === null ? null : h('div', { className: 'mq-count' },
              h('span', { className: 'mq-count-value' }, interpolate(tr('panel.resetsAt'), { time: resetTime(resetAt) }))));
        });

        const panel = showPanel ? ReactDOM.createPortal(
          h('div', {
            className: 'mq-panel',
            ref: panelRef,
            tabIndex: -1,
            role: 'dialog',
            'aria-label': title,
            style: anchor === null ? { right: 16, bottom: 88 } : { ...anchor, transform: 'translateY(-100%)' },
            onPointerDown: (event) => event.stopPropagation(),
          },
            h('div', { className: 'mq-head' },
              h('span', { className: 'mq-title' }, title),
              h('span', { className: 'mq-plan' }, typeof quota?.plan === 'string' && quota.plan !== ''
                ? tr('panel.plan', { plan: quota.plan })
                : '')),
            available && windowRows.length > 0 ? windowRows : h('p', { className: 'mq-note', role: 'status', 'data-tone': reason === 'EXPIRED' || reason === 'UNAUTHORIZED' ? 'danger' : undefined }, statusText),
            available && quota.limitReached === true ? h('p', { className: 'mq-note', 'data-tone': 'danger' }, tr('panel.exhausted')) : null,
            available && quota.credits?.hasCredits === true ? h('p', { className: 'mq-note' }, tr('panel.credits')) : null,
            h('div', { className: 'mq-foot' },
              !codex && !available && quota !== null
                ? h('a', { className: 'mq-console', href: KIMI_CONSOLE, target: '_blank', rel: 'noopener noreferrer' }, tr('panel.kimiConsole'))
                : h('span', { className: 'mq-updated' }, available
                  ? tr('panel.updated', { time: clockTime(quota.sampledAt) ?? '—' }) : ''),
              h('button', {
                type: 'button',
                className: 'mq-refresh',
                disabled: loading,
                onClick: () => { void load(true); },
              }, loading ? tr('panel.refreshing') : tr('panel.refresh')))),
          document.body) : null;

        return h('div', { className: 'mq-wrap' },
          h('button', {
            type: 'button',
            ref: buttonRef,
            className: 'mq',
            'data-tone': tone,
            'data-loading': loading ? 'true' : 'false',
            'aria-haspopup': 'dialog',
            'aria-expanded': open ? 'true' : 'false',
            title: hint,
            'aria-label': parts.join(' · '),
            onClick: (event) => {
              if (!open) {
                focusPanel.current = event.detail === 0;
                setNow(Date.now());
                if (!codex) void load(false);
              }
              setOpen(!open);
            },
          },
            h(GaugeIcon, null),
            parts.map((text, index) => h(React.Fragment, { key: `${index}-${text}` },
              index === 0 ? null : h('span', { className: 'mq-sep', 'aria-hidden': true }, '·'),
              h('span', { className: index === 0 ? 'mq-primary' : 'mq-secondary' }, text)))),
          panel);
      };
    }

    return {
      inject: ['slots', 'locale', 'modelDirectories'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'model-quota: dictionaries');
        ctx.effect(() => {
          const tagId = '@local/model-quota/pill.css';
          const existing = document.querySelector(`style[data-plugin-css=${JSON.stringify(tagId)}]`);
          if (existing !== null) existing.remove();
          const tag = document.createElement('style');
          tag.dataset.plugin = '@local/model-quota';
          tag.dataset.pluginCss = tagId;
          tag.textContent = STYLE;
          document.head.appendChild(tag);
          return () => tag.remove();
        }, 'model-quota: styles');

        const tr = (key, vars) => interpolate(ctx.locale.bind(NS)(key), vars ?? {});
        const Pill = makePill(tr);
        function CurrentQuota({ sessionId, directory }) {
          const subscribe = React.useCallback((listener) => directory.subscribe(listener), [directory]);
          const routeGroup = React.useSyncExternalStore(subscribe, () => {
            const { current, routable, groups } = directory.getSnapshot();
            if (routable === false || current === null) return undefined;
            return groups.find((group) => group.id === current.provider);
          });
          const provider = routeGroup?.id;
          const providerName = provider === 'openai-codex' ? 'Codex'
            : provider === 'kimi-coding' ? 'Kimi' : null;
          return providerName === null ? null : h(Pill, { key: `${sessionId}:${provider}`, provider, providerName, routeGroup });
        }
        ctx.slots.inject(SLOT, () => ctx.slots.register({
          name: SLOT, id: 'model-quota', order: 10, locale: NS,
          inject: (sessionId) => ({ directory: ctx.modelDirectories.directoryFor(sessionId).store }),
        }, CurrentQuota));
      },
    };
  },
});