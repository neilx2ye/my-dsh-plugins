window.__ModuleLoader__.load({
  id: '@local/save-chat-image',
  factory(require) {
    const { createElement: h } = require('react');
    const ns = 'local-save-chat-image';
    const iconKey = `${ns}.desktop`;
    const extensions = new Map([
      ['image/png', ['png']], ['image/jpeg', ['jpg', 'jpeg']],
      ['image/webp', ['webp']], ['image/gif', ['gif']],
    ]);
    const dictionary = {
      zh: {
        save: '保存图片到桌面…',
        saved: '图片已保存到你选择的位置。',
        failed: '未能保存图片。请重试，或在图片菜单中选择「下载」。',
      },
      en: {
        save: 'Save image to desktop…',
        saved: 'Image saved to the selected location.',
        failed: 'Could not save the image. Try again or choose Download from the image menu.',
      },
    };

    function DesktopIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.25, strokeLinecap: 'round', 'aria-hidden': true,
      }, h('rect', { x: 2, y: 2.5, width: 12, height: 8.5, rx: 1.5 }),
      h('path', { d: 'M8 11v2.5m-2.5 0h5' }));
    }

    function suggestedName(name, suffixes) {
      const clean = (typeof name === 'string' ? name : '').split(/[\\/]/u).pop()
        .replace(/[<>:"|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '_')
        .replace(/^[.\s]+|[.\s]+$/gu, '');
      const dot = clean.lastIndexOf('.');
      const ext = clean.slice(dot + 1).toLowerCase();
      const matches = dot > 0 && suffixes.includes(ext);
      const hasImageSuffix = dot > 0 && [...extensions.values()].some(list => list.includes(ext));
      const suffix = matches ? clean.slice(dot + 1) : suffixes[0];
      let stem = (hasImageSuffix ? clean.slice(0, dot) : clean).replace(/[.\s]+$/gu, '') || 'image';
      if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu.test(stem)) stem = `_${stem}`;
      // 60 code points keep even 4-byte characters within common 255-byte filename limits.
      return `${[...stem].slice(0, 60).join('')}.${suffix}`;
    }

    function localImageUrl(value) {
      if (typeof value !== 'string') return undefined;
      try {
        const url = new URL(value);
        if (url.protocol === 'blob:' && url.origin === window.location.origin) return url.href;
      } catch { /* Not an already loaded DSH image. */ }
    }

    async function saveImage(url, mediaType, filename, signal) {
      if (signal.aborted) return false;
      const operation = new AbortController();
      try {
        // Open inside the menu's user gesture, before any await. Start reading the
        // existing blob before waiting for the picker: the attachment cache owns its URL.
        const pick = window.showSaveFilePicker({ startIn: 'desktop', suggestedName: filename });
        const readSignal = AbortSignal.any([signal, operation.signal]);
        const image = fetch(url, { signal: readSignal, credentials: 'omit' }).then(response => {
          if (!response.ok) throw new Error('Image unavailable');
          return response.blob();
        }).catch(() => null);
        let handle;
        try {
          handle = await pick;
        } catch (error) {
          if (error?.name === 'AbortError') return false; // The user dismissed the picker.
          throw error;
        }
        signal.throwIfAborted();
        const blob = await image;
        signal.throwIfAborted();
        if (!blob?.size || (blob.type && blob.type !== mediaType)) throw new Error('Image unavailable or changed');
        const writable = await handle.createWritable();
        try {
          signal.throwIfAborted();
          await writable.write(blob);
          signal.throwIfAborted();
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => {});
          throw error;
        }
        return !signal.aborted;
      } finally {
        operation.abort();
      }
    }

    return {
      inject: ['contextMenus', 'locale', 'slots'],
      apply(ctx) {
        if (!window.isSecureContext || typeof window.showSaveFilePicker !== 'function') return;
        const lifetime = new AbortController();
        ctx.effect(() => () => lifetime.abort());
        ctx.effect(() => ctx.locale.register(ns, dictionary));
        const t = ctx.locale.bind(ns);
        ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: iconKey }, DesktopIcon));
        ctx.effect(() => ctx.contextMenus.register({
          id: `${ns}.image`, target: 'image', order: 110,
          resolve(target) {
            const { mediaType, path } = target;
            const suffixes = extensions.get(mediaType);
            const url = localImageUrl(target.url);
            if (path !== undefined || !suffixes || !url) return [];
            const name = suggestedName(target.name, suffixes);
            return [{
              id: 'save-to-desktop', label: t('save'), icon: { key: iconKey }, failureLabel: t('failed'),
              async run() {
                try {
                  if (await saveImage(url, mediaType, name, lifetime.signal)) ctx.contextMenus.notify(t('saved'), true);
                } catch (error) {
                  if (!lifetime.signal.aborted) throw error;
                }
              },
            }];
          },
        }));
      },
    };
  },
});
