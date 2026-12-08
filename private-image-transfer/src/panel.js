export function createTransferPanel(React, controller, ctx) {
  const h = React.createElement;
  const { useState, useRef, useEffect, useSyncExternalStore } = React;
  const ns = 'local-private-image-transfer';
  const messages = {
    zh: {
      panel: '私人传图', intro: '只给自己传图，不调用 AI，也不加入普通聊天。',
      setup: '第一次使用？创建私人对话。要在另一台设备访问已有对话，请在这里输入配对码。',
      create: '创建私人对话', pairHeading: '用配对码打开已有对话', pairCode: '配对码', pair: '打开对话',
      device: '配对其他设备', pairingWarning: '配对需要登录同一 DSH，并使用它的所有者权限。持码者可以查看和删除此对话的图片。请妥善备份，不要把码发到聊天中。', copy: '复制配对码', copied: '已复制配对码。', copyFailed: '无法复制，可手动选中并复制。', closePair: '隐藏配对码',
      switchInfo: '打开另一段私人对话不会删除当前对话。返回时需要当前对话的配对码。',
      connect: '选择桌面文件夹…', resume: '恢复文件夹权限', disconnect: '暂停同步', check: '立即检查',
      folderHelp: '对话图片会自动保存到选定的专用文件夹。DSH 网页关闭或隐藏时暂停，恢复可见及授权后再检查。',
      folderRisk: '我同意：任何能修改这个文件夹的人，删除、移出或改名已同步的文件，都会不可撤销地删除私人对话中的对应图片。',
      unsupported: '此浏览器不能同步桌面文件夹。仍可传图；请在电脑端用支持目录授权的 Chrome 或 Edge 打开同一私人对话。',
      'status.active': '同步中 · {name}', 'status.checking': '正在检查文件夹 · {name}',
      'status.permission': '同步已暂停：需要恢复文件夹权限。',
      'status.folder-changed': '找不到同步标记。没有删除图片，请选择另一个专用文件夹。',
      'status.sync-error': '同步没有完成。请检查文件夹或稍后重试。',
      loading: '正在打开私人传图…', empty: '还没有图片。可以选择图片、拖入或粘贴。',
      send: '选择图片', sending: '正在发送…', sendHelp: '每次最多 8 张，每张最多 8 MB；支持 JPG、PNG、WebP、GIF 和 AVIF。',
      drops: '拖入图片', saved: '已保存到所选文件夹', pending: '等待保存到所选文件夹',
      open: '打开原图：{name}', imageFailed: '图片加载失败', retry: '重试',
      'notice.sent': '已发送 {count} 张图片。', 'notice.removed': '已从私人对话删除 {count} 张本地已移除的图片。',
      'error.invalid-code': '配对码格式不正确，请从原设备重新复制。', 'error.vault-missing': '这个 DSH 实例没有对应的私人对话，请检查网址和配对码。',
      'error.image-size': '每张图片不得超过 8 MB，且不能为空。',
      'error.image-type': '有图片格式不受支持。', 'error.too-many': '每次最多发送前 8 张图片。',
      'error.folder-changed': '此文件夹的同步标记已丢失。请选择另一个文件夹。',
      'error.permission': '未授予文件夹权限，未删除图片。',
      'error.vault-full': '私人对话已满（最多 100 张或约 64 MB）。',
      'error.vault-limit': '当前 DSH 已达到私人对话数量上限。',
      'error.generic': '操作未完成，请检查登录、网络或浏览器权限后重试。',
    },
    en: {
      panel: 'Private image transfer', intro: 'Send images to yourself without AI or ordinary chat history.',
      setup: 'Create a private conversation, or enter a pairing code to open one from another device.',
      create: 'Create private conversation', pairHeading: 'Open a conversation with a pairing code', pairCode: 'Pairing code', pair: 'Open conversation',
      device: 'Pair another device', pairingWarning: 'Pairing requires owner access to this DSH instance. Anyone with that access and your code can see and remove its images. Keep a backup and do not send the code in chat.', copy: 'Copy pairing code', copied: 'Pairing code copied.', copyFailed: 'Could not copy. Select and copy the code manually.', closePair: 'Hide pairing code',
      switchInfo: 'Opening another conversation does not delete this one. You will need its pairing code to reopen it.',
      connect: 'Choose desktop folder…', resume: 'Restore folder permission', disconnect: 'Pause sync', check: 'Check now',
      folderHelp: 'Images save to the dedicated folder you choose. Sync pauses while the DSH page is closed or hidden, and resumes once the page is visible and permissions are restored.',
      folderRisk: 'I understand: anyone who can modify this folder can permanently remove the matching image from this conversation by deleting, moving, or renaming the synced file.',
      unsupported: 'This browser cannot sync a desktop folder. You can still send images. Open this conversation in desktop Chrome or Edge with folder access to sync it.',
      'status.active': 'Sync on · {name}', 'status.checking': 'Checking folder · {name}',
      'status.permission': 'Sync paused: restore folder permission.',
      'status.folder-changed': 'The sync marker is missing. No images were deleted. Choose another dedicated folder.',
      'status.sync-error': 'Could not finish syncing. Check the folder or try again shortly.',
      loading: 'Opening private image transfer…', empty: 'No images yet. Choose, drop, or paste images.',
      send: 'Choose images', sending: 'Sending…', sendHelp: 'Up to 8 images at once and 8 MB each. Supports JPG, PNG, WebP, GIF, and AVIF.',
      drops: 'Drop images', saved: 'Saved in the selected folder', pending: 'Waiting to save in the selected folder',
      open: 'Open original: {name}', imageFailed: 'Could not load image', retry: 'Retry',
      'notice.sent': '{count} image(s) sent.', 'notice.removed': '{count} locally removed image(s) deleted from this conversation.',
      'error.invalid-code': 'Invalid pairing code. Copy it again from the original device.', 'error.vault-missing': 'Conversation not found. Check the DSH address and pairing code.',
      'error.image-size': 'Images must not be empty or larger than 8 MB.',
      'error.image-type': 'One or more image formats are unsupported.', 'error.too-many': 'Only the first 8 images can be sent at once.',
      'error.folder-changed': 'The folder’s sync marker is missing. Choose another folder.',
      'error.permission': 'Folder permission was not granted. No images were deleted.',
      'error.vault-full': 'This conversation is full (100 images or about 64 MB).',
      'error.vault-limit': 'This DSH instance has reached its private conversation limit.',
      'error.generic': 'Could not complete the operation. Check your sign-in, connection, and browser permissions, then retry.',
    },
  };

  const css = `
    .lpit {height:100%; min-height:0; overflow:auto; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); padding:calc(24px + var(--dsh-frame-top-clearance, 0px)) clamp(16px, 4vw, 40px) 28px; box-sizing:border-box;}
    .lpit-inner {max-width:760px; margin:auto; display:flex; flex-direction:column; gap:20px;}
    .lpit-hdr {display:flex; align-items:flex-start; justify-content:space-between; flex-wrap:wrap; gap:12px;}
    .lpit h1 {font-size:clamp(21px, 2.8vw, 27px); line-height:1.25; margin:0 0 6px;}
    .lpit p {margin:0; line-height:1.55;}
    .lpit-muted {font-size:13px; color:var(--dsw-alias-label-secondary);}
    .lpit-btn {border:1px solid var(--dsw-alias-border-l3); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); cursor:pointer; padding:8px 12px; font:inherit; font-size:13px;}
    .lpit-btn:hover:not(:disabled) {background:var(--dsw-alias-interactive-bg-hover);}
    .lpit-btn:disabled {opacity:.6; cursor:default;}
    .lpit-btn:focus-visible,.lpit summary:focus-visible,.lpit input:focus-visible,.lpit a:focus-visible {outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px;}
    .lpit-btn-primary {background:var(--dsw-alias-button-primary-fill); color:var(--dsw-alias-label-primary-foreground); border-color:transparent;}
    .lpit-btn-primary:hover:not(:disabled) {background:var(--dsw-alias-button-primary-hover);}
    .lpit-tools {display:flex; flex-wrap:wrap; align-items:center; gap:8px;}
    .lpit-block {display:flex; flex-direction:column; gap:10px; padding:14px 0; border-top:1px solid var(--dsw-alias-border-l3);}
    .lpit-state {font-size:14px; font-weight:600; overflow-wrap:anywhere;}
    .lpit-consent {display:flex; align-items:flex-start; gap:8px; cursor:pointer; line-height:1.55;}
    .lpit-consent input {margin-top:4px;}
    .lpit input[type=text] {width:100%; min-width:0; box-sizing:border-box; font:inherit; font-size:13px; border:1px solid var(--dsw-alias-border-l3); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:inherit; padding:8px 10px;}
    .lpit summary {cursor:pointer; font-size:13px; margin:4px 0;}
    .lpit-error {color:var(--dsw-alias-state-error-primary); font-size:13px;}
    .lpit-list {display:flex; flex-direction:column; align-items:flex-end; gap:14px; list-style:none; padding:0; margin:0;}
    .lpit-item {width:min(100%, 230px); box-sizing:border-box; border:1px solid var(--dsw-alias-border-l3); border-radius:12px; padding:8px 10px; background:var(--dsw-alias-bg-layer-1);}
    .lpit-item p {overflow-wrap:anywhere;}
    .lpit-thumb {height:110px; width:100%; border-radius:8px; display:flex; align-items:center; justify-content:center; overflow:hidden; text-decoration:none; color:inherit; margin-bottom:6px; background:var(--dsw-alias-bg-layer-2);}
    .lpit-thumb img {height:100%; width:100%; object-fit:contain;}
    .lpit-input {display:none;}
  `;

  function Icon() {
    return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2 }),
    h('path', { d: 'M3 10.5 6 7.5l2 2 2-1.6 3 3.5' }), h('circle', { cx: 10.7, cy: 5.6, r: .75 }));
  }

  function button(text, onClick, properties, primary = false) {
    return h('button', { type: 'button', className: `lpit-btn${primary ? ' lpit-btn-primary' : ''}`,
      onClick, ...properties }, text);
  }

  function Thumbnail({ record, t }) {
    const anchor = useRef(null);
    const [state, setState] = useState({});
    const [attempt, retry] = useState(0);
    useEffect(() => {
      const lifetime = new AbortController();
      let url, observer;
      setState({});
      const load = async () => {
        try {
          const blob = await controller.preview(record, lifetime.signal);
          if (lifetime.signal.aborted) return;
          url = URL.createObjectURL(blob);
          setState({ url });
        } catch {
          if (!lifetime.signal.aborted) setState({ failed: true });
        }
      };
      if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(entries => {
          if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
        }, { rootMargin: '150px' });
        if (anchor.current) observer.observe(anchor.current);
      } else void load();
      return () => {
        observer?.disconnect();
        lifetime.abort();
        if (url) URL.revokeObjectURL(url);
      };
    }, [record.id, attempt]);
    return h('div', { ref: anchor }, state.url
      ? h('a', { className: 'lpit-thumb', href: state.url, target: '_blank', rel: 'noreferrer', 'aria-label': t('open', { name: record.name }) },
        h('img', { src: state.url, alt: record.name, onError: () => setState({ failed: true }) }))
      : h('div', { className: 'lpit-thumb' }, state.failed
        ? button(`${t('imageFailed')} · ${t('retry')}`, () => retry(value => value + 1)) : h(Icon)));
  }

  function Panel({ t }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const [code, setCode] = useState('');
    const [showCode, setShowCode] = useState(false);
    const [copyStatus, setCopyStatus] = useState('');
    const [allowSync, setAllowSync] = useState(false);
    const input = useRef(null);
    const issue = state.issue ?? state.netIssue;
    const issueKey = issue && Object.hasOwn(messages.en, `error.${issue}`) ? `error.${issue}` : 'error.generic';
    const unavailable = state.busy || state.folderBusy;
    const accept = files => { if (files.length && !unavailable) void controller.send([...files]); };
    const pairForm = h('details', null, h('summary', null, t('pairHeading')),
      h('form', { className: 'lpit-block', onSubmit: event => {
        event.preventDefault();
        if (code.trim() && !unavailable) { void controller.pair(code); setShowCode(false); setCopyStatus(''); }
      } }, state.hasVault && h('p', { className: 'lpit-muted' }, t('switchInfo')),
      h('label', { className: 'lpit-muted' }, t('pairCode'), h('input', { type: 'text', autoComplete: 'off', spellCheck: false,
        value: code, maxLength: 64, onChange: event => setCode(event.currentTarget.value) })),
      h('div', null, button(t('pair'), undefined, { type: 'submit', disabled: unavailable || !code.trim() }))));
    const pairing = showCode && h('section', { className: 'lpit-block' },
      h('p', { className: 'lpit-muted' }, t('pairingWarning')),
      h('label', { className: 'lpit-muted' }, t('pairCode'), h('input', { type: 'text', readOnly: true, spellCheck: false,
        autoComplete: 'off', value: controller.revealCode() ?? '', onFocus: event => event.currentTarget.select() })),
      h('div', { className: 'lpit-tools' }, button(t('copy'), async () => {
        try { await navigator.clipboard.writeText(controller.revealCode()); setCopyStatus('copied'); }
        catch { setCopyStatus('copyFailed'); }
      }), button(t('closePair'), () => { setShowCode(false); setCopyStatus(''); })),
      copyStatus && h('p', { className: 'lpit-muted', role: 'status' }, t(copyStatus)), pairForm);
    const controls = h('section', { className: 'lpit-block' },
      h('p', { className: 'lpit-muted' }, t(state.supported ? 'folderHelp' : 'unsupported')),
      state.supported && (!state.folderName || state.status === 'folder-changed') && h('label', { className: 'lpit-muted lpit-consent' },
        h('input', { type: 'checkbox', checked: allowSync, onChange: event => setAllowSync(event.currentTarget.checked) }), t('folderRisk')),
      state.supported && h('div', { className: 'lpit-tools' },
        (!state.folderName || state.status === 'folder-changed') && button(t('connect'), () => {
          if (allowSync) { controller.connectFolder(); setAllowSync(false); }
        }, { disabled: unavailable || !allowSync }),
        state.status === 'permission' && button(t('resume'), controller.resumeFolder, { disabled: unavailable }),
        state.folderName && button(t('disconnect'), controller.disconnect, { disabled: unavailable }),
        state.folderName && button(t('check'), controller.refresh, { disabled: unavailable })),
      state.status !== 'idle' && h('p', { className: 'lpit-state' }, t(`status.${state.status}`, { name: state.folderName ?? '' })));
    return h('section', { className: 'lpit', 'aria-label': t('panel'), onPaste: event => {
      if (!state.hasVault || event.target instanceof HTMLInputElement) return;
      const files = [...event.clipboardData.files];
      if (files.length) { event.preventDefault(); accept(files); }
    }, onDragOver: event => {
      if (state.hasVault && event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }
    }, onDrop: event => {
      if (state.hasVault && event.dataTransfer.files.length) { event.preventDefault(); accept(event.dataTransfer.files); }
    } }, h('style', null, css), h('div', { className: 'lpit-inner' },
      h('header', { className: 'lpit-hdr' }, h('div', null, h('h1', null, t('panel')), h('p', { className: 'lpit-muted' }, t('intro'))),
        state.hasVault && button(t('device'), () => { setShowCode(value => !value); setCopyStatus(''); }, { 'aria-expanded': showCode })),
      issue && h('p', { className: 'lpit-error', role: 'alert' }, t(issueKey)),
      !state.ready ? h('p', { className: 'lpit-muted', role: 'status' }, t('loading'))
        : !state.hasVault ? h('section', { className: 'lpit-block' }, h('p', null, t('setup')),
          h('div', null, button(t('create'), controller.create, { disabled: unavailable }, true)), pairForm)
          : h(React.Fragment, null, pairing, controls,
            h('section', { className: 'lpit-block' },
              h('div', { className: 'lpit-tools' }, h('input', { ref: input, className: 'lpit-input', type: 'file', multiple: true,
                accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', onChange: event => {
                  accept(event.currentTarget.files); event.currentTarget.value = '';
                } }), button(t(state.busy ? 'sending' : 'send'), () => input.current?.click(), { disabled: unavailable }, true),
              h('p', { className: 'lpit-muted' }, t('sendHelp'))),
              h('p', { className: 'lpit-muted', role: 'status' }, state.notice ? t(`notice.${state.notice.type}`, { count: state.notice.count }) : ''),
              state.records.length === 0 ? h('p', { className: 'lpit-muted' }, t('empty'))
                : h('ul', { className: 'lpit-list' }, ...[...state.records].reverse().map(record => h('li', { key: record.id, className: 'lpit-item' },
                  h(Thumbnail, { record, t }), h('p', { className: 'lpit-state' }, record.name),
                  h('p', { className: 'lpit-muted' }, new Date(record.time).toLocaleString()),
                  state.folderName && h('p', { className: 'lpit-muted' }, t(state.mapping?.get(record.id)?.status === 'saved' ? 'saved' : 'pending')))))))));
  }

  ctx.effect(() => ctx.locale.register(ns, messages));
  const translate = ctx.locale.bind(ns);
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: ns, locale: ns }, Panel));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: ns,
    locale: ns, order: 50, label: () => translate('panel') }, Icon));
}
