window.__ModuleLoader__.load({
  id: '@local/weixin-bridge',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ns = 'weixinBridge';
    const dict = {
      zh: {
        title: '微信 Bot', intro: '用手机微信扫码绑定 Bot。绑定后，在微信里给 Bot 发一条文字消息，DSH 就会在同一私聊里回复。',
        scope: '仅响应扫码账号的私聊文字，不读群聊、不执行智能体工具。',
        identityLabel: '回复的智能体身份', identityDefault: 'DSH 默认（不绑定身份）', identitySave: '保存身份绑定', identitySaved: '已保存，从下一条处理的微信消息起生效。',
        identityHelp: '可在扫码前或绑定后更换，无需重新扫码。每个身份有独立的微信会话，不会接续网页聊天。', identityEmpty: '还没有身份。请先在「个人智能体」中创建一个。', identityProviderMissing: '请先更新并启用「个人智能体」插件。',
        identityUnsaved: '尚未保存。保存前仍使用原来的绑定。',
        'identity-unavailable': '选中的身份不可用。请选择另一个身份，或明确切回 DSH 默认。',
        login: '生成二维码', renew: '重新生成二维码', unlink: '解除绑定', confirmUnlink: '解除后 DSH 将停止接收微信消息，但会保留已有会话。确定解除？',
        cancel: '取消', confirm: '确认解除', refresh: '重试读取状态', qrAlt: '微信 Bot 绑定二维码', qrHelp: '请打开手机微信扫一扫，扫描此二维码并在微信里确认。不要转发二维码。',
        codeLabel: '微信显示的验证码', check: '提交验证码', 'code-timeout': '微信没有确认验证码，若手机仍显示验证码，请重试。',
        test: '用扫码的微信账号给刚绑定的 Bot 发一句「你好」来测试。', received: '最近收到消息', replied: '最近发出回复', qrError: '二维码未能显示，请重新生成。',
        loading: '正在读取微信状态…', unlinked: '未绑定', 'requesting-qr': '正在请求二维码…', wait: '等待扫码', scaned: '已扫码，请到微信确认',
        need_verifycode: '请输入微信显示的验证码', verifying: '正在验证…', binding: '正在保存绑定…', connecting: '已绑定，正在建立消息连接…', connected: '已连接 · 正在接收微信消息', retrying: '连接暂时中断，正在重试…',
        expired: '二维码已过期，请重新生成', 'session-expired': '微信登录已失效，请重新扫码', verify_code_blocked: '验证尝试受限，请重新生成二维码',
        binded_redirect: '微信提示此 Bot 已在其他客户端绑定，请在微信中解除旧绑定后重试', 'missing-owner': '微信未返回可验证的扫码账号，未启用消息接收',
        unlinking: '正在解除绑定…', error: '连接操作失败', unknown: '无法读取连接状态',
        'status-error': '无法读取状态，请重试。', 'login-error': '无法完成微信登录，请重新生成二维码。', 'storage-error': '无法读写 DSH 的微信绑定，请检查当前 profile。',
        'poll-error': '微信消息接口暂时不可用。', 'reply-error': '未能发出上一条回复。', 'invalid-code': '请输入微信显示的数字验证码。', 'code-not-requested': '当前二维码未要求验证码。',
        'already-linked': '已有一个正在运行的微信连接；请先解除绑定。', busy: '正在处理，请稍后重试。', forbidden: '当前页面无权修改微信绑定。', 'operation-error': '操作失败，请稍后重试。',
      },
      en: {
        title: 'WeChat bot', intro: 'Scan with WeChat on your phone. After linking, send the bot a text message to get a DSH reply in the same chat.',
        scope: 'Answers only text DMs from the account that scanned the code. No group chats or agent tools.',
        identityLabel: 'Replying agent identity', identityDefault: 'DSH default (no identity)', identitySave: 'Save identity binding', identitySaved: 'Saved. Applies to the next message handled.',
        identityHelp: 'Change this before or after linking, without scanning again. Each identity uses a separate WeChat conversation, not its Web chat.', identityEmpty: 'No identities yet. Create one in Personal Agent first.', identityProviderMissing: 'Update and enable the Personal Agent plugin to choose an identity.',
        identityUnsaved: 'Unsaved. The current binding stays active until you save.',
        'identity-unavailable': 'This identity is unavailable. Choose another identity or explicitly switch to the DSH default.',
        login: 'Generate QR code', renew: 'Generate a new QR code', unlink: 'Unlink', confirmUnlink: 'Unlinking stops incoming WeChat messages. Existing DSH conversations are kept. Unlink?',
        cancel: 'Cancel', confirm: 'Confirm unlink', refresh: 'Retry checking status', qrAlt: 'WeChat bot linking QR code', qrHelp: 'Open Scan in WeChat, scan this code and confirm on your phone. Do not share the code.',
        codeLabel: 'Verification code shown in WeChat', check: 'Submit code', 'code-timeout': 'WeChat did not confirm the code. Retry if the code is still shown in WeChat.',
        test: 'From the account that scanned the code, send the newly linked bot a message to test it.', received: 'Last message received', replied: 'Last reply sent', qrError: 'Could not display the QR code. Generate another one.',
        loading: 'Checking WeChat status…', unlinked: 'Not linked', 'requesting-qr': 'Requesting QR code…', wait: 'Waiting for scan', scaned: 'Scanned. Confirm in WeChat.',
        need_verifycode: 'Enter the verification code from WeChat', verifying: 'Verifying…', binding: 'Saving WeChat link…', connecting: 'Linked. Connecting to WeChat…', connected: 'Connected · receiving WeChat messages', retrying: 'Connection interrupted. Retrying…',
        expired: 'QR code expired. Generate another code.', 'session-expired': 'WeChat sign-in expired. Scan again.', verify_code_blocked: 'Verification was blocked. Generate another code.',
        binded_redirect: 'WeChat reports this bot is linked elsewhere. Remove the old link in WeChat and try again.', 'missing-owner': 'WeChat did not return a verifiable owner. Message reception was not enabled.',
        unlinking: 'Unlinking…', error: 'Connection operation failed', unknown: 'Connection status unavailable',
        'status-error': 'Cannot read the status. Try again.', 'login-error': 'Could not complete WeChat sign-in. Generate another code.', 'storage-error': 'Could not read or write the WeChat link. Check this DSH profile.',
        'poll-error': 'The WeChat message API is temporarily unavailable.', 'reply-error': 'Could not send the last reply.', 'invalid-code': 'Enter the numeric verification code shown in WeChat.', 'code-not-requested': 'The current QR code does not require a verification code.',
        'already-linked': 'A WeChat connection is already running. Unlink it first.', busy: 'Another operation is running. Try again shortly.', forbidden: 'This page cannot change the WeChat link.', 'operation-error': 'The operation failed. Try again shortly.',
      },
    };
    const style = `
.wxb{max-width:38rem;display:grid;justify-items:start;gap:14px;padding:4px 0 24px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55}
.wxb :is(h2,p){margin:0}.wxb h2{font-size:18px;line-height:1.4}.wxb-secondary{color:var(--dsw-alias-label-secondary)}
.wxb-actions,.wxb-form{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.wxb-code{display:grid;justify-items:start;gap:10px}
.wxb-qr{display:block;width:min(100%,248px);height:auto;aspect-ratio:1;border-radius:8px}
.wxb :is(button,input,select){box-sizing:border-box;min-height:34px;padding:5px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.wxb input{width:9rem}.wxb button:not(:disabled){cursor:pointer}.wxb button:not(:disabled):hover{background:var(--dsw-alias-bg-layer-2)}.wxb button:disabled{opacity:.55}
.wxb button.wxb-primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}.wxb button.wxb-primary:not(:disabled):hover{filter:brightness(.9)}
.wxb button.wxb-danger,.wxb-error{color:var(--dsw-alias-state-error-primary)}
.wxb :is(input,button,select):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.wxb-binding{display:grid;gap:8px;max-width:100%}.wxb-binding label{font-weight:600}.wxb-binding select{min-width:0;max-width:100%}
`;
    async function api(action, signal, body) {
      const isGet = action === 'state';
      const response = await fetch(`api/weixin-bridge/${action}`, {
        method: isGet ? 'GET' : 'POST', credentials: 'same-origin',
        signal: AbortSignal.any([signal, AbortSignal.timeout(isGet ? 6000 : 12000)]), cache: 'no-store',
        ...(isGet ? {} : { headers: { 'x-dsh-weixin': '1', 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || typeof payload?.phase !== 'string') throw new Error(payload?.code ?? 'operation-error');
      return payload;
    }

    function Section({ tr: t }) {
      const [state, setState] = React.useState({ phase: 'loading' });
      const [readError, setReadError] = React.useState(false);
      const [error, setError] = React.useState('');
      const [code, setCode] = React.useState('');
      const [identityDraft, setIdentityDraft] = React.useState(null);
      const [identitySaved, setIdentitySaved] = React.useState(false);
      const [badQr, setBadQr] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [confirm, setConfirm] = React.useState(false);
      const [refresh, setRefresh] = React.useState(0);
      const pending = React.useRef(null);
      const currentGeneration = React.useRef(0);
      React.useEffect(() => {
        const controller = new AbortController();
        let timer;
        async function poll() {
          const generation = currentGeneration.current;
          try {
            const value = await api('state', controller.signal);
            if (!controller.signal.aborted && generation === currentGeneration.current && !pending.current) {
              setState(value);
              setReadError(false);
            }
          } catch {
            if (!controller.signal.aborted && generation === currentGeneration.current && !pending.current) setReadError(true);
          } finally {
            if (!controller.signal.aborted) timer = setTimeout(poll, 1250);
          }
        }
        void poll();
        return () => { controller.abort(); clearTimeout(timer); };
      }, [refresh]);
      React.useEffect(() => () => pending.current?.abort(), []);
      const run = async (action) => {
        if (pending.current) return;
        const controller = new AbortController();
        currentGeneration.current++;
        pending.current = controller;
        setBusy(true);
        setError('');
        try {
          const body = action === 'code' ? { code } : action === 'identity' ? { identityId: identityDraft } : undefined;
          const value = await api(action, controller.signal, body);
          if (controller.signal.aborted) return;
          setState(value);
          if (action === 'identity') {
            setIdentityDraft(null);
            setIdentitySaved(true);
          } else if (action !== 'code') setCode('');
          setConfirm(false);
          setReadError(false);
        } catch (failure) {
          if (!controller.signal.aborted) {
            const key = failure.message;
            setError(Object.hasOwn(dict.en, key) ? key : 'operation-error');
            if (failure.name === 'TimeoutError') {
              setReadError(true);
              setRefresh((n) => n + 1);
            }
          }
        } finally {
          pending.current = null;
          if (!controller.signal.aborted) setBusy(false);
        }
      };
      const { phase, linked, qrImage, lastError, scanning, receivedAt, repliedAt, identities = [], identityId = '', identityUnavailable, identityProvider } = state;
      const selection = identityDraft ?? identityId;
      const selectionUnavailable = selection !== '' && !identities.some((identity) => identity.id === selection);
      const canLogin = ['unlinked', 'wait', 'scaned', 'need_verifycode', 'expired', 'session-expired', 'verify_code_blocked', 'binded_redirect', 'missing-owner', 'error'].includes(phase);
      const canUnlink = linked && !scanning;
      const time = (value) => new Date(value).toLocaleString();
      return h('section', { className: 'wxb' },
        h('style', null, style),
        h('h2', null, t('title')),
        h('p', { className: 'wxb-secondary' }, t('intro')),
        !readError && phase !== 'loading' && h('form', { className: 'wxb-binding', onSubmit: (event) => { event.preventDefault(); if (selection !== identityId && !selectionUnavailable) void run('identity'); } },
          h('label', { htmlFor: 'wxb-identity' }, t('identityLabel')),
          h('p', { id: 'wxb-identity-help', className: 'wxb-secondary' }, t('identityHelp')),
          h('div', { className: 'wxb-form' },
            h('select', { id: 'wxb-identity', 'aria-describedby': 'wxb-identity-help', value: selection, disabled: busy || confirm, onChange: (event) => { setIdentityDraft(event.target.value); setIdentitySaved(false); setError(''); } },
              h('option', { value: '' }, t('identityDefault')),
              selectionUnavailable && h('option', { value: selection, disabled: true }, t('identity-unavailable')),
              identities.map(({ id, name, role }) => h('option', { value: id, key: id }, role ? `${name} · ${role}` : name))),
            h('button', { type: 'submit', disabled: busy || confirm || selection === identityId || selectionUnavailable }, t('identitySave'))),
          identityUnavailable && h('p', { className: 'wxb-error', role: 'alert' }, t('identity-unavailable')),
          identities.length === 0 && h('p', { className: 'wxb-secondary' }, t(identityProvider ? 'identityEmpty' : 'identityProviderMissing')),
          selection !== identityId && h('p', { className: 'wxb-secondary', role: 'status' }, t('identityUnsaved')),
          identitySaved && h('p', { role: 'status' }, t('identitySaved'))),
        h('p', { role: 'status' }, t(readError ? 'unknown' : Object.hasOwn(dict.en, phase) ? phase : 'unknown')),
        (readError || error || lastError) && h('p', { className: 'wxb-error', role: 'alert' }, t(error || (readError ? 'status-error' : Object.hasOwn(dict.en, lastError) ? lastError : 'operation-error'))),
        !readError && typeof qrImage === 'string' && qrImage.startsWith('data:image/png;base64,') && h('div', { className: 'wxb-code' },
          qrImage === badQr ? h('p', { className: 'wxb-error', role: 'alert' }, t('qrError')) : h('img', { className: 'wxb-qr', src: qrImage, width: 248, height: 248, alt: t('qrAlt'), onError: () => setBadQr(qrImage) }),
          qrImage !== badQr && h('p', { className: 'wxb-secondary' }, t('qrHelp'))),
        !readError && ['connecting', 'connected'].includes(phase) && h('p', { className: 'wxb-secondary' }, t('test')),
        !readError && receivedAt && h('p', null, `${t('received')} · ${time(receivedAt)}`),
        !readError && repliedAt && h('p', null, `${t('replied')} · ${time(repliedAt)}`),
        !readError && phase === 'need_verifycode' && h('form', { className: 'wxb-form', onSubmit: (event) => { event.preventDefault(); void run('code'); } },
          h('label', { htmlFor: 'wxb-code' }, t('codeLabel')),
          h('input', { id: 'wxb-code', type: 'text', autoComplete: 'one-time-code', inputMode: 'numeric', maxLength: 8, value: code, onChange: (event) => setCode(event.target.value.replace(/[^0-9]/g, '')) }),
          h('button', { type: 'submit', disabled: busy || code.length < 4 }, t('check'))),
        confirm && !readError && h('p', null, t('confirmUnlink')),
        h('div', { className: 'wxb-actions' },
          readError && h('button', { type: 'button', disabled: busy, onClick: () => setRefresh((n) => n + 1) }, t('refresh')),
          !readError && !confirm && canLogin && h('button', { className: 'wxb-primary', type: 'button', disabled: busy, onClick: () => { setCode(''); setBadQr(null); void run('login'); } }, t(phase === 'unlinked' ? 'login' : 'renew')),
          !readError && !confirm && scanning && h('button', { type: 'button', disabled: busy, onClick: () => void run('cancel') }, t('cancel')),
          !readError && !confirm && canUnlink && h('button', { type: 'button', disabled: busy || ['binding', 'unlinking'].includes(phase), onClick: () => setConfirm(true) }, t('unlink')),
          !readError && confirm && h('button', { type: 'button', disabled: busy, onClick: () => setConfirm(false) }, t('cancel')),
          !readError && confirm && h('button', { className: 'wxb-danger', type: 'button', disabled: busy, onClick: () => void run('unlink') }, t('confirm'))),
        h('p', { className: 'wxb-secondary' }, t('scope')));
    }
    function Icon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 3v-3H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 11h8' }));
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, dict), 'weixin-bridge: locale');
        const t = ctx.locale.bind(ns);
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'weixin-bot', order: 36, label: () => t('title'), locale: ns, inject: () => ({ tr: t }) }, Section));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'weixin-bot', locale: ns }, Icon));
      },
    };
  },
});
