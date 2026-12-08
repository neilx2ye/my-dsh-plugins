export function createTransferPanel(React, controller, ctx, composer) {
  const h = React.createElement;
  const { useEffect, useId, useRef, useState, useSyncExternalStore } = React;
  const ns = 'local-private-image-transfer';
  const messages = {
    zh: {
      panel: '私人传图', intro: '直接传到 配置的桌面的「DSH 共享图片」，不发给 AI。',
      start: '开始传图', pair: '配对设备', pairTitle: '在另一台设备打开这个对话', enterCode: '输入已有配对码',
      code: '配对码', open: '打开对话', copy: '复制配对码', copied: '配对码已复制', copyFailed: '请手动复制配对码',
      pairWarning: '持码且有本 DSH 所有者权限的人可以访问这个对话。不要把配对码发给别人。',
      switchWarning: '打开另一段私人对话时，当前未发送图片会清空。',
      loading: '正在打开…', empty: '还没有图片。可以在下面粘贴、拖入或选择图片。',
      composer: '传图输入框', choose: '添加图片', caption: '粘贴、拖入或选择图片，也可以加一句说明',
      hint: '回车发送 · Shift+Enter 换行。桌面副本可被这台电脑上有共享权限的人访问。',
      newHint: '单独输入 /new，按回车后可确认清空。', clear: '清空记录', clearing: '正在清空…',
      newUsage: '请单独输入 /new；本次没有发送图片。', recordGone: '这张图已不在对话中。',
      clearTitle: '清空这个私人对话的记录？',
      clearHelp: '所有配对设备上的这个对话都会清空，且不能撤销。待发送图片、已保存到桌面的文件和其他对话不受影响。',
      clearFailed: '未能确认清空完成。请关闭此窗口，查看还有哪些记录。', cleared: '私人对话记录已清空，桌面文件未删除。',
      'error.cleared-during-send': '发送时对话记录发生了变化。未保存的图片仍在输入框，可以重试。',
      send: '发送到 配置的桌面', sending: '正在传图…', addFirst: '先添加一张图片再发送。',
      busy: '正在处理上一批图片。', pending: '{count} 张待发送', preview: '预览 {name}',
      remove: '移除', removeName: '移除待发送图片 {name}', close: '关闭', closePreview: '收起预览',
      imageFailed: '图片无法预览', retry: '重试',
      saved: '已存到 配置的桌面', unsaved: '已在对话中 · 未存到桌面',
      missingFile: '桌面文件不在原位置，正在复查', unverified: '暂时无法检查桌面文件',
      desktopFile: '桌面文件名：{filename}', save: '存到 配置的桌面', download: '下载原图',
      delete: '删除对话图片', confirmDelete: '确认删除这张图片？', cancel: '取消',
      deleteHelp: '只删除私人对话中的图片，不删除已存到 配置的桌面的副本。此操作不可撤销。', deleteFailed: '未能删除，请重试。',
      'notice.saved': '{count} 张已存到 配置的桌面。', 'notice.pending': '{count} 张已进入对话，但未存到桌面；可点图片重试。',
      'notice.unsent': '{count} 张未发送，已留在输入框中。',
      'error.invalid-code': '配对码格式不正确。', 'error.vault-missing': '这个 DSH 实例没有对应的私人对话。',
      'error.image-size': '每张图片需大于 0 且不超过 8 MB。', 'error.image-type': '支持 JPG、PNG、WebP、GIF 和 AVIF 图片。',
      'error.too-many': '输入框最多容纳 8 张图片。', 'error.vault-full': '这个私人对话的图片已经存满。',
      'error.desktop-unavailable': '没有存到 配置的桌面。图片仍在私人对话中，可以重试。',
      'error.generic': '操作未完成，请检查 DSH 连接后重试。',
    },
    en: {
      panel: 'Private image transfer', intro: 'Send images to the encrypted private conversation without AI.',
      start: 'Start sending images', pair: 'Pair devices', pairTitle: 'Open this conversation on another device', enterCode: 'Enter an existing pairing code',
      code: 'Pairing code', open: 'Open conversation', copy: 'Copy pairing code', copied: 'Pairing code copied', copyFailed: 'Copy the pairing code manually',
      pairWarning: 'Anyone with this code and owner access to this DSH can access the conversation. Keep the code private.',
      switchWarning: 'Opening another conversation clears your unsent images.',
      loading: 'Opening…', empty: 'No images yet. Paste, drop, or choose an image below.',
      composer: 'Image composer', choose: 'Add images', caption: 'Paste, drop, or choose images. Add a caption if you like.',
      hint: 'Enter to send · Shift+Enter for a new line. The desktop copy is visible to people with access to the shared folder.',
      newHint: 'Enter /new on its own and confirm to clear history.', clear: 'Clear history', clearing: 'Clearing…',
      newUsage: 'Enter /new on its own. No images were sent.', recordGone: 'This image is no longer in the conversation.',
      clearTitle: 'Clear this private conversation’s history?',
      clearHelp: 'This clears this conversation on all paired devices and cannot be undone. Drafts, saved desktop files, and other conversations are not affected.',
      clearFailed: 'Could not confirm that history was cleared. Close this dialog to check which images remain.', cleared: 'Private conversation history cleared. Desktop files were not deleted.',
      'error.cleared-during-send': 'History changed while sending. Images that did not make it are still in the composer and can be retried.',
      send: 'Send images', sendDesktop: 'Send and save to the configured desktop', 'notice.sent': '{count} image(s) sent.', sending: 'Sending images…', addFirst: 'Add an image to send first.',
      busy: 'The previous batch is still being processed.', pending: '{count} image(s) ready', preview: 'Preview {name}',
      remove: 'Remove', removeName: 'Remove draft image {name}', close: 'Close', closePreview: 'Collapse preview',
      imageFailed: 'Could not preview image', retry: 'Retry',
      saved: 'Saved to the configured desktop', unsaved: 'In the conversation only · Not on the desktop',
      missingFile: 'The desktop file is missing; checking again', unverified: 'Could not verify the desktop file',
      desktopFile: 'Desktop filename: {filename}', save: 'Save to the configured desktop', download: 'Download original',
      delete: 'Delete conversation image', confirmDelete: 'Delete this image?', cancel: 'Cancel',
      deleteHelp: 'This removes the image permanently from the private conversation, not from the configured desktop.', deleteFailed: 'Could not delete the image. Try again.',
      'notice.saved': '{count} image(s) saved to the configured desktop.', 'notice.pending': '{count} image(s) are in the conversation but not on the desktop. Open an image to retry.',
      'notice.unsent': '{count} image(s) were not sent and remain in the composer.',
      'error.invalid-code': 'The pairing code is invalid.', 'error.vault-missing': 'This conversation was not found on this DSH instance.',
      'error.image-size': 'Each image must be nonempty and at most 8 MB.', 'error.image-type': 'Supported formats: JPG, PNG, WebP, GIF, and AVIF.',
      'error.too-many': 'The composer can hold up to eight images.', 'error.vault-full': 'This private conversation is full.',
      'error.desktop-unavailable': 'Could not save to the configured desktop. The conversation image is intact; you can retry.',
      'error.generic': 'Could not finish the operation. Check your connection and retry.',
    },
  };
  const css = `
    .lpit {box-sizing:border-box; height:100%; min-height:0; display:flex; flex-direction:column; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); padding-top:var(--dsh-frame-top-clearance, 0px);}
    .lpit-wrap {width:min(100%, 800px); box-sizing:border-box; padding-inline:clamp(12px,4vw,24px); margin-inline:auto;}
    .lpit-header {display:flex; justify-content:space-between; align-items:flex-start; gap:10px; padding-block:14px 10px;}
    .lpit h1 {font-size:21px; line-height:1.35; margin:0 0 3px;}
    .lpit p {margin:0; line-height:1.5;}
    .lpit-muted,.lpit-problem {font-size:13px; color:var(--dsw-alias-label-secondary);}
    .lpit-problem {color:var(--dsw-alias-state-error-primary);}
    .lpit-scroll {flex:1; min-height:0; overflow:auto; padding-block:12px;}
    .lpit-list {display:flex; flex-direction:column; align-items:flex-end; gap:14px; list-style:none; padding-block:0;}
    .lpit-card {box-sizing:border-box; width:min(310px, 100%); border:1px solid var(--dsw-alias-border-l3); border-radius:14px; padding:8px 10px; background:var(--dsw-alias-bg-layer-1);}
    .lpit-thumb {width:100%; height:124px; border:0; padding:0; border-radius:9px; overflow:hidden; background:var(--dsw-alias-bg-layer-2); color:inherit; display:grid; place-items:center;}
    button.lpit-thumb {cursor:zoom-in;}
    .lpit-thumb img,.lpit-inline-preview img {width:100%; height:100%; object-fit:contain;}
    .lpit-name,.lpit-caption {margin-top:5px!important; overflow-wrap:anywhere; white-space:pre-wrap; font-size:14px;}
    .lpit-filename {white-space:nowrap; overflow:hidden; text-overflow:ellipsis;}
    .lpit-composer {padding-block:8px max(12px, env(safe-area-inset-bottom));}
    .lpit-box {border:1px solid var(--dsw-alias-border-l3); border-radius:18px; padding:10px 12px; background:var(--dsw-alias-bg-layer-1); display:flex; flex-direction:column; gap:6px;}
    .lpit-box:focus-within,.lpit-box.lpit-drag {border-color:var(--dsw-alias-state-business-primary);}
    .lpit textarea {resize:none; width:100%; box-sizing:border-box; background:transparent; color:inherit; border:0; padding:5px 2px; font:inherit; min-height:46px;}
    .lpit-tools {display:flex; flex-wrap:wrap; align-items:center; gap:8px;}
    .lpit-composer-tools {justify-content:space-between;}
    .lpit-btn {background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l3); border-radius:8px; padding:7px 10px; font:inherit; font-size:13px; cursor:pointer; text-decoration:none;}
    .lpit-btn:hover:not(:disabled) {background:var(--dsw-alias-interactive-bg-hover);}
    .lpit-btn:disabled {opacity:.55; cursor:default;}
    .lpit-primary {background:var(--dsw-alias-button-primary-fill); border-color:transparent; color:var(--dsw-alias-label-primary-foreground);}
    .lpit-primary:hover:not(:disabled) {background:var(--dsw-alias-button-primary-hover);}
    .lpit-text {background:transparent; border:0; color:var(--dsw-alias-label-secondary); cursor:pointer; font:inherit; font-size:13px; padding:3px;}
    .lpit-text:hover {text-decoration:underline; color:var(--dsw-alias-label-primary);}
    .lpit :focus-visible {outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px;}
    .lpit-rail {display:flex; align-items:flex-start; gap:8px; list-style:none; padding:3px; margin:0; overflow:auto;}
    .lpit-draft {width:96px; flex:0 0 96px; border:1px solid var(--dsw-alias-border-l3); border-radius:10px; padding:4px; box-sizing:border-box;}
    .lpit-draft .lpit-thumb {height:54px;}
    .lpit-inline-preview {position:relative; height:min(25dvh,220px); border-radius:8px; overflow:hidden; background:var(--dsw-alias-bg-layer-2);}
    .lpit-inline-preview button {position:absolute; inset:5px 5px auto auto;}
    .lpit-pair {padding-block:8px 12px; display:flex; flex-direction:column; gap:8px;}
    .lpit-pair input {width:100%; box-sizing:border-box; background:var(--dsw-alias-bg-layer-1); color:inherit; border:1px solid var(--dsw-alias-border-l3); border-radius:8px; padding:8px; font:inherit;}
    .lpit-dialog {box-sizing:border-box; width:min(92vw, 840px); max-height:92dvh; overflow:auto; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l3); border-radius:12px; padding:14px;}
    .lpit-dialog::backdrop {background:color-mix(in srgb, var(--dsw-alias-label-primary) 30%, var(--dsw-alias-bg-base) 55%);}
    .lpit-dialog.lpit-confirm {width:min(92vw, 440px);}
    .lpit-dialog h2 {margin:0 0 6px; font-size:16px; overflow-wrap:anywhere;}
    .lpit-dialog img {display:block; max-height:68dvh; max-width:100%; margin:10px auto;}
    .lpit-dialog .lpit-tools {margin-top:8px;}
  `;

  function Icon() {
    return h('svg', { width:16, height:16, viewBox:'0 0 16 16', fill:'none', stroke:'currentColor', strokeWidth:1.2,
      strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true },
    h('rect', { x:2, y:2.5, width:12, height:11, rx:2 }), h('path', { d:'M3 10.5 6 7.5l2 2 2-1.6 3 3.5' }),
    h('circle', { cx:10.7, cy:5.6, r:.75 }));
  }

  function button(label, onClick, props = {}) {
    return h('button', { type:'button', className:'lpit-btn', onClick, ...props }, label);
  }

  function useObjectUrl(blob) {
    const [state, setState] = useState();
    useEffect(() => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      setState({ blob, url });
      return () => URL.revokeObjectURL(url);
    }, [blob]);
    return state?.blob === blob ? state?.url : undefined;
  }

  function ImageTile({ item, t, onPreview, onRemove, previewed, disabled }) {
    const url = useObjectUrl(item.blob);
    const [failed, setFailed] = useState(false);
    return h('li', { className:'lpit-draft' },
      h('button', { type:'button', className:'lpit-thumb', 'aria-pressed':previewed, 'aria-label':t('preview', { name:item.name }), onClick:onPreview },
        failed ? t('imageFailed') : url && h('img', { src:url, alt:'', onError:() => setFailed(true) })),
      button(t('remove'), onRemove, { className:'lpit-text', disabled, 'aria-label':t('removeName', { name:item.name }) }));
  }

  function PreviewInside({ item, t, close }) {
    const url = useObjectUrl(item.blob);
    const [failed, setFailed] = useState(false);
    return h('div', { className:'lpit-inline-preview' }, failed
      ? h('p', { role:'status' }, t('imageFailed')) : url && h('img', { src:url, alt:item.name, onError:() => setFailed(true) }),
    button(t('closePreview'), close));
  }

  function HistoryTile({ record, t, open, disabled, desktopEnabled }) {
    const anchor = useRef(null);
    const [blob, setBlob] = useState();
    const [failed, setFailed] = useState(false);
    const [attempt, retry] = useState(0);
    const url = useObjectUrl(blob);
    useEffect(() => {
      const life = new AbortController();
      let observer;
      setFailed(false);
      const load = async () => {
        try {
          const image = await controller.preview(record, life.signal);
          if (!life.signal.aborted) setBlob(image);
        } catch { if (!life.signal.aborted) setFailed(true); }
      };
      if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(entries => {
          if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
        }, { rootMargin:'128px' });
        observer.observe(anchor.current);
      } else void load();
      return () => { life.abort(); observer?.disconnect(); };
    }, [record.id, attempt]);
    const state = record.desktop?.state;
    const status = state === 'saved' ? 'saved' : state === 'missing' ? 'missingFile'
      : state === 'unavailable' && record.desktop.filename ? 'unverified' : 'unsaved';
    return h('li', { className:'lpit-card', ref:anchor },
      failed ? button(t('retry'), () => retry(value => value + 1))
        : blob && url ? h('button', { className:'lpit-thumb', type:'button', 'aria-label':t('preview', { name:record.name }),
          onClick:() => open({ id:record.id, blob }) }, h('img', { src:url, alt:'', onError:() => setFailed(true) }))
          : h('div', { className:'lpit-thumb', 'aria-busy':true }, h(Icon)),
      h('p', { className:'lpit-name' }, record.name), record.caption && h('p', { className:'lpit-caption' }, record.caption),
      desktopEnabled && h('p', { className:'lpit-muted' }, t(status)), record.desktop?.filename &&
        h('p', { className:'lpit-muted lpit-filename', title:record.desktop.filename }, t('desktopFile', record.desktop)),
      h('div', { className:'lpit-tools' }, !blob && button(t('preview', { name:record.name }), () => open({ id:record.id }), { className:'lpit-text' }),
        desktopEnabled && !record.desktop?.filename && button(t('save'), () => controller.retryDesktop(record.id), { className:'lpit-text', disabled })));
  }

  function HistoryDialog({ record, data, close, t, desktopEnabled }) {
    const ref = useRef(null);
    const heading = useId();
    const [blob, setBlob] = useState(data.blob);
    const [failed, setFailed] = useState();
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [progress, setProgress] = useState();
    const url = useObjectUrl(blob);
    useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
    useEffect(() => {
      if (data.blob) return;
      const life = new AbortController();
      controller.preview(record, life.signal).then(value => { if (!life.signal.aborted) setBlob(value); },
        () => { if (!life.signal.aborted) setFailed('imageFailed'); });
      return () => life.abort();
    }, [record.id]);
    const dismiss = () => ref.current?.close();
    const deleteImage = async () => {
      setProgress('delete'); setFailed(undefined);
      try { if (await controller.deleteRecord(record.id)) dismiss(); else setFailed('deleteFailed'); }
      finally { setProgress(undefined); }
    };
    const saveImage = async () => {
      setProgress('save'); setFailed(undefined);
      try { if (!await controller.retryDesktop(record.id)) setFailed('error.desktop-unavailable'); }
      finally { setProgress(undefined); }
    };
    return h('dialog', { className:'lpit-dialog', ref, onClose:close, 'aria-labelledby':heading,
      onCancel:event => { if (progress) event.preventDefault(); } },
    h('h2', { id:heading }, confirmDelete ? t('confirmDelete') : record.name),
    confirmDelete ? h('p', { className:'lpit-muted' }, t('deleteHelp'))
      : url ? h('img', { src:url, alt:record.name, onError:() => setFailed('imageFailed') }) : !failed && h('p', null, t('loading')),
    failed && h('p', { className:'lpit-problem', role:'alert' }, t(failed)),
    !confirmDelete && record.desktop?.state === 'saved' && h('p', { className:'lpit-muted', role:'status' }, t('saved')),
    h('div', { className:'lpit-tools' },
      button(t(confirmDelete ? 'cancel' : 'close'), confirmDelete ? () => { setConfirmDelete(false); setFailed(undefined); } : dismiss,
        { autoFocus:true, disabled:!!progress }),
      confirmDelete ? button(t('delete'), deleteImage, { disabled:!!progress })
        : h(React.Fragment, null, desktopEnabled && !record.desktop?.filename && button(t('save'), saveImage, { disabled:!!progress }),
          url && h('a', { href:url, download:record.name, className:'lpit-btn' }, t('download')),
          button(t('delete'), () => setConfirmDelete(true), { disabled:!!progress }))));
  }

  function ClearHistoryDialog({ t, close, onCleared }) {
    const ref = useRef(null);
    const heading = useId(), description = useId();
    const [pending, setPending] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
    return h('dialog', { ref, className:'lpit-dialog lpit-confirm', 'aria-labelledby':heading, 'aria-describedby':description,
      onClose:close, onCancel:event => { if (pending) event.preventDefault(); }, onKeyDown:event => event.stopPropagation() },
    h('h2', { id:heading }, t('clearTitle')),
    h('p', { id:description, className:'lpit-muted' }, t('clearHelp')),
    pending && h('p', { className:'lpit-muted', role:'status' }, t('clearing')),
    failed && h('p', { className:'lpit-problem', role:'alert' }, t('clearFailed')),
    h('div', { className:'lpit-tools' },
      button(t('cancel'), () => ref.current.close(), { autoFocus:true, disabled:pending }),
      button(t(pending ? 'clearing' : 'clear'), async () => {
        setPending(true); setFailed(false);
        try {
          if (await controller.clearHistory()) {
            onCleared();
            ref.current?.close();
          } else setFailed(true);
        } finally { setPending(false); }
      }, { className:'lpit-btn lpit-problem', disabled:pending || failed })));
  }

  function Panel({ t }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const [caption, setCaption] = useState('');
    const [previewId, setPreviewId] = useState();
    const [dialog, setDialog] = useState();
    const [clearOpen, setClearOpen] = useState(false);
    const [pair, setPair] = useState(false);
    const [code, setCode] = useState('');
    const [feedback, setFeedback] = useState();
    const [copy, setCopy] = useState();
    const [dragging, setDragging] = useState(false);
    const file = useRef(null), text = useRef(null), scroll = useRef(null), atEnd = useRef(true);
    const last = state.records.at(-1)?.id;
    useEffect(() => { if (scroll.current && atEnd.current) scroll.current.scrollTop = scroll.current.scrollHeight; }, [last]);
    useEffect(() => { setCaption(''); setPreviewId(undefined); setDialog(undefined); setClearOpen(false); setFeedback(undefined); setPair(false); }, [state.revision]);
    useEffect(() => {
      if (state.hasVault && window.matchMedia('(pointer: fine)').matches) text.current?.focus({ preventScroll:true });
    }, [state.hasVault, state.revision]);
    const preview = state.drafts.find(item => item.id === previewId);
    const current = state.records.find(item => item.id === dialog?.id);
    useEffect(() => {
      if (dialog && !current) {
        setDialog(undefined);
        setFeedback('recordGone');
        text.current?.focus({ preventScroll:true });
      }
    }, [dialog, current]);
    const issue = state.issue ?? state.netIssue;
    const issueKey = issue && Object.hasOwn(messages.en, `error.${issue}`) ? `error.${issue}` : 'error.generic';
    const focus = () => text.current?.focus({ preventScroll:true });
    const add = files => {
      if (!files.length) return;
      if (state.busy) { setFeedback('busy'); return; }
      setFeedback(undefined);
      focus();
      void controller.stage([...files]).then(focus);
    };
    const clearCommand = composer.startsNew(caption);
    const send = async () => {
      if (state.busy || clearOpen) return;
      if (clearCommand) {
        if (composer.isNew(caption)) { setFeedback(undefined); setClearOpen(true); }
        else setFeedback('newUsage');
        return;
      }
      if (!state.drafts.length) { setFeedback('addFirst'); return; }
      setFeedback(undefined); setPreviewId(undefined); atEnd.current = true;
      const result = await controller.sendDrafts(caption);
      if (result && !result.remaining) setCaption(current => current === caption ? '' : current);
      if (document.activeElement === document.body) focus();
    };
    const notice = state.notice;
    const pairBox = h('div', { className:'lpit-pair lpit-wrap' }, state.hasVault && h(React.Fragment, null,
      h('p', { className:'lpit-muted' }, t('pairTitle')), h('p', { className:'lpit-muted' }, t('pairWarning')),
      h('label', null, t('code'), h('input', { type:'text', readOnly:true, value:controller.revealCode() ?? '', onFocus:event => event.currentTarget.select() })),
      h('div', { className:'lpit-tools' }, button(t('copy'), async () => {
        try { await navigator.clipboard.writeText(controller.revealCode()); setCopy('copied'); }
        catch { setCopy('copyFailed'); }
      }), copy && h('p', { role:'status', className:'lpit-muted' }, t(copy)))),
    h('form', { className:'lpit-pair', onSubmit:event => { event.preventDefault(); if (code.trim() && !state.busy) void controller.pair(code); } },
      state.drafts.length > 0 && h('p', { className:'lpit-muted' }, t('switchWarning')),
      h('label', null, t('enterCode'), h('input', { type:'text', value:code, maxLength:64, autoComplete:'off', spellCheck:false,
        onChange:event => setCode(event.currentTarget.value) })),
      h('div', null, button(t('open'), undefined, { type:'submit', disabled:!code.trim() || state.busy }))));
    return h('section', { className:'lpit', 'aria-label':t('panel'), onPaste:event => {
      if (!state.hasVault || dialog || clearOpen || !event.clipboardData.files.length) return;
      if (event.target instanceof HTMLInputElement) return;
      event.preventDefault(); add(event.clipboardData.files);
    }, onDragOver:event => {
      if (!state.hasVault || !event.dataTransfer.types.includes('Files')) return;
      const blocked = state.busy || dialog || clearOpen;
      event.preventDefault(); setDragging(!blocked); event.dataTransfer.dropEffect = blocked ? 'none' : 'copy';
    }, onDragLeave:event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
    }, onDrop:event => {
      setDragging(false);
      if (state.hasVault && event.dataTransfer.files.length) { event.preventDefault(); if (!dialog && !clearOpen) add(event.dataTransfer.files); }
    } }, h('style', null, css),
    h('header', { className:'lpit-header lpit-wrap' }, h('div', null, h('h1', null, t('panel')), h('p', { className:'lpit-muted' }, t('intro'))),
      state.ready && button(t('pair'), () => setPair(value => !value), { 'aria-expanded':pair })), pair && pairBox,
    h('div', { className:'lpit-scroll', ref:scroll, onScroll:event => {
      const box = event.currentTarget; atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    } }, !state.ready ? h('p', { className:'lpit-wrap' }, t('loading')) : !state.hasVault
      ? h('div', { className:'lpit-wrap' }, issue && h('p', { role:'alert', className:'lpit-problem' }, t(issueKey)),
        button(t('start'), controller.create, { className:'lpit-btn lpit-primary', disabled:state.busy }))
      : state.records.length > 0 ? h('ul', { className:'lpit-wrap lpit-list' }, ...state.records.map(record => h(HistoryTile, { key:record.id, record, t, open:setDialog, disabled:state.busy, desktopEnabled:state.desktopEnabled })))
        : !state.netIssue && h('p', { className:'lpit-wrap lpit-muted' }, t(state.recordsLoaded ? 'empty' : 'loading'))),
    state.hasVault && h('form', { className:'lpit-wrap lpit-composer', 'aria-label':t('composer'), onSubmit:event => { event.preventDefault(); void send(); } },
      h('div', { className:`lpit-box${dragging ? ' lpit-drag' : ''}` },
        state.drafts.length > 0 && h(React.Fragment, null,
          h('p', { className:'lpit-muted', role:'status' }, t('pending', { count:state.drafts.length })),
          h('ul', { className:'lpit-rail' }, ...state.drafts.map(item => h(ImageTile, { key:item.id, item, t, disabled:state.busy, previewed:previewId === item.id,
            onPreview:() => { setPreviewId(previous => previous === item.id ? undefined : item.id); focus(); },
            onRemove:() => { controller.removeDraft(item.id); focus(); } })))),
        preview && h(PreviewInside, { key:preview.id, item:preview, t, close:() => { setPreviewId(undefined); focus(); } }),
        h('textarea', { ref:text, rows:2, maxLength:180, value:caption, placeholder:t('caption'), 'aria-label':t('caption'),
          onChange:event => { setCaption(event.currentTarget.value); setFeedback(undefined); }, onKeyDown:event => {
            if (event.key === 'Escape' && preview && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
              setPreviewId(undefined); event.stopPropagation();
            }
            if (composer.enterToSend(event.nativeEvent)) { event.preventDefault(); void send(); }
          } }),
        h('div', { className:'lpit-tools lpit-composer-tools' },
          h('input', { ref:file, hidden:true, type:'file', multiple:true, accept:'image/png,image/jpeg,image/webp,image/gif,image/avif',
            onChange:event => { add(event.currentTarget.files); event.currentTarget.value = ''; } }),
          button(t('choose'), () => file.current?.click(), { disabled:state.busy }),
          button(t(state.sending ? 'sending' : clearCommand ? 'clear' : state.desktopEnabled ? 'sendDesktop' : 'send'), undefined,
            { type:'submit', className:'lpit-btn lpit-primary', disabled:state.busy || (!clearCommand && !state.drafts.length), 'aria-keyshortcuts':'Enter' })),
        h('p', { className:'lpit-muted' }, `${t('hint')} ${t('newHint')}`),
        feedback && h('p', { className:'lpit-muted', role:'status' }, t(feedback)),
        issue && h('p', { className:'lpit-problem', role:'alert' }, t(issueKey)),
        notice && h('p', { className:'lpit-muted', role:'status' }, ['saved','pending','sent','unsent'].filter(key => notice[key] > 0)
          .map(key => t(`notice.${key}`, { count:notice[key] })).join(' ')))),
    current && h(HistoryDialog, { key:current.id, record:current, data:dialog, t, desktopEnabled:state.desktopEnabled, close:() => setDialog(undefined) }),
    clearOpen && h(ClearHistoryDialog, { t, close:() => { setClearOpen(false); focus(); }, onCleared:() => {
      setCaption(currentCaption => composer.isNew(currentCaption) ? '' : currentCaption);
      setFeedback('cleared'); setDialog(undefined); atEnd.current = true;
    } }));
  }

  ctx.effect(() => ctx.locale.register(ns, messages));
  const translate = ctx.locale.bind(ns);
  ctx.slots.inject('main', () => ctx.slots.register({ name:'main', key:ns, locale:ns }, Panel));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name:'sidebar.panellist', id:ns, locale:ns,
    order:50, label:() => translate('panel') }, Icon));
}
