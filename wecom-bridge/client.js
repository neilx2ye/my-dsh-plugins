window.__ModuleLoader__.load({
  id: '@local/wecom-bridge',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ns = 'wecomBridge';
    const guideUrl = 'https://developer.work.weixin.qq.com/document/path/101463';
    const phases = new Set(['loading', 'unlinked', 'connecting', 'connected', 'retrying', 'error', 'unlinking']);
    const messages = {
      zh: {
        title: '企微长连接', intro: '让企业微信智能机器人通过 WebSocket 长连接收发私聊文字，无需公开回调地址。',
        status: '连接状态', loading: '正在读取状态…', unlinked: '未绑定', connecting: '正在连接并认证…', connected: '已连接 · 企微认证通过', retrying: '连接中断，正在重试…', error: '连接失败', unlinking: '正在解除绑定…', unknown: '状态暂不可用', refresh: '刷新状态',
        settings: '连接配置', botId: 'Bot ID', botIdHelp: '来自企业微信智能机器人的长连接配置，不是企业 ID 或自建应用的 AgentId。',
        secret: 'Secret', secretHelp: '填入与 Bot ID 对应的机器人 Secret。', secretStored: '已保存 Secret；留空保留，更换 Bot ID 时必须填入新 Secret。', secretChanged: 'Bot ID 已更换，请同时填入新机器人的 Secret。',
        users: '企微用户 UserID 白名单', usersHelp: '每行一项，最多 100 项，按原始大小写精确匹配。请输入企业微信管理后台通讯录中的成员账号（UserID），不是昵称或手机号。', emptyList: '白名单为空：连接后仍不会响应任何消息。',
        identity: '回复的智能体身份（可选）', identityDefault: 'DSH 默认（不绑定身份）', identityHelp: '身份随连接配置一起保存。企微使用独立会话，不接续网页或其他渠道的聊天记录。', identityEmpty: '没有可选身份，可先在「个人智能体」中创建。', identityProviderMissing: '如需可选身份，请更新并启用「个人智能体」。', identityOptionUnavailable: '原身份已不可用',
        save: '保存并连接', saving: '正在保存…', saved: '配置已保存。认证和收发结果见连接状态。', unsaved: '有未保存的更改。', reset: '放弃更改',
        unlink: '解除绑定', unlinkConfirm: '解除后将断开长连接并清除 DSH 保存的凭据，不会删除企业微信里的机器人。', confirm: '确认解除', cancel: '取消', unlinkedNotice: '已解除绑定。',
        test: '测试收发', testHelp: '连接成功后，用已保存白名单中的成员账号，在企业微信里给机器人私聊发「你好」。', waitingTest: '尚无已接收并回复的测试消息。',
        emptyTest: '不知道自己的 UserID？可先用空白名单连接，再用自己的企业微信账号给机器人私聊发一句文字。消息不会被处理，但这里会显示实际收到的 UserID。',
        ignoredUser: '最近未放行的私聊发送者 UserID', ignoredUserHelp: '此诊断只保留约 5 分钟，不保存消息内容，也不会自动加入白名单。请核对是否为你的测试账号，确认后手动填入白名单并保存。',
        received: '最近收到私聊', replied: '最近发出回复',
        scope: '仅接收白名单成员的私聊文字；忽略群消息及非文字消息，不执行智能体工具。',
        setup: '企业微信后台配置', setup1: '在企业微信管理后台或工作台打开「智能机器人」，创建或编辑一个智能机器人，并让需要测试的成员可以使用它。',
        setup2: '在机器人的 API 配置中选择「长连接」，保存后复制 Bot ID 和 Secret。不要使用群机器人 Webhook 的地址或密钥。',
        setup3: '在管理后台「通讯录」中打开成员详情，复制「账号」（UserID），按每行一项填入白名单。', docs: '企业微信官方长连接文档',
        'status-error': '无法读取连接状态，可刷新重试。', 'operation-error': '操作未完成，请检查配置后重试。', 'invalid-config': '配置无效，请检查 Bot ID、Secret 和成员 UserID。', 'request-timeout': '请求超时，正在刷新状态；请确认后再重试。',
        'invalid-bot-id': '请输入有效的 Bot ID。', 'secret-required': '首次绑定或更换 Bot ID，必须填入对应的 Secret。', 'invalid-secret': 'Secret 无效，请检查并重新填写。', 'invalid-allowed-users': '白名单内容无效，请核对成员 UserID，每行一项。',
        'sdk-unavailable': '企微连接组件不可用，请更新或重新安装插件。', 'connection-replaced': '同一机器人已被其他客户端接管。先断开另一端，再保存并连接。',
        'settings-changed': '配置已在其他页面变更。请放弃旧草稿后，根据当前配置重新编辑。', 'bot-change-reset': '更换机器人时不会沿用旧白名单和身份。请先连接新机器人，再重新设置。', 'reply-open-error': '已收到私聊，但企微未确认首个回复。请稍后重新发一条测试。',
        'identity-unavailable': '所选智能体身份已不可用，请重新选择，或切换到 DSH 默认。', 'storage-error': '无法保存或读取企微配置，请检查当前 DSH 配置。', 'auth-error': '企微认证失败，请核对 Bot ID、Secret 和长连接设置。', 'connection-error': '未能连接到企微，请检查机器人配置和网络。', 'reply-error': '最近一条回复未能发出，请重新发送私聊测试。', 'operation-busy': '有一个操作正在进行，请稍后再试。', forbidden: '当前页面无权修改企微绑定。',
      },
      en: {
        title: 'WeCom long connection', intro: 'Connect a WeCom AI bot over WebSocket for private text messages. No public callback URL is needed.',
        status: 'Connection status', loading: 'Checking status…', unlinked: 'Not linked', connecting: 'Connecting and authenticating…', connected: 'Connected · authenticated by WeCom', retrying: 'Connection interrupted. Retrying…', error: 'Connection failed', unlinking: 'Unlinking…', unknown: 'Status unavailable', refresh: 'Refresh status',
        settings: 'Connection settings', botId: 'Bot ID', botIdHelp: 'Use the ID from the WeCom AI bot’s long-connection settings, not the company ID or a custom app’s AgentId.',
        secret: 'Secret', secretHelp: 'Enter the bot Secret for this Bot ID.', secretStored: 'A Secret is saved. Leave blank to keep it. If you change the Bot ID, enter its new Secret.', secretChanged: 'Enter the new bot’s Secret when changing the Bot ID.',
        users: 'Allowed WeCom UserIDs', usersHelp: 'Enter the exact account (UserID) from each member’s WeCom admin contact entry, one per line, up to 100. Matching is case-sensitive. Do not use a display name or phone number.', emptyList: 'The allowlist is empty. The bot will not answer anyone, even when connected.',
        identity: 'Replying agent identity (optional)', identityDefault: 'DSH default (no identity)', identityHelp: 'The identity is saved with the connection settings. WeCom uses its own conversations, not chat history from the Web or other channels.', identityEmpty: 'No identities yet. Create one in Personal Agent first.', identityProviderMissing: 'Update and enable Personal Agent to choose an identity.', identityOptionUnavailable: 'Previously selected identity is unavailable',
        save: 'Save and connect', saving: 'Saving…', saved: 'Settings saved. Check the connection status for authentication and message activity.', unsaved: 'You have unsaved changes.', reset: 'Discard changes',
        unlink: 'Unlink', unlinkConfirm: 'This disconnects the bot and removes the credentials stored by DSH. It does not delete the bot in WeCom.', confirm: 'Confirm unlink', cancel: 'Cancel', unlinkedNotice: 'WeCom bot unlinked.',
        test: 'Test messaging', testHelp: 'Once connected, send the bot a private text message from a member account on the saved allowlist.', waitingTest: 'No completed message exchange yet.',
        emptyTest: 'Not sure of your UserID? Connect with an empty allowlist, then send the bot a private text message from your own WeCom account. It will not be processed, but the UserID received will appear here.',
        ignoredUser: 'Last sender UserID not on the allowlist', ignoredUserHelp: 'This diagnostic is kept for about 5 minutes, without the message content. Verify that it is your test account before entering it in the allowlist and saving. It is never added automatically.',
        received: 'Last private message received', replied: 'Last reply sent',
        scope: 'Only allowlisted private text messages are accepted. Group and non-text messages are ignored; agent tools are disabled.',
        setup: 'Set up your bot in WeCom', setup1: 'Open AI Bots in the WeCom admin console or Workbench. Create or edit a bot and make it available to the members who need to test it.',
        setup2: 'In the bot’s API settings, select Long connection. Save and copy the Bot ID and Secret. Do not enter a group bot webhook URL or key.',
        setup3: 'In WeCom Admin Contacts, open each member’s details and copy the Account (UserID). Enter one UserID per line in the allowlist.', docs: 'Official WeCom long-connection documentation',
        'status-error': 'Could not read the connection status. Refresh to try again.', 'operation-error': 'The operation did not complete. Check the settings and try again.', 'invalid-config': 'Check the Bot ID, Secret, and member UserIDs.', 'request-timeout': 'The request timed out. Check the refreshed status before retrying.',
        'invalid-bot-id': 'Enter a valid Bot ID.', 'secret-required': 'Enter the Secret that matches the Bot ID when first linking or changing bots.', 'invalid-secret': 'The Secret is invalid. Check and re-enter it.', 'invalid-allowed-users': 'Check the member UserIDs and enter one per line.',
        'sdk-unavailable': 'The WeCom connector is unavailable. Update or reinstall the plugin.', 'connection-replaced': 'Another client took over this bot’s connection. Disconnect that client, then save and connect again.',
        'settings-changed': 'Settings changed in another page. Discard this draft, then edit the current settings.', 'bot-change-reset': 'A replacement bot does not inherit this allowlist or identity. Connect the new bot first, then set them again.', 'reply-open-error': 'A private message arrived, but WeCom did not acknowledge the first reply. Send another message to try again.',
        'identity-unavailable': 'The selected agent identity is unavailable. Choose another identity or switch to the DSH default.', 'storage-error': 'The WeCom settings could not be read or saved. Check this DSH profile.', 'auth-error': 'WeCom authentication failed. Check the Bot ID, Secret, and long-connection settings.', 'connection-error': 'Could not connect to WeCom. Check the bot settings and network.', 'reply-error': 'The last reply could not be sent. Send a new private message to try again.', 'operation-busy': 'An operation is already running. Try again shortly.', forbidden: 'This page cannot change the WeCom binding.',
      },
    };
    // Only known, translated codes may reach the UI. Never expose backend error text.
    const safeCodes = new Map([
      ['invalid-config', 'invalid-config'], ['invalid-bot-id', 'invalid-bot-id'],
      ['missing-secret', 'secret-required'], ['secret-required', 'secret-required'], ['invalid-secret', 'invalid-secret'],
      ['invalid-allowed-users', 'invalid-allowed-users'], ['invalid-allowlist', 'invalid-allowed-users'],
      ['identity-unavailable', 'identity-unavailable'], ['unknown-identity', 'identity-unavailable'],
      ['storage-error', 'storage-error'], ['auth-error', 'auth-error'], ['connection-error', 'connection-error'],
      ['connect-error', 'connection-error'], ['reply-error', 'reply-error'], ['busy', 'operation-busy'], ['forbidden', 'forbidden'],
      ['sdk-unavailable', 'sdk-unavailable'], ['connection-replaced', 'connection-replaced'],
      ['settings-changed', 'settings-changed'], ['bot-change-reset', 'bot-change-reset'], ['reply-open-error', 'reply-open-error'],
    ]);
    const safeMessages = new Set(safeCodes.values());
    const style = `
.wecom-settings{display:grid;gap:22px;max-width:38rem;padding:4px 0 24px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55}
.wecom-settings :is(h2,h3,p,ol,dl,dd){margin:0}.wecom-settings h2{font-size:18px;line-height:1.4}.wecom-settings h3{font-size:14px}
.wecom-settings .wecom-muted{color:var(--dsw-alias-label-secondary)}.wecom-settings .wecom-error{color:var(--dsw-alias-state-error-primary)}
.wecom-settings :is(header,section,form,.wecom-field){display:grid;gap:8px;min-width:0}.wecom-settings form{gap:14px}
.wecom-settings section,.wecom-settings form{border-top:1px solid var(--dsw-alias-border-l2);padding-top:16px}.wecom-settings label{font-weight:600}
.wecom-settings .wecom-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
.wecom-settings :is(button,input,textarea,select){font:inherit;box-sizing:border-box;min-width:0;max-width:100%;min-height:34px;padding:5px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.wecom-settings textarea{resize:vertical}.wecom-settings button:not(:disabled){cursor:pointer}.wecom-settings button:not(:disabled):hover{background:var(--dsw-alias-interactive-bg-hover)}.wecom-settings :disabled{opacity:.6}
.wecom-settings button.wecom-primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}.wecom-settings button.wecom-primary:not(:disabled):hover{filter:brightness(.9)}
.wecom-settings button.wecom-danger{color:var(--dsw-alias-state-error-primary)}.wecom-settings a{color:var(--dsw-alias-brand-primary)}
.wecom-settings :is(button,input,textarea,select,a):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.wecom-settings ol{padding-inline-start:1.4em}.wecom-settings li+li{margin-top:5px}.wecom-settings dl{display:grid;gap:4px}.wecom-settings dl div{display:flex;flex-wrap:wrap;gap:4px 10px}.wecom-settings :is(dd,.wecom-userid){overflow-wrap:anywhere}
`;

    const text = (value) => typeof value === 'string' ? value : '';
    const validUserId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\s\p{Cc}\p{Cf}]/u.test(value);
    function publicState(value) {
      if (!value || !phases.has(value.phase)) return null;
      return {
        phase: value.phase,
        revision: text(value.revision),
        linked: value.linked === true,
        hasSecret: typeof value.hasSecret === 'boolean' ? value.hasSecret : value.linked === true,
        botId: text(value.botId),
        allowedUsers: Array.isArray(value.allowedUsers) ? value.allowedUsers.filter((id) => typeof id === 'string') : [],
        identityId: text(value.identityId),
        identityProvider: value.identityProvider === true,
        identityUnavailable: value.identityUnavailable === true,
        identities: Array.isArray(value.identities) ? value.identities.filter((item) => item && typeof item.id === 'string' && item.id && typeof item.name === 'string')
          .map(({ id, name, role }) => ({ id, name, role: text(role) })) : [],
        lastError: value.lastError ? safeCodes.get(value.lastError) ?? 'connection-error' : '',
        receivedAt: text(value.receivedAt),
        repliedAt: text(value.repliedAt),
        ignoredUserId: validUserId(value.ignoredUserId) ? value.ignoredUserId : '',
      };
    }

    async function api(action, signal, body) {
      const read = action === 'state';
      const headers = { 'x-dsh-wecom': '1', accept: 'application/json' };
      if (!read) headers['content-type'] = 'application/json';
      const response = await fetch(`api/wecom-bridge/${action}`, {
        method: read ? 'GET' : 'POST',
        credentials: 'same-origin', cache: 'no-store', headers,
        signal: AbortSignal.any([signal, AbortSignal.timeout(read ? 6000 : 12000)]),
        ...(read ? {} : { body: JSON.stringify(body ?? {}) }),
      });
      const payload = await response.json().catch(() => null);
      const state = response.ok && publicState(payload);
      if (!state) throw Object.assign(new Error('WeCom request failed'), { code: safeCodes.get(payload?.code) ?? 'operation-error' });
      return state;
    }

    function formFrom(state) {
      return { revision: state.revision, botId: state.botId, secret: '', users: state.allowedUsers.join('\n'), identityId: state.identityId };
    }
    function userIds(value) {
      return [...new Set(value.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean))];
    }
    function displayDate(value) {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
    }

    function Section({ tr: t }) {
      const [state, setState] = React.useState(() => publicState({ phase: 'loading' }));
      const [draft, setDraft] = React.useState(null);
      const [requestError, setRequestError] = React.useState('');
      const [readError, setReadError] = React.useState(false);
      const [notice, setNotice] = React.useState('');
      const [busy, setBusy] = React.useState('');
      const [confirm, setConfirm] = React.useState(false);
      const [refresh, setRefresh] = React.useState(0);
      const pending = React.useRef(null);
      const generation = React.useRef(0);
      const confirmCancel = React.useRef(null);
      const unlinkButton = React.useRef(null);

      React.useEffect(() => {
        const controller = new AbortController();
        let timer;
        async function poll() {
          const since = generation.current;
          if (!pending.current) {
            try {
              const next = await api('state', controller.signal);
              if (!controller.signal.aborted && since === generation.current && !pending.current) {
                setState(next);
                setReadError(false);
              }
            } catch {
              if (!controller.signal.aborted && since === generation.current && !pending.current) setReadError(true);
            }
          }
          if (!controller.signal.aborted) timer = setTimeout(poll, 1800);
        }
        void poll();
        return () => { controller.abort(); clearTimeout(timer); };
      }, [refresh]);
      React.useEffect(() => () => pending.current?.abort(), []);
      React.useEffect(() => {
        if (confirm && !state.linked) setConfirm(false);
        else if (confirm) confirmCancel.current?.focus();
      }, [confirm, state.linked]);

      async function run(action, body) {
        if (pending.current) return;
        const controller = new AbortController();
        generation.current++;
        pending.current = controller;
        setBusy(action);
        setRequestError('');
        setNotice('');
        try {
          const next = await api(action, controller.signal, body);
          if (controller.signal.aborted) return;
          setState(next);
          setDraft(null);
          setConfirm(false);
          setReadError(false);
          setNotice(action === 'save' ? 'saved' : 'unlinkedNotice');
        } catch (failure) {
          if (!controller.signal.aborted) {
            const code = failure?.code;
            setRequestError(failure?.name === 'TimeoutError' ? 'request-timeout' : (safeMessages.has(code) ? code : 'operation-error'));
          }
        } finally {
          pending.current = null;
          if (!controller.signal.aborted) {
            setBusy('');
            setRefresh((index) => index + 1);
          }
        }
      }

      const form = draft ?? formFrom(state);
      const allowedUsers = userIds(form.users);
      const normalizedBotId = form.botId.trim();
      const botChanged = state.hasSecret && normalizedBotId !== state.botId;
      const secretRequired = !state.hasSecret || botChanged;
      const invalidIdentity = form.identityId !== '' && !state.identities.some((item) => item.id === form.identityId);
      const secretHelp = botChanged ? 'secretChanged' : state.hasSecret ? 'secretStored' : 'secretHelp';
      const staleDraft = Boolean(draft && draft.revision !== state.revision);
      const canEdit = !!state.revision && state.phase !== 'loading' && state.phase !== 'unlinking' && !readError && !busy && !confirm && !staleDraft;
      const received = displayDate(state.receivedAt);
      const replied = displayDate(state.repliedAt);
      const ignoredUserId = state.linked && !readError ? state.ignoredUserId : '';
      const setField = (name) => (event) => {
        const value = event.target.value;
        setDraft((previous) => {
          const current = previous ?? formFrom(state);
          const resetBotPolicy = name === 'botId' && state.linked && current.botId.trim() !== value.trim();
          return { ...current, ...(resetBotPolicy ? { secret: '', users: '', identityId: '' } : {}), [name]: value };
        });
        setNotice('');
        setRequestError('');
      };
      function save(event) {
        event.preventDefault();
        if (!canEdit || invalidIdentity) return;
        if (!normalizedBotId) { setRequestError('invalid-bot-id'); return; }
        if (secretRequired && !form.secret.trim()) { setRequestError('secret-required'); return; }
        if (allowedUsers.length > 100 || !allowedUsers.every(validUserId)) {
          setRequestError('invalid-allowed-users');
          return;
        }
        void run('save', { revision: form.revision, botId: normalizedBotId, secret: form.secret.trim(), allowedUsers, identityId: form.identityId });
      }
      function cancelUnlink() {
        setConfirm(false);
        // The trigger stays mounted so keyboard focus returns to it.
        unlinkButton.current?.focus();
      }

      return h('section', { className: 'wecom-settings', 'aria-labelledby': 'wecom-heading' },
        h('style', null, style),
        h('header', null, h('h2', { id: 'wecom-heading' }, t('title')), h('p', { className: 'wecom-muted' }, t('intro'))),
        h('section', { 'aria-labelledby': 'wecom-status-heading' },
          h('h3', { id: 'wecom-status-heading' }, t('status')),
          h('div', { className: 'wecom-row' },
            h('p', { role: 'status' }, t(readError ? 'unknown' : state.phase)),
            h('button', { type: 'button', disabled: !!busy, onClick: () => setRefresh((index) => index + 1) }, t('refresh'))),
          readError && h('p', { className: 'wecom-error', role: 'alert' }, t('status-error')),
          state.lastError && !readError && h('p', { className: 'wecom-error' }, t(state.lastError)),
          requestError && h('p', { className: 'wecom-error', role: 'alert' }, t(requestError)),
          notice && h('p', { role: 'status' }, t(notice))),
        state.phase !== 'loading' && h('form', { onSubmit: save, autoComplete: 'off', 'aria-labelledby': 'wecom-form-heading' },
          h('h3', { id: 'wecom-form-heading' }, t('settings')),
          h('div', { className: 'wecom-field' },
            h('label', { htmlFor: 'wecom-bot-id' }, t('botId')),
            h('input', { id: 'wecom-bot-id', type: 'text', value: form.botId, onChange: setField('botId'), required: true, maxLength: 256, disabled: !canEdit, autoCapitalize: 'none', spellCheck: false, 'aria-describedby': 'wecom-bot-id-help' }),
            h('p', { id: 'wecom-bot-id-help', className: 'wecom-muted' }, t('botIdHelp'))),
          h('div', { className: 'wecom-field' },
            h('label', { htmlFor: 'wecom-secret' }, t('secret')),
            h('input', { id: 'wecom-secret', type: 'password', value: form.secret, onChange: setField('secret'), required: secretRequired, maxLength: 1024, disabled: !canEdit, autoComplete: 'new-password', autoCapitalize: 'none', spellCheck: false, 'aria-describedby': 'wecom-secret-help' }),
            h('p', { id: 'wecom-secret-help', className: 'wecom-muted' }, t(secretHelp))),
          botChanged && h('p', { className: 'wecom-muted' }, t('bot-change-reset')),
          h('div', { className: 'wecom-field' },
            h('label', { htmlFor: 'wecom-users' }, t('users')),
            h('textarea', { id: 'wecom-users', rows: 4, value: form.users, onChange: setField('users'), disabled: !canEdit || botChanged, autoCapitalize: 'none', spellCheck: false, 'aria-describedby': 'wecom-users-help' }),
            h('p', { id: 'wecom-users-help', className: 'wecom-muted' }, t('usersHelp')),
            allowedUsers.length === 0 && h('p', { className: 'wecom-muted' }, t('emptyList'))),
          h('div', { className: 'wecom-field' },
            h('label', { htmlFor: 'wecom-identity' }, t('identity')),
            h('select', { id: 'wecom-identity', value: form.identityId, onChange: setField('identityId'), disabled: !canEdit || botChanged, 'aria-describedby': 'wecom-identity-help' },
              h('option', { value: '' }, t('identityDefault')),
              invalidIdentity && h('option', { value: form.identityId, disabled: true }, t('identityOptionUnavailable')),
              state.identities.map(({ id, name, role }) => h('option', { value: id, key: id }, role ? `${name} · ${role}` : name))),
            h('p', { id: 'wecom-identity-help', className: 'wecom-muted' }, t('identityHelp')),
            (invalidIdentity || (!draft && state.identityUnavailable)) && h('p', { className: 'wecom-error' }, t('identity-unavailable')),
            !state.identities.length && h('p', { className: 'wecom-muted' }, t(state.identityProvider ? 'identityEmpty' : 'identityProviderMissing'))),
          draft && h('p', { className: staleDraft ? 'wecom-error' : 'wecom-muted', role: staleDraft ? 'alert' : undefined }, t(staleDraft ? 'settings-changed' : 'unsaved')),
          h('div', { className: 'wecom-row' },
            h('button', { type: 'submit', className: 'wecom-primary', disabled: !canEdit || invalidIdentity }, t(busy === 'save' ? 'saving' : 'save')),
            draft && h('button', { type: 'button', disabled: !!busy || !!confirm, onClick: () => { setDraft(null); setRequestError(''); } }, t('reset')),
            state.linked && h('button', { ref: unlinkButton, type: 'button', className: 'wecom-danger', disabled: !!busy || state.phase === 'unlinking', 'aria-expanded': confirm,
              onClick: () => { if (confirm) cancelUnlink(); else { setRequestError(''); setConfirm(state.revision); } } }, t('unlink'))),
          confirm && state.linked && h('div', { onKeyDown: (event) => { if (event.key === 'Escape' && !busy) { event.stopPropagation(); cancelUnlink(); } } },
            h('p', { id: 'wecom-unlink-help' }, t('unlinkConfirm')),
            h('div', { className: 'wecom-row' },
              h('button', { ref: confirmCancel, type: 'button', disabled: !!busy, onClick: cancelUnlink }, t('cancel')),
              h('button', { type: 'button', className: 'wecom-danger', 'aria-describedby': 'wecom-unlink-help', disabled: !!busy, onClick: () => void run('unlink', { revision: confirm }) }, t(busy === 'unlink' ? 'unlinking' : 'confirm'))))),
        h('section', { 'aria-labelledby': 'wecom-test-heading' },
          h('h3', { id: 'wecom-test-heading' }, t('test')),
          h('p', { className: 'wecom-muted' }, t(state.allowedUsers.length === 0 ? 'emptyTest' : 'testHelp')),
          ignoredUserId && h('div', { className: 'wecom-field', role: 'status' },
            h('p', null, h('strong', null, t('ignoredUser'))),
            h('p', { className: 'wecom-userid' }, h('bdi', null, h('code', null, ignoredUserId))),
            h('p', { className: 'wecom-muted' }, t('ignoredUserHelp'))),
          (received || replied) ? h('dl', null,
            received && h('div', null, h('dt', null, t('received')), h('dd', null, h('time', { dateTime: state.receivedAt }, received))),
            replied && h('div', null, h('dt', null, t('replied')), h('dd', null, h('time', { dateTime: state.repliedAt }, replied))))
            : state.phase === 'connected' && state.allowedUsers.length > 0 && h('p', { className: 'wecom-muted' }, t('waitingTest')),
          h('p', null, t('scope'))),
        h('section', { 'aria-labelledby': 'wecom-setup-heading' },
          h('h3', { id: 'wecom-setup-heading' }, t('setup')),
          h('ol', null, ['setup1', 'setup2', 'setup3'].map((key) => h('li', { key }, t(key)))),
          h('p', null, h('a', { href: guideUrl, target: '_blank', rel: 'noopener noreferrer' }, t('docs')))));
    }

    function Icon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', stroke: 'currentColor', strokeWidth: 2.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M10 9h16a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-8l-5 4v-4h-3a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z M12 16h3m6 0h3m-9-2 2 2-2 2m6-4-2 2 2 2' }));
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, messages), 'wecom-bridge: locale');
        const t = ctx.locale.bind(ns);
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'wecom-bridge', order: 37, label: () => t('title'), locale: ns, inject: () => ({ tr: t }) }, Section));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'wecom-bridge', locale: ns }, Icon));
      },
    };
  },
});
