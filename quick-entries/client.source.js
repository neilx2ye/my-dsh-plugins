window.__ModuleLoader__.load({
  id: '@local/quick-entries',
  factory(require) {
    const React = require('react');
    const { createElement: h, useEffect, useId, useRef, useState, useSyncExternalStore } = React;
    const panelId = 'quick-entries';
    const navSlot = 'sidebar.panellist';
    const overlaySlot = 'shell.overlay';
    const ns = 'quickEntries';
    const path = 'api/quick-entries';
    const vault = __QUICK_ENTRIES_VAULT__();
    const totp = __QUICK_ENTRIES_TOTP__();
    const isMfa = key => key?.trim().toUpperCase() === 'MFA';
    const en = {
      title: 'Quick entries', groups: 'Groups', addGroup: 'New group', renameGroup: 'Rename group',
      deleteGroup: 'Delete group', addEntry: 'New entry', editEntry: 'Edit entry', deleteEntry: 'Delete entry',
      name: 'Group name', key: 'Key', value: 'Value', actions: 'Actions', copy: 'Copy value',
      close: 'Close', save: 'Save', saving: 'Saving…', cancel: 'Cancel', confirm: 'Delete',
      loading: 'Loading…', retry: 'Reload', saved: 'Saved', copied: 'Value copied', emptyValue: 'Empty',
      emptyGroups: 'Create a group to start saving entries.', emptyEntries: 'This group has no entries yet.',
      note: 'Ordinary groups store values as plain text. Use an encrypted group for sensitive values.',
      protectedGroup: 'Encrypted group', passphrase: 'Group password', confirmPassphrase: 'Confirm password',
      protectionNote: 'Only values are encrypted; group names and keys are visible. A lost password cannot be recovered.',
      lockedNote: 'Unlock this group to view, add, edit or copy values.',
      unlock: 'Unlock', lock: 'Lock', unlocking: 'Unlocking…', sealing: 'Encrypting…',
      passwordRequired: 'Enter a group password.', passwordMismatch: 'The passwords do not match.',
      passwordTip: 'For sensitive values, use a password that is hard to guess.',
      unlockFailed: 'Could not unlock the group. Check the password or try again.',
      lockBeforeSave: 'Unlock this group before saving changes.', cryptoUnavailable: 'Encryption requires a browser with Web Crypto on HTTPS.',
      cryptoFailed: 'Could not process the encrypted values. Nothing was sent.',
      groupUnreadable: 'Could not read this encrypted group.', unreadableValue: 'Unreadable encrypted value',
      deleteGroupPrompt: 'Delete this group and all its entries? This cannot be undone.',
      deleteEntryPrompt: 'Delete this entry? This cannot be undone.',
      discard: 'Discard and close', discardPrompt: 'You have an unsaved draft.', keepEditing: 'Keep editing',
      overwrite: 'Overwrite current value', overwritePrompt: 'Someone changed the same field. Save only if you want to overwrite it.',
      expand: 'Show value', collapse: 'Hide value', copyError: 'Copy failed',
      invalid: 'Enter a group name or key before saving.', duplicateGroup: 'A group with that name already exists.',
      duplicateKey: 'That key already exists in this group.', notFound: 'This group or entry no longer exists.',
      conflict: 'Entries changed elsewhere. Reload and review before saving.',
      limit: 'The storage limit has been reached. Remove entries or shorten the value.',
      unavailable: 'Could not reach the storage service. Please try again.',
      copyFailed: 'Clipboard access failed. Open Edit and copy the value manually.',
      mfaEncryptedOnly: 'Use an encrypted group to generate a code.',
      mfaFormat: 'Enter a Base32 setup key or an otpauth://totp link for 6-digit codes.',
      mfaCode: 'Verification code', mfaCopy: 'Copy code', mfaCopied: 'Code copied', mfaExpiry: '{seconds}s left',
      mfaUnavailable: 'Could not generate a code. Check the setup key and your device clock.',
      mfaAdd: 'Add MFA', mfaReplace: 'Replace MFA setup key', mfaSetupKey: 'Setup key (not the 6-digit code)',
      mfaRefreshing: 'Code is refreshing. Copy the next code.',
      mfaCopyFailed: 'Clipboard unavailable. You can copy the displayed code manually.',
    };
    const zh = {
      title: '常用内容', groups: '分组', addGroup: '新建分组', renameGroup: '重命名分组',
      deleteGroup: '删除分组', addEntry: '新增条目', editEntry: '编辑条目', deleteEntry: '删除条目',
      name: '分组名称', key: '键', value: '值', actions: '操作', copy: '复制值',
      close: '关闭', save: '保存', saving: '正在保存…', cancel: '取消', confirm: '确认删除',
      loading: '正在加载…', retry: '重新加载', saved: '已保存', copied: '已复制值', emptyValue: '空值',
      emptyGroups: '先创建一个分组，再添加常用内容。', emptyEntries: '此分组还没有条目。',
      note: '普通分组的值会明文保存。敏感内容请放入加密分组。',
      protectedGroup: '加密分组', passphrase: '分组密码', confirmPassphrase: '确认密码',
      protectionNote: '仅加密值；分组名和键名仍可见。忘记密码后无法找回。',
      lockedNote: '解锁后才能查看、新增、编辑或复制值。',
      unlock: '解锁', lock: '锁定', unlocking: '正在解锁…', sealing: '正在加密…',
      passwordRequired: '请输入分组密码。', passwordMismatch: '两次输入的密码不一致。',
      passwordTip: '存放敏感内容时，建议使用不易猜到的密码。',
      unlockFailed: '无法解锁，请检查密码后重试。',
      lockBeforeSave: '请先解锁分组再保存。', cryptoUnavailable: '加密功能需要支持 Web Crypto 的 HTTPS 浏览器。',
      cryptoFailed: '无法处理加密内容，未发送任何修改。',
      groupUnreadable: '无法读取此加密分组。', unreadableValue: '无法解密此值',
      deleteGroupPrompt: '确定删除此分组及其中的所有条目？此操作无法撤销。',
      deleteEntryPrompt: '确定删除此条目？此操作无法撤销。',
      discard: '放弃修改并关闭', discardPrompt: '还有未保存的修改。', keepEditing: '继续编辑',
      overwrite: '覆盖当前内容', overwritePrompt: '另一处修改了同一字段，确认要覆盖时再保存。',
      expand: '展开值', collapse: '收起值', copyError: '复制失败',
      invalid: '请填写分组名称或键。', duplicateGroup: '已存在同名分组。',
      duplicateKey: '此分组中已存在相同的键。', notFound: '此分组或条目已不存在。',
      conflict: '内容已在别处修改，请重新加载并核对后再保存。',
      limit: '已达到存储上限，请删除部分内容或缩短值。',
      unavailable: '无法连接存储服务，请重试。', copyFailed: '无法访问剪贴板，请打开编辑后手动复制。',
      mfaEncryptedOnly: '请在加密分组中生成验证码。',
      mfaFormat: '请输入用于生成 6 位码的 Base32 设置密钥或 otpauth://totp 链接。',
      mfaCode: '验证码', mfaCopy: '复制验证码', mfaCopied: '已复制验证码', mfaExpiry: '剩余 {seconds} 秒',
      mfaUnavailable: '无法生成验证码，请检查设置密钥和设备时间。',
      mfaAdd: '新增 MFA', mfaReplace: '更换 MFA 设置密钥', mfaSetupKey: '设置密钥（不是 6 位验证码）',
      mfaRefreshing: '验证码正在更新，请复制下一组。',
      mfaCopyFailed: '无法访问剪贴板，请手动复制显示的验证码。',
    };
    const glyphs = {
      entries: 'M3 5h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 6h2m3 0h5m-10 4h2m3 0h5',
      plus: 'M11 5v12M5 11h12',
      close: 'm6 6 10 10M16 6 6 16',
      copy: 'M7 7h11v12H7V7Zm-3 8H3V3h11v1',
      edit: 'm5 14-1 4 4-1L18 7l-3-3L5 14ZM13 6l3 3',
      remove: 'M4 6h14m-12 0 1 13h8l1-13M9 6V3h4v3M10 9v7m2-7v7',
      lock: 'M6 10h10v9H6v-9Zm2 0V7a3 3 0 0 1 6 0v3m-3 4v2',
    };
    const icon = (id, size = 16) => h('svg', {
      width: size, height: size, viewBox: '0 0 22 22', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d: glyphs[id] }));
    const css = `
      .dqe-button,.dqe-tab{box-sizing:border-box;font:inherit;color:inherit;cursor:pointer;white-space:nowrap}
      .dqe-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:32px;padding:5px 9px;border:1px solid transparent;border-radius:8px;background:transparent}
      .dqe-button:hover:not(:disabled),.dqe-tab:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
      .dqe-button:focus-visible,.dqe-tab:focus-visible,.dqe-field:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-colorprimary-new-color);outline-offset:-2px}
      .dqe-dialog{box-sizing:border-box;padding:0;text-align:start;inline-size:min(680px,calc(100% - 24px));max-inline-size:none;max-block-size:min(720px,calc(100% - 24px));max-block-size:min(720px,calc(100dvh - 24px));border:1px solid var(--dsw-alias-border-l3);border-radius:16px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:14px;font-family:inherit;overflow:auto}
      .dqe-dialog::backdrop{background:var(--dsw-alias-bg-mask-1)}
      .dqe-head,.dqe-head-actions,.dqe-tabsbar,.dqe-toolbar,.dqe-foot,.dqe-form-actions{display:flex;align-items:center;gap:8px}
      .dqe-head-actions{flex:none}
      .dqe-head,.dqe-tabsbar,.dqe-foot{padding:12px 20px;border-bottom:1px solid var(--dsw-alias-border-l2)}
      .dqe-head{justify-content:space-between}.dqe-head h2{margin:0;font-size:18px;line-height:1.4;font-weight:650}
      .dqe-tabsbar{padding-block:9px}.dqe-tabs{display:flex;min-width:0;flex:1;gap:4px;padding:2px;overflow-x:auto}
      .dqe-tab{display:flex;align-items:center;gap:5px;flex:0 0 auto;max-width:180px;min-height:32px;padding:5px 10px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary)}
      .dqe-tab svg{flex:none}.dqe-tab span{min-width:0;overflow:hidden;text-overflow:ellipsis}
      .dqe-tab[aria-selected=true]{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);font-weight:600}
      .dqe-button:disabled,.dqe-tab:disabled{cursor:default;opacity:.5}.dqe-icon{min-inline-size:30px;padding:3px;gap:0}
      .dqe-outline{border-color:var(--dsw-alias-border-l2)}
      .dqe-primary,.dqe-primary:hover:not(:disabled){color:var(--dsw-alias-label-primary-foreground);background:var(--dsw-alias-button-primary-fill)}
      .dqe-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
      .dqe-danger,.dqe-error{color:var(--dsw-alias-state-error-primary)}
      .dqe-body{padding:14px 20px 18px}.dqe-toolbar{justify-content:space-between;align-items:flex-start;flex-wrap:wrap;margin-bottom:10px}
      .dqe-group-actions{display:flex;gap:4px;flex-wrap:wrap}.dqe-empty{margin:0;padding:26px 0;text-align:center;color:var(--dsw-alias-label-secondary)}
      .dqe-table{border-collapse:collapse;width:100%;table-layout:fixed;text-align:start}
      .dqe-table th,.dqe-table td{padding:7px 8px;border-bottom:1px solid var(--dsw-alias-border-l2);text-align:start;vertical-align:top;overflow-wrap:anywhere}
      .dqe-table thead th{color:var(--dsw-alias-label-secondary);font-weight:600;background:var(--dsw-alias-bg-module-platform)}
      .dqe-table tbody th{font-weight:550}.dqe-keycol{width:26%}.dqe-actionscol{width:112px}
      .dqe-row-actions{display:flex;gap:2px;justify-content:flex-end}.dqe-copy-note{padding-inline:4px;font-size:12px;text-align:end}
      .dqe-preview{white-space:pre-wrap;line-height:1.55}.dqe-details summary{cursor:pointer;color:var(--dsw-alias-link)}
      .dqe-details .dqe-preview{max-block-size:13em;overflow:auto;margin-top:4px}
      .dqe-details .dqe-collapse,.dqe-details[open] .dqe-expand{display:none}.dqe-details[open] .dqe-collapse{display:inline}
      .dqe-excerpt{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}
      .dqe-muted{color:var(--dsw-alias-label-secondary)}
      .dqe-mfa{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
      .dqe-mfa code{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.06em;white-space:nowrap}
      .dqe-mfa-note{font-size:12px;color:var(--dsw-alias-label-secondary)}
      .dqe-foot{min-height:40px;flex-wrap:wrap;justify-content:space-between;border-bottom:0;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-size:12px}
      .dqe-form{margin-block:0 14px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-2)}
      .dqe-form h3{margin:0 0 9px;font-size:14px}.dqe-form p{margin:0 0 10px;overflow-wrap:anywhere}
      .dqe-choice{display:flex;align-items:center;gap:6px;margin-bottom:8px}
      .dqe-choice input{accent-color:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}
      .dqe-protection-note{font-size:12px;color:var(--dsw-alias-label-secondary)}
      .dqe-field{display:block;box-sizing:border-box;width:100%;margin:4px 0 10px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l3);border-radius:7px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit}
      textarea.dqe-field{resize:vertical;min-height:68px;max-height:40dvh}.dqe-form-actions{justify-content:flex-end}
      .dqe-notice{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;overflow-wrap:anywhere}
      @media(max-width:500px){.dqe-head,.dqe-tabsbar,.dqe-foot,.dqe-body{padding-inline:12px}.dqe-table td,.dqe-table th{padding-inline:4px}.dqe-field{font-size:16px}}
    `;

    function rebase(form, groups) {
      if (!form?.original) return form;
      const group = groups.find(item => item.id === form.groupId);
      const current = form.entryId ? group?.entries.find(item => item.id === form.entryId) : group;
      if (!current) return form;
      if (form.entryId && isMfa(current.key) && !isMfa(form.original.key)) {
        return { ...form, key: current.key, value: '', original: { key: current.key, value: '' }, overwrite: true };
      }
      if (current.unreadable || (form.entryId && (isMfa(form.original.key) || isMfa(form.key)))) return { ...form, overwrite: true };
      const next = { ...form, original: {} };
      for (const field of Object.keys(form.original)) {
        const changedHere = form[field] !== form.original[field];
        if (!changedHere) next[field] = current[field];
        else if (current[field] !== form.original[field] && current[field] !== form[field]) next.overwrite = true;
        next.original[field] = current[field];
      }
      return next;
    }

    async function readClear(group, key) {
      const entries = await Promise.all(group.entries.map(async ({ id, key: label, value }) => {
        try { return { id, key: label, value: await vault.decrypt(key, group.protection, label, value) }; }
        catch { return { id, key: label, unreadable: true }; }
      }));
      return { key, group: { ...group, entries } };
    }

    function MfaCode({ secret, t }) {
      const [view, setView] = useState(null);
      const [feedback, setFeedback] = useState(null);
      const lifecycle = useRef(null);
      useEffect(() => {
        let stopped = false;
        let running = false;
        let timer;
        let current;
        const scope = {};
        lifecycle.current = scope;
        setView(null);
        setFeedback(null);
        const tick = async config => {
          if (stopped || running || document.hidden) return;
          running = true;
          try {
            const now = Date.now();
            const periodMs = config.period * 1000;
            if (!current || now >= current.expiresAt || now < current.expiresAt - periodMs) {
              setView({ source: secret });
              current = await totp.code(config, now);
            }
            if (stopped || document.hidden) return;
            const after = Date.now();
            if (after < current.expiresAt && after >= current.expiresAt - periodMs) {
              setView({ source: secret, ...current, periodMs });
            }
            timer = setTimeout(() => { void tick(config); }, Math.max(0, Math.min(current.expiresAt - after, 1000 - after % 1000)));
          } catch {
            if (!stopped) setView({ source: secret, error: 'mfaUnavailable' });
          } finally {
            running = false;
          }
        };
        let config;
        const onVisibility = () => {
          clearTimeout(timer);
          if (document.hidden) {
            setView(previous => previous?.error ? previous : null);
            setFeedback(null);
          } else if (config) void tick(config);
        };
        const prepare = async () => {
          if (!totp.available) {
            setView({ source: secret, error: 'cryptoUnavailable' });
            return;
          }
          try { config = await totp.prepare(secret); }
          catch {
            if (!stopped) setView({ source: secret, error: 'mfaFormat' });
            return;
          }
          if (!stopped) void tick(config);
        };
        document.addEventListener('visibilitychange', onVisibility);
        void prepare();
        return () => {
          stopped = true;
          lifecycle.current = null;
          clearTimeout(timer);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [secret]);
      const current = view?.source === secret ? view : null;
      const now = Date.now();
      const valid = current?.code && now < current.expiresAt && now >= current.expiresAt - current.periodMs;
      const seconds = valid ? Math.ceil((current.expiresAt - now) / 1000) : null;
      async function copyCode() {
        const scope = lifecycle.current;
        const time = Date.now();
        if (!scope || document.hidden || !current?.code) return;
        const show = text => {
          if (lifecycle.current === scope && !document.hidden) setFeedback({ text, until: Date.now() + 3000 });
        };
        if (time + 1000 >= current.expiresAt || time < current.expiresAt - current.periodMs) {
          show('mfaRefreshing');
          return;
        }
        try {
          await navigator.clipboard.writeText(current.code);
          show('mfaCopied');
        } catch {
          show('mfaCopyFailed');
        }
      }
      if (current?.error) return h('span', { className: 'dqe-error' }, t(current.error));
      return h(React.Fragment, null,
        h('div', { className: 'dqe-mfa' },
          h('code', { 'aria-label': `${t('mfaCode')}: ${valid ? current.code : t('loading')}` }, valid ? current.code : '——'),
          h('button', { type: 'button', className: 'dqe-button dqe-icon', title: t('mfaCopy'), 'aria-label': t('mfaCopy'), disabled: !valid, onClick: copyCode }, icon('copy')),
          valid && h('span', { className: 'dqe-mfa-note' }, t('mfaExpiry').replace('{seconds}', seconds)),
        ),
        h('div', { className: 'dqe-mfa-note', role: 'status' }, feedback?.until > now ? t(feedback.text) : ''),
      );
    }

    function QuickEntries({ opened, onClosed, t }) {
      const ids = useId();
      const dialog = useRef(null);
      const close = useRef(null);
      const editor = useRef(null);
      const keepDraft = useRef(null);
      const formStart = useRef(null);
      const focusAfter = useRef(null);
      const addGroupButton = useRef(null);
      const addEntryButton = useRef(null);
      const request = useRef(null);
      const cryptoJob = useRef(null);
      const unlockField = useRef(null);
      const [cryptoTask, setCryptoTask] = useState(null);
      const [password, setPassword] = useState('');
      const [access, setAccess] = useState(null);
      const [state, setState] = useState(null);
      const [active, setActive] = useState(null);
      const [form, setForm] = useState(null);
      const [error, setError] = useState(null);
      const [status, setStatus] = useState(null);
      const [clipboard, setClipboard] = useState(null);
      const [pending, setPending] = useState(null);
      const [stale, setStale] = useState(false);
      const [discard, setDiscard] = useState(false);
      const groups = state?.groups ?? [];
      const storedGroup = groups.find(item => item.id === active) ?? groups[0];
      const group = access && access.group.id === storedGroup?.id ? access.group : storedGroup;
      const locked = !!(storedGroup?.protection && group === storedGroup);
      const action = form?.action;
      const deleting = action === 'deleteGroup' || action === 'deleteEntry';
      const groupForm = action === 'addGroup' || action === 'renameGroup';
      const busy = !!(pending || cryptoTask);
      const canStart = state !== null && !busy && !stale && form === null;
      const target = form?.groupId && groups.find(item => item.id === form.groupId);
      const formMfa = (action === 'addEntry' || action === 'editEntry') && isMfa(form.key);
      const mfaNeedsEncryption = formMfa && !target?.protection;
      const mfaReplacing = action === 'editEntry' && isMfa(form.original?.key);
      const blockedByLock = !!(target?.protection && ['addEntry', 'editEntry'].includes(action) && access?.group.id !== target.id);
      const missing = !!((form?.groupId && !target) || (form?.entryId && !target?.entries.some(item => item.id === form.entryId)));

      useEffect(() => () => {
        request.current?.abort();
        cryptoJob.current = null;
      }, []);
      useEffect(() => { if (action) editor.current?.focus(); }, [action]);
      useEffect(() => { if (discard) keepDraft.current?.focus(); }, [discard]);
      useEffect(() => {
        if (busy || !focusAfter.current || !dialog.current?.open) return;
        const { action, entryId } = focusAfter.current;
        focusAfter.current = null;
        const selected = dialog.current.querySelector('[role=tab][aria-selected=true]');
        const entry = entryId && Array.from(dialog.current.querySelectorAll('button[data-dqe-entry]'))
          .find(node => node.dataset.dqeEntry === entryId);
        const target = entry || (['deleteEntry', 'unlock'].includes(action) && addEntryButton.current) || selected || addGroupButton.current;
        target?.focus();
      }, [state, busy]);

      async function send(payload, newKey = null) {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const timeout = setTimeout(() => {
          if (request.current === controller) setError('unavailable');
          controller.abort();
        }, 12000);
        setPending(payload ? 'save' : 'load');
        setError(null);
        setStatus(null);
        try {
          const response = await fetch(path, {
            method: payload ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            headers: payload ? { 'Content-Type': 'application/json' } : undefined,
            body: payload ? JSON.stringify(payload) : undefined,
          });
          const result = await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok || result.ok !== true) {
            const code = ['invalid', 'duplicateGroup', 'duplicateKey', 'notFound', 'conflict', 'limit'].includes(result.code)
              ? result.code : 'unavailable';
            if (code === 'conflict') setStale(true);
            setError(code);
            return;
          }
          if (!Number.isSafeInteger(result.state?.revision) || !Array.isArray(result.state.groups)) throw new Error('Invalid response');
          const key = newKey || access?.key;
          const accessId = newKey ? result.groupId : access?.group.id;
          const protectedRecord = key && result.state.groups.find(item => item.id === accessId && item.protection);
          let nextAccess = null;
          if (protectedRecord) {
            try { nextAccess = await readClear(protectedRecord, key); }
            catch { if (!controller.signal.aborted) setError('groupUnreadable'); }
          }
          if (controller.signal.aborted) return;
          setAccess(nextAccess);
          setState(result.state);
          setStale(false);
          if (payload) {
            focusAfter.current = { action: payload.action, entryId: result.entryId ?? payload.entryId };
            if (result.groupId) setActive(result.groupId);
            setForm(null);
            setDiscard(false);
            setStatus('saved');
          } else if (stale) {
            if (deleting) {
              focusAfter.current = { action };
              setForm(null); // Destructive actions must be confirmed against the new revision.
              setDiscard(false);
            } else {
              setForm(current => {
                const record = result.state.groups.find(item => item.id === current?.groupId);
                if (record?.protection && current?.entryId && nextAccess?.group.id !== record.id) return current;
                return rebase(current, result.state.groups.map(item => item.id === nextAccess?.group.id ? nextAccess.group : item));
              });
              editor.current?.focus();
            }
          }
        } catch {
          if (!controller.signal.aborted) setError('unavailable');
        } finally {
          clearTimeout(timeout);
          if (request.current === controller) {
            request.current = null;
            setPending(null);
          }
        }
      }

      useEffect(() => {
        const node = dialog.current;
        if (!opened || !node || node.open) return;
        node.showModal();
        close.current?.focus();
        void send();
      }, [opened]);
      function askClose() {
        if (pending === 'save' || cryptoJob.current) return;
        if (form?.dirty) {
          setDiscard(true);
          return;
        }
        dialog.current.close();
      }
      function resetDialog() {
        request.current?.abort();
        request.current = null;
        focusAfter.current = null;
        cryptoJob.current = null;
        setCryptoTask(null);
        setPassword('');
        setAccess(null);
        setState(null);
        setForm(null);
        setDiscard(false);
        setError(null);
        setStatus(null);
        setClipboard(null);
        setStale(false);
        setPending(null);
        onClosed();
      }
      function start(event, next) {
        formStart.current = event.currentTarget;
        const fields = next.action === 'editEntry' ? ['key', 'value'] : next.action === 'renameGroup' ? ['name'] : [];
        setForm(fields.length ? { ...next, original: Object.fromEntries(fields.map(field => [field, next[field]])) } : next);
        setError(null);
        setStatus(null);
        setClipboard(null);
      }
      function update(name, value) {
        setForm(current => ({
          ...current,
          ...(name === 'key' && isMfa(current.key) && !isMfa(value) ? { value: '' } : {}),
          [name]: value, dirty: true,
        }));
        setError(null);
      }
      function cancelForm() {
        setForm(null);
        setDiscard(false);
        if (!stale) setError(null);
        requestAnimationFrame(() => {
          if (!dialog.current?.open) return;
          if (formStart.current?.isConnected && !formStart.current.disabled) formStart.current.focus();
          else close.current?.focus();
        });
      }
      async function runCrypto(task, work) {
        if (cryptoJob.current) return;
        const job = {};
        cryptoJob.current = job;
        setCryptoTask(task);
        setError(null);
        setStatus(null);
        const current = () => cryptoJob.current === job && dialog.current?.open;
        try { await work(current); }
        finally {
          if (cryptoJob.current === job) {
            cryptoJob.current = null;
            setCryptoTask(null);
          }
        }
      }
      function clearAccess() {
        setAccess(null);
        setPassword('');
        setClipboard(null);
        setStatus(null);
      }
      function unlock(event) {
        event.preventDefault();
        if (!canStart || !locked || !vault.available || !password) return;
        const passphrase = password;
        setPassword('');
        void runCrypto('unlocking', async current => {
          let key;
          try { key = await vault.unlock(storedGroup.protection, passphrase); }
          catch {
            if (current()) {
              setError('unlockFailed');
              requestAnimationFrame(() => unlockField.current?.focus());
            }
            return;
          }
          if (!current()) return;
          try {
            const next = await readClear(storedGroup, key);
            if (current()) {
              focusAfter.current = { action: 'unlock' };
              setAccess(next);
            }
          } catch {
            if (current()) setError('groupUnreadable');
          }
        });
      }
      function selectGroup(id) {
        if (id === storedGroup?.id) return;
        clearAccess();
        setActive(id);
        if (!stale) setError(null);
      }
      function submit(event) {
        event.preventDefault();
        if (pending || cryptoJob.current || stale || missing || blockedByLock || discard || mfaNeedsEncryption) return;
        const { dirty, label, original, overwrite, encrypted, passphrase, confirmation, ...data } = form;
        if ((groupForm && !data.name.trim()) || (!groupForm && !deleting && !data.key.trim())) {
          setError('invalid');
          editor.current?.focus();
          return;
        }
        if (mfaReplacing && data.key !== original.key) return;
        setDiscard(false);
        const payload = { ...data, revision: state.revision };
        if (action === 'addGroup' && encrypted) {
          if (!vault.available) { setError('cryptoUnavailable'); return; }
          if (!passphrase) { setError('passwordRequired'); return; }
          if (passphrase !== confirmation) { setError('passwordMismatch'); return; }
          void runCrypto('sealing', async current => {
            try {
              const { protection, key } = await vault.createProtection(passphrase);
              if (current()) await send({ ...payload, protection }, key);
            } catch { if (current()) setError('cryptoFailed'); }
          });
        } else if (target?.protection && ['addEntry', 'editEntry'].includes(action)) {
          // Only the ciphertext is handed to send(); the passphrase and key never cross the transport.
          void runCrypto('sealing', async current => {
            if (formMfa) {
              if (!totp.available) { if (current()) setError('cryptoUnavailable'); return; }
              try { await totp.prepare(data.value); }
              catch { if (current()) setError('mfaFormat'); return; }
              if (!current()) return;
            }
            try {
              const value = await vault.encrypt(access.key, target.protection, data.key, data.value);
              if (current()) await send({ ...payload, value });
            } catch { if (current()) setError('cryptoFailed'); }
          });
        } else {
          void send(payload);
        }
      }
      async function copy(entry) {
        setClipboard(null);
        setStatus(null);
        try {
          await navigator.clipboard.writeText(entry.value);
          if (dialog.current?.open) {
            setClipboard({ id: entry.id, ok: true });
            setStatus('copied');
          }
        } catch {
          if (dialog.current?.open) {
            setClipboard({ id: entry.id, ok: false });
            setStatus('copyFailed');
          }
        }
      }
      function valueFor(entry) {
        if (entry.unreadable) return h('span', { className: 'dqe-error' }, t('unreadableValue'));
        if (!entry.value) return h('span', { className: 'dqe-muted' }, t('emptyValue'));
        const lines = entry.value.split('\n', 4);
        if (entry.value.length <= 55 && lines.length <= 2) return h('div', { className: 'dqe-preview' }, entry.value);
        return h('details', { className: 'dqe-details' },
          h('summary', null,
            h('span', { className: 'dqe-expand' }, t('expand'), h('span', { className: 'dqe-excerpt' }, lines[0].slice(0, 100))),
            h('span', { className: 'dqe-collapse' }, t('collapse'))),
          h('div', { className: 'dqe-preview', tabIndex: 0, role: 'region', 'aria-label': `${t('value')}: ${entry.key}` }, entry.value));
      }
      function moveTab(event, index) {
        if (form || busy) return;
        const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        const next = direction ? (index + direction + groups.length) % groups.length
          : event.key === 'Home' ? 0 : event.key === 'End' ? groups.length - 1 : null;
        if (next === null) return;
        event.preventDefault();
        selectGroup(groups[next].id);
        event.currentTarget.parentElement.children[next].focus();
      }
      const button = (label, props = {}, glyph, content) => h('button', {
        type: 'button', ...props, className: `dqe-button ${glyph && !content ? 'dqe-icon' : ''} ${props.className ?? ''}`,
        ...(glyph && !content ? { title: label, 'aria-label': label } : {}),
      }, glyph ? icon(glyph) : null, !glyph || content ? label : null);
      const formField = (label, name, maxLength, isTextArea = false) => h('label', null, t(label), h(isTextArea ? 'textarea' : 'input', {
        className: 'dqe-field', value: form[name], maxLength, disabled: busy || discard || (name === 'key' && mfaReplacing),
        ...(isTextArea ? { rows: 3, spellCheck: false, autoCorrect: 'off', autoCapitalize: 'off', autoComplete: 'off' } : { ref: editor, onKeyDown: event => {
          if (form.overwrite && event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
        } }), onChange: event => update(name, event.target.value),
      }));
      const passwordField = (label, name) => h('label', null, t(label), h('input', {
        className: 'dqe-field', type: 'password', autoComplete: 'new-password',
        value: form[name] ?? '', disabled: busy || discard, onChange: event => update(name, event.target.value),
      }));
      const encryptionOption = action === 'addGroup' && h(React.Fragment, null,
        h('label', { className: 'dqe-choice' }, h('input', {
          type: 'checkbox', checked: !!form.encrypted, disabled: busy || discard || !vault.available,
          onChange: event => {
            const encrypted = event.target.checked;
            setForm(current => ({ ...current, encrypted, passphrase: '', confirmation: '', dirty: true }));
            setError(null);
          },
        }), t('protectedGroup')),
        form.encrypted && h(React.Fragment, null,
          h('p', { className: 'dqe-protection-note' }, `${t('protectionNote')} ${t('passwordTip')}`),
          passwordField('passphrase', 'passphrase'), passwordField('confirmPassphrase', 'confirmation')),
        !vault.available && h('p', { className: 'dqe-protection-note' }, t('cryptoUnavailable')),
      );
      const formView = form && h('form', { className: 'dqe-form', onSubmit: submit, 'aria-labelledby': `${ids}-form` },
        h('h3', { id: `${ids}-form` }, t(mfaReplacing ? 'mfaReplace' : action)),
        deleting ? h('p', null, h('b', null, form.label), ' · ', t(`${action}Prompt`)) : null,
        groupForm ? formField('name', 'name', 60) : !deleting && h(React.Fragment, null,
          formField('key', 'key', 100),
          formMfa ? h(React.Fragment, null,
            h('p', { className: 'dqe-protection-note' }, t(mfaNeedsEncryption ? 'mfaEncryptedOnly' : 'mfaFormat')),
            !mfaNeedsEncryption && h('label', null, t('mfaSetupKey'), h('input', {
              type: 'password', className: 'dqe-field', autoComplete: 'off', maxLength: 8000,
              spellCheck: false, autoCorrect: 'off', autoCapitalize: 'off', ref: mfaReplacing ? editor : undefined,
              value: form.value, disabled: busy || discard,
              onChange: event => update('value', event.target.value),
              onKeyDown: event => { if (form.overwrite && event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault(); },
            })),
          ) : formField('value', 'value', 8000, true)),
        encryptionOption,
        missing && h('p', { role: 'alert', className: 'dqe-error' }, t('notFound')),
        blockedByLock && h('p', { role: 'alert', className: 'dqe-error' }, t('lockBeforeSave')),
        form.overwrite && h('p', { role: 'alert', className: 'dqe-error' }, t('overwritePrompt')),
        h('div', { className: 'dqe-form-actions' },
          button(t('cancel'), { ref: deleting ? editor : undefined, onClick: cancelForm, disabled: busy || discard }),
          button(t(pending === 'save' ? 'saving' : cryptoTask === 'sealing' ? 'sealing' : deleting ? 'confirm' : form.overwrite ? 'overwrite' : 'save'), {
            type: 'submit', className: deleting || form.overwrite ? 'dqe-outline dqe-danger' : 'dqe-primary', disabled: busy || stale || missing || blockedByLock || discard || mfaNeedsEncryption,
          }),
        ),
      );
      const unlockView = locked && h('form', { className: 'dqe-form', onSubmit: unlock, 'aria-label': t('unlock') },
        h('h3', null, t('protectedGroup')),
        h('p', null, t(vault.available ? 'lockedNote' : 'cryptoUnavailable')),
        vault.available && h(React.Fragment, null,
          h('label', null, t('passphrase'), h('input', {
            ref: unlockField, className: 'dqe-field', type: 'password', autoComplete: 'current-password',
            disabled: !canStart, value: password, onChange: event => { setPassword(event.target.value); setError(null); },
          })),
          h('div', { className: 'dqe-form-actions' }, button(t(cryptoTask === 'unlocking' ? 'unlocking' : 'unlock'), {
            type: 'submit', className: 'dqe-primary', disabled: !canStart || !password,
          })),
        ),
      );
      const table = !locked && group?.entries.length > 0 && h('table', { className: 'dqe-table' },
        h('colgroup', null, h('col', { className: 'dqe-keycol' }), h('col'), h('col', { className: 'dqe-actionscol' })),
        h('thead', null, h('tr', null, ...['key', 'value', 'actions'].map(key => h('th', { key, scope: 'col' }, t(key))))),
        h('tbody', null, group.entries.map(entry => h('tr', { key: entry.id },
          h('th', { scope: 'row' }, entry.key),
          h('td', null, isMfa(entry.key) && !entry.unreadable
            ? group.protection
              ? opened && h(MfaCode, { key: `${group.id}:${entry.id}`, secret: entry.value, t })
              : h('span', { className: 'dqe-muted' }, t('mfaEncryptedOnly'))
            : valueFor(entry)),
          h('td', null, h('div', { className: 'dqe-row-actions' },
            !isMfa(entry.key) && button(`${t('copy')}: ${entry.key}`, { disabled: !!entry.unreadable, onClick: () => { void copy(entry); } }, 'copy'),
            button(isMfa(entry.key) ? t('mfaReplace') : `${t('editEntry')}: ${entry.key}`, {
              'data-dqe-entry': entry.id, disabled: !canStart || (isMfa(entry.key) ? !group.protection : !!entry.unreadable),
              onClick: event => start(event, { action: 'editEntry', groupId: group.id, entryId: entry.id, key: entry.key, value: isMfa(entry.key) ? '' : entry.value }),
            }, 'edit'),
            button(`${t('deleteEntry')}: ${entry.key}`, { disabled: !canStart, onClick: event => start(event, { action: 'deleteEntry', groupId: group.id, entryId: entry.id, label: entry.key }) }, 'remove'),
          ), clipboard?.id === entry.id && h('div', {
            className: `dqe-copy-note ${clipboard.ok ? 'dqe-muted' : 'dqe-error'}`, title: clipboard.ok ? undefined : t('copyFailed'),
          }, t(clipboard.ok ? 'copied' : 'copyError'))),
        ))),
      );
      return h(React.Fragment, null,
        h('style', null, css),
        h('dialog', { ref: dialog, className: 'dqe-dialog', role: 'dialog', 'aria-modal': opened || undefined,
          'aria-labelledby': `${ids}-title`, onClose: resetDialog,
          onCancel: event => { event.preventDefault(); askClose(); } },
          h('header', { className: 'dqe-head' }, h('h2', { id: `${ids}-title` }, t('title')),
            h('div', { className: 'dqe-head-actions' },
              button(t('addGroup'), { ref: addGroupButton, className: 'dqe-outline', disabled: !canStart, onClick: event => start(event, { action: 'addGroup', name: '' }) }, 'plus', true),
              button(t('close'), { ref: close, 'aria-disabled': pending === 'save' || !!cryptoTask, onClick: askClose }, 'close'),
            ),
          ),
          groups.length > 0 && h('div', { className: 'dqe-tabsbar' },
            h('div', { className: 'dqe-tabs', role: 'tablist', 'aria-label': t('groups') }, groups.map((item, index) => h('button', {
              key: item.id, id: `${ids}-tab-${index}`, type: 'button', className: 'dqe-tab', role: 'tab', title: item.name,
              'aria-selected': item.id === group.id, 'aria-controls': `${ids}-panel-${index}`, tabIndex: item.id === group.id ? 0 : -1,
              'aria-disabled': (!!form || busy) && item.id !== group.id,
              'aria-label': item.protection ? `${item.name} (${t('protectedGroup')})` : undefined,
              onClick: () => { if (!form && !busy) selectGroup(item.id); },
              onKeyDown: event => moveTab(event, index),
            }, item.protection ? icon('lock', 14) : null, h('span', null, item.name)))),
          ),
          h('div', { className: 'dqe-body' },
            discard && h('div', { className: 'dqe-notice', role: 'group', 'aria-label': t('discardPrompt') }, t('discardPrompt'),
              button(t('discard'), { className: 'dqe-outline dqe-danger', disabled: busy, onClick: () => { if (!busy) dialog.current.close(); } }),
              button(t('keepEditing'), { ref: keepDraft, onClick: () => { setDiscard(false); requestAnimationFrame(() => editor.current?.focus()); } })),
            (error || stale) && h('div', { className: 'dqe-notice' },
              h('span', { className: 'dqe-error', role: 'alert' }, t(error ?? 'conflict')),
              (stale || (!state && error)) && button(t('retry'), { className: 'dqe-outline', disabled: busy, onClick: () => { void send(); } }),
            ),
            formView,
            !state && pending === 'load' && h('p', { className: 'dqe-empty', role: 'status' }, t('loading')),
            !!state && !group && h('p', { className: 'dqe-empty' }, t('emptyGroups')),
            groups.map((item, index) => h('section', {
              key: item.id, id: `${ids}-panel-${index}`, role: 'tabpanel', 'aria-labelledby': `${ids}-tab-${index}`, hidden: item.id !== group.id,
            }, item.id === group.id && h(React.Fragment, null,
              h('div', { className: 'dqe-toolbar' },
                h('div', { className: 'dqe-group-actions' },
                  button(t('addEntry'), { ref: addEntryButton, className: 'dqe-primary', disabled: !canStart || locked, onClick: event => start(event, { action: 'addEntry', groupId: group.id, key: '', value: '' }) }, 'plus', true),
                  item.protection && !locked && !group.entries.some(entry => isMfa(entry.key)) && button(t('mfaAdd'), {
                    className: 'dqe-outline', disabled: !canStart || !totp.available,
                    onClick: event => start(event, { action: 'addEntry', groupId: group.id, key: 'MFA', value: '' }),
                  }, 'plus', true),
                ),
                h('div', { className: 'dqe-group-actions' },
                  item.protection && !locked && button(t('lock'), {
                    disabled: !canStart, onClick: () => { clearAccess(); requestAnimationFrame(() => unlockField.current?.focus()); },
                  }, 'lock', true),
                  button(t('renameGroup'), { disabled: !canStart, onClick: event => start(event, { action: 'renameGroup', groupId: group.id, name: group.name }) }),
                  button(t('deleteGroup'), { className: 'dqe-danger', disabled: !canStart, onClick: event => start(event, { action: 'deleteGroup', groupId: group.id, label: group.name }) }))),
              locked ? unlockView : table || h('p', { className: 'dqe-empty' }, t('emptyEntries')),
            ))),
          ),
          h('footer', { className: 'dqe-foot' }, h('span', null, t('note')), h('span', { role: 'status' }, status ? t(status) : '')),
        ),
      );
    }

    function EntriesIcon({ size }) { return icon('entries', size); }
    function LauncherRoute() { return null; }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, { en, zh }), 'quick-entries dictionaries');
        const t = ctx.locale.bind(ns);
        const layout = ctx.layout;
        const subscribeLocale = callback => ctx.locale.subscribe(callback);
        const localeSnapshot = () => ctx.locale.getSnapshot();
        const listeners = new Set();
        let opened = false;
        const subscribeOpen = callback => { listeners.add(callback); return () => { listeners.delete(callback); }; };
        const openSnapshot = () => opened;
        const setOpen = value => {
          if (opened === value) return;
          opened = value;
          for (const listener of listeners) listener();
        };
        function Overlay() {
          useSyncExternalStore(subscribeLocale, localeSnapshot);
          const open = useSyncExternalStore(subscribeOpen, openSnapshot);
          return h(QuickEntries, { opened: open, onClosed: () => setOpen(false), t });
        }
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panelId }, LauncherRoute));
        ctx.slots.inject(overlaySlot, () => ctx.slots.register({ name: overlaySlot, id: panelId, locale: ns }, Overlay));
        ctx.slots.inject(navSlot, () => ctx.slots.register({
          name: navSlot, id: panelId, order: 51, locale: ns, label: () => t('title'),
        }, EntriesIcon));
        ctx.effect(() => {
          let previous = layout.panelInfo.getSnapshot().activePanelId;
          let restoring = false;
          return layout.panelInfo.subscribe(() => {
            const active = layout.panelInfo.getSnapshot().activePanelId;
            if (active !== panelId) { previous = active; return; }
            if (restoring) return;
            restoring = true;
            try {
              // Sidebar rows select a main key. Restore the previous view in the same event before opening the dialog.
              const exists = previous !== panelId && ctx.slots.entries('main').some(entry => entry.options.key === previous);
              layout.selectPanel(exists ? previous : null);
              setOpen(true);
            } finally {
              restoring = false;
            }
          });
        }, 'quick-entries: sidebar launcher');
      },
    };
  },
});
