export function createImageComposer({ allowed, matchesImage, maxBytes, id = () => crypto.randomUUID() }) {
  const limit = 8;
  async function stage(current, files) {
    const added = [];
    let issue;
    for (const file of files) {
      if (current.length + added.length === limit) { issue ??= 'too-many'; break; }
      try {
        if (file.size <= 0 || file.size > maxBytes) { issue ??= 'image-size'; continue; }
        const header = new Uint8Array(await file.slice(0, 96).arrayBuffer());
        const mediaType = allowed.find(type => matchesImage(header, type));
        if (!mediaType) { issue ??= 'image-type'; continue; }
        const name = [...((file.name || '').split(/[\\/]/u).pop() || 'image')].slice(0, 100).join('');
        added.push({ id: id(), blob: file.slice(0, file.size, mediaType), name, mediaType });
      } catch { issue ??= 'image-type'; }
    }
    return { items: [...current, ...added], issue };
  }

  async function deliver(items, send) {
    const sent = new Set();
    let issue;
    for (const item of items) {
      try {
        await send(item);
        sent.add(item.id);
      } catch (error) { issue ??= error.message || 'network'; }
    }
    return { remaining: items.filter(item => !sent.has(item.id)), count: sent.size, issue };
  }

  function enterToSend(event) {
    return event.key === 'Enter' && !event.defaultPrevented && !event.repeat && !event.isComposing
      && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.keyCode !== 229;
  }

  const isNew = text => typeof text === 'string' && text.trim().toLowerCase() === '/new';
  const startsNew = text => typeof text === 'string' && /^\/new(?:\s|$)/iu.test(text.trimStart());
  return { stage, deliver, enterToSend, isNew, startsNew };
}
