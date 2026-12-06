/**
 * Markdown ⇄ Notion blocks for Article Studio.
 *
 * The editor, the Agent tools, and the article API all speak Markdown. Notion
 * stores rich pages, so this module is the single translation layer:
 *
 *   markdownToModels(text)        Markdown  -> canonical block models
 *   blocksToMarkdown(blocks)      Notion    -> canonical Markdown
 *   modelToNotionBlock(model)     model     -> Notion block payload
 *   notionBlockToModel(block)     Notion    -> canonical model
 *
 * A "model" is deliberately small and stable so two versions can be compared
 * cheaply: the store uses `modelKey` to diff a page and only writes the blocks
 * that actually changed.
 *
 * Images are represented by a stable reference, never by a signed Notion URL:
 *
 *   ![alt](notion-image:<block-id>)    an existing Notion image block
 *   ![alt](notion-pending:<upload-id>) an uploaded file not attached yet
 *   ![alt](https://…)                  an external image
 */

/** Notion caps one rich-text object; keep a little headroom. */
const MAX_TEXT = 1_800
/** Guards recursive inline parsing on pathological input. */
const MAX_INLINE_DEPTH = 6

/** Markdown fence aliases mapped to the language values Notion accepts. */
const LANGUAGE_TO_NOTION = Object.freeze({
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'shell',
  zsh: 'shell',
  bash: 'bash',
  console: 'shell',
  py: 'python',
  rb: 'ruby',
  yml: 'yaml',
  md: 'markdown',
  text: 'plain text',
  txt: 'plain text',
  plaintext: 'plain text',
  'plain text': 'plain text',
  c: 'c',
  'c++': 'cpp',
  cpp: 'cpp',
  cs: 'csharp',
  csharp: 'csharp',
  html: 'html',
  xml: 'xml',
  css: 'css',
  scss: 'scss',
  less: 'less',
  json: 'json',
  sql: 'sql',
  go: 'go',
  rust: 'rust',
  java: 'java',
  kotlin: 'kotlin',
  swift: 'swift',
  php: 'php',
  r: 'r',
  lua: 'lua',
  make: 'makefile',
  makefile: 'makefile',
  dockerfile: 'docker',
  diff: 'diff',
  ini: 'plain text',
  toml: 'plain text',
})

/** Languages rendered with a friendlier fence alias in Markdown. */
const NOTION_TO_LANGUAGE = Object.freeze({
  javascript: 'js',
  typescript: 'ts',
  shell: 'sh',
  'plain text': 'text',
  csharp: 'csharp',
})

const BLOCK_TYPES = Object.freeze({
  paragraph: 'paragraph',
  heading_1: 'heading_1',
  heading_2: 'heading_2',
  heading_3: 'heading_3',
  bulleted_list_item: 'bulleted_list_item',
  numbered_list_item: 'numbered_list_item',
  to_do: 'to_do',
  quote: 'quote',
  code: 'code',
  divider: 'divider',
  image: 'image',
})

/** Canonical annotation object. */
function annotations(patch = {}) {
  return {
    bold: patch.bold === true,
    italic: patch.italic === true,
    strike: patch.strike === true,
    code: patch.code === true,
    href: typeof patch.href === 'string' && patch.href !== '' ? patch.href : null,
  }
}

/** Append one inline segment, merging equal neighbours. */
function pushSegment(list, text, style) {
  if (text === '') return
  const next = { text, ...annotations(style) }
  const last = list[list.length - 1]
  if (last !== undefined
    && last.bold === next.bold && last.italic === next.italic && last.strike === next.strike
    && last.code === next.code && last.href === next.href) {
    last.text += next.text
    return
  }
  list.push(next)
}

/**
 * Parse inline Markdown into annotated segments.
 * @param text - one run of inline Markdown.
 * @param base - annotations inherited from an outer span.
 * @param depth - recursion guard.
 * @returns canonical segments.
 */
export function parseInline(text, base = {}, depth = 0) {
  const source = String(text ?? '')
  const segments = []
  if (depth > MAX_INLINE_DEPTH) {
    pushSegment(segments, source, base)
    return segments
  }
  const flush = (value, style = {}) => pushSegment(segments, value, { ...base, ...style })
  let literal = ''
  let index = 0
  const flushLiteral = () => {
    if (literal !== '') {
      flush(literal)
      literal = ''
    }
  }
  const matchAt = (pattern) => pattern.exec(source.slice(index))
  while (index < source.length) {
    const char = source[index]
    if (char === '\\' && index + 1 < source.length && '\\`*_{}[]()#+-.!~>|'.includes(source[index + 1])) {
      literal += source[index + 1]
      index += 2
      continue
    }
    if (char === '`') {
      const match = matchAt(/^`([^`\n]+)`/u)
      if (match !== null) {
        flushLiteral()
        flush(match[1], { code: true })
        index += match[0].length
        continue
      }
    }
    if (char === '!' && source[index + 1] === '[') {
      // An inline image cannot become a Notion inline node; keep its source.
      const match = matchAt(/^!\[((?:\\.|[^\]\\])*)\]\(([^)\n]+)\)/u)
      if (match !== null) {
        flushLiteral()
        flush(match[0])
        index += match[0].length
        continue
      }
    }
    if (char === '[') {
      const match = matchAt(/^\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)/u)
      if (match !== null) {
        flushLiteral()
        const inner = parseInline(match[1], { ...base, href: match[2] }, depth + 1)
        segments.push(...inner)
        index += match[0].length
        continue
      }
    }
    if (source.startsWith('**', index) || source.startsWith('__', index)) {
      const marker = source.slice(index, index + 2)
      const close = source.indexOf(marker, index + 2)
      if (close > index + 2 && source[close + 2] !== marker[0]) {
        flushLiteral()
        segments.push(...parseInline(source.slice(index + 2, close), { ...base, bold: true }, depth + 1))
        index = close + 2
        continue
      }
    }
    if (source.startsWith('~~', index)) {
      const close = source.indexOf('~~', index + 2)
      if (close > index + 2) {
        flushLiteral()
        segments.push(...parseInline(source.slice(index + 2, close), { ...base, strike: true }, depth + 1))
        index = close + 2
        continue
      }
    }
    if (char === '*' || char === '_') {
      const close = source.indexOf(char, index + 1)
      if (close > index + 1 && source[index + 1] !== char && source[close + 1] !== char && !/\s/u.test(source[index + 1])) {
        flushLiteral()
        segments.push(...parseInline(source.slice(index + 1, close), { ...base, italic: true }, depth + 1))
        index = close + 1
        continue
      }
    }
    literal += char
    index += 1
  }
  flushLiteral()
  if (segments.length === 0) pushSegment(segments, '', base)
  return segments
}

/** One test for whether a segment carries no formatting. */
function plainSegment(segment) {
  return !segment.bold && !segment.italic && !segment.strike && !segment.code && segment.href === null
}

/** Render one segment as Markdown, including link syntax. */
function segmentToMarkdown(segment) {
  const text = String(segment.text ?? '')
  if (segment.code) {
    const fence = '`'.repeat(Math.max(1, longestRun(text, '`') + 1))
    return `${fence}${text}${fence}`
  }
  if (plainSegment(segment)) return text
  let output = text
  if (segment.italic) output = `*${output}*`
  if (segment.bold) output = `**${output}**`
  if (segment.strike) output = `~~${output}~~`
  if (segment.href !== null) output = `[${output}](${segment.href})`
  return output
}

/** Length of the longest run of one character. */
function longestRun(text, char) {
  let longest = 0
  let current = 0
  for (const value of text) {
    if (value === char) {
      current += 1
      longest = Math.max(longest, current)
    } else current = 0
  }
  return longest
}

/** Render canonical segments as Markdown. */
export function segmentsToMarkdown(segments) {
  return (segments ?? []).map(segmentToMarkdown).join('')
}

/** Flatten canonical segments into Notion rich-text objects. */
export function segmentsToNotionRichText(segments) {
  const rich = []
  for (const segment of segments ?? []) {
    const text = String(segment.text ?? '')
    for (let offset = 0; offset < text.length; offset += MAX_TEXT) {
      const chunk = text.slice(offset, offset + MAX_TEXT)
      rich.push({
        type: 'text',
        text: {
          content: chunk,
          ...(segment.href === null || segment.href === undefined ? {} : { link: { url: segment.href } }),
        },
        annotations: {
          bold: segment.bold === true,
          italic: segment.italic === true,
          strikethrough: segment.strike === true,
          underline: false,
          code: segment.code === true,
          color: 'default',
        },
      })
    }
  }
  return rich
}

/** Plain rich text for code blocks: no inline Markdown interpretation. */
function plainRichText(text) {
  const value = String(text ?? '')
  const rich = []
  for (let offset = 0; offset < value.length; offset += MAX_TEXT) {
    rich.push({ type: 'text', text: { content: value.slice(offset, offset + MAX_TEXT) } })
  }
  return rich
}

/** Convert Notion rich-text objects back into canonical segments. */
export function notionRichTextToSegments(richText) {
  const segments = []
  for (const entry of richText ?? []) {
    const text = typeof entry?.plain_text === 'string'
      ? entry.plain_text
      : (typeof entry?.text?.content === 'string' ? entry.text.content : '')
    if (text === '') continue
    const marks = entry?.annotations ?? {}
    pushSegment(segments, text, {
      bold: marks.bold === true,
      italic: marks.italic === true,
      strike: marks.strikethrough === true,
      code: marks.code === true,
      href: entry?.text?.link?.url ?? entry?.href ?? undefined,
    })
  }
  return segments
}

/** Map a Markdown fence alias to a Notion language value. */
export function toNotionLanguage(language) {
  const value = String(language ?? '').trim().toLowerCase()
  if (value === '') return 'plain text'
  return LANGUAGE_TO_NOTION[value] ?? value
}

/** Map a Notion language value to a readable Markdown fence alias. */
export function fromNotionLanguage(language) {
  const value = String(language ?? '').trim()
  return NOTION_TO_LANGUAGE[value] ?? value
}

/** Unescape the characters the image parser preserves. */
function unescapeAlt(value) {
  return String(value ?? '').replace(/\\([\\[\]])/gu, '$1')
}

/** Escape `]` and line breaks inside an image alt. */
function escapeAlt(value) {
  return String(value ?? '').replace(/[\r\n]+/gu, ' ').replace(/([\\[\]])/gu, '\\$1')
}

/** Split a standalone image line into a model, or return undefined. */
function parseImageLine(line) {
  const match = /^ {0,3}!\[((?:\\.|[^\]\\])*)\]\(([^)\n]+)\)[ \t]*$/u.exec(line)
  if (match === null) return undefined
  const alt = unescapeAlt(match[1])
  const url = match[2].trim()
  if (url.startsWith('notion-image:')) {
    const blockId = url.slice('notion-image:'.length)
    return blockId === '' ? undefined : { type: 'image', kind: 'file', blockId, alt }
  }
  if (url.startsWith('notion-pending:')) {
    const uploadId = url.slice('notion-pending:'.length)
    return uploadId === '' ? undefined : { type: 'image', kind: 'upload', uploadId, alt }
  }
  const local = /^media\/([a-f0-9]{64}\.(?:png|jpg|gif|webp))$/u.exec(url)
  if (local !== null) return { type: 'image', kind: 'local', mediaKey: local[1], alt }
  if (/^https?:\/\//iu.test(url)) return { type: 'image', kind: 'external', url, alt }
  return undefined
}

/** Whether a line starts a block other than a paragraph. */
function startsBlock(line) {
  return /^ {0,3}(?:#{1,6}[ \t]+|[-*+][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+|>[ \t]?|`{3,}|~{3,}|(?:-{3,}|\*{3,}|_{3,})[ \t]*$)/u.test(line)
    || parseImageLine(line) !== undefined
}

/**
 * Parse a Markdown document into canonical block models.
 * @param markdown - article body.
 * @returns models in document order.
 */
export function markdownToModels(markdown) {
  const source = String(markdown ?? '').replace(/\r\n?/gu, '\n')
  const lines = source.split('\n')
  const models = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '') {
      index += 1
      continue
    }
    const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^\n]*$/u.exec(line)
    if (fence !== null) {
      const marker = fence[1]
      const language = toNotionLanguage(fence[2] ?? '')
      const body = []
      index += 1
      const close = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}[ \\t]*$`, 'u')
      while (index < lines.length && !close.test(lines[index])) {
        body.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      models.push({ type: 'code', text: body.join('\n'), language })
      continue
    }
    const image = parseImageLine(line)
    if (image !== undefined) {
      models.push(image)
      index += 1
      continue
    }
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/u.exec(line)
    if (heading !== null) {
      const level = Math.min(3, heading[1].length)
      models.push({ type: `heading_${level}`, rich: parseInline(heading[2]) })
      index += 1
      continue
    }
    if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/u.test(line)) {
      models.push({ type: 'divider' })
      index += 1
      continue
    }
    if (/^ {0,3}>/u.test(line)) {
      const body = []
      while (index < lines.length && /^ {0,3}>/u.test(lines[index])) {
        body.push(lines[index].replace(/^ {0,3}>[ \t]?/u, ''))
        index += 1
      }
      models.push({ type: 'quote', rich: parseInline(body.join('\n')) })
      continue
    }
    const todo = /^ {0,3}[-*+][ \t]+\[([ xX])\][ \t]+(.*)$/u.exec(line)
    if (todo !== null) {
      models.push({ type: 'to_do', rich: parseInline(todo[2]), checked: todo[1].toLowerCase() === 'x' })
      index += 1
      continue
    }
    const bullet = /^ {0,3}[-*+][ \t]+(.*)$/u.exec(line)
    if (bullet !== null) {
      models.push({ type: 'bulleted_list_item', rich: parseInline(bullet[1]) })
      index += 1
      continue
    }
    const numbered = /^ {0,3}\d+[.)][ \t]+(.*)$/u.exec(line)
    if (numbered !== null) {
      models.push({ type: 'numbered_list_item', rich: parseInline(numbered[1]) })
      index += 1
      continue
    }
    // Paragraph: collect until a blank line or the next block start.
    const paragraph = [line]
    index += 1
    while (index < lines.length && lines[index].trim() !== '' && !startsBlock(lines[index])) {
      paragraph.push(lines[index])
      index += 1
    }
    models.push({ type: 'paragraph', rich: parseInline(paragraph.join('\n')) })
  }
  return models
}

/** Convert one model to a full Notion block object. */
export function modelToNotionBlock(model) {
  const type = model?.type
  switch (type) {
    case 'paragraph':
    case 'heading_1':
    case 'heading_2':
    case 'heading_3':
    case 'bulleted_list_item':
    case 'numbered_list_item':
    case 'quote':
      return {
        object: 'block',
        type,
        [type]: { rich_text: segmentsToNotionRichText(model.rich), color: 'default' },
      }
    case 'to_do':
      return {
        object: 'block',
        type: 'to_do',
        to_do: { rich_text: segmentsToNotionRichText(model.rich), checked: model.checked === true, color: 'default' },
      }
    case 'code':
      return {
        object: 'block',
        type: 'code',
        code: { rich_text: plainRichText(model.text ?? ''), language: model.language || 'plain text', caption: [] },
      }
    case 'divider':
      return { object: 'block', type: 'divider', divider: {} }
    case 'image':
      return model.kind === 'upload'
        ? {
            object: 'block',
            type: 'image',
            image: {
              type: 'file_upload',
              file_upload: { id: model.uploadId },
              caption: model.alt === '' ? [] : [{ type: 'text', text: { content: model.alt } }],
            },
          }
        : model.kind === 'external'
          ? {
              object: 'block',
              type: 'image',
              image: {
                type: 'external',
                external: { url: model.url },
                caption: model.alt === '' ? [] : [{ type: 'text', text: { content: model.alt } }],
              },
            }
          : undefined
    default:
      return undefined
  }
}

/** Payload for PATCH /blocks/{id}; undefined means the block cannot be patched. */
export function modelToNotionPatch(model) {
  const type = model?.type
  switch (type) {
    case 'paragraph':
      return { paragraph: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'heading_1':
      return { heading_1: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'heading_2':
      return { heading_2: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'heading_3':
      return { heading_3: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'bulleted_list_item':
      return { bulleted_list_item: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'numbered_list_item':
      return { numbered_list_item: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'quote':
      return { quote: { rich_text: segmentsToNotionRichText(model.rich) } }
    case 'to_do':
      return { to_do: { rich_text: segmentsToNotionRichText(model.rich), checked: model.checked === true } }
    case 'code':
      return { code: { rich_text: plainRichText(model.text ?? ''), language: model.language || 'plain text' } }
    case 'divider':
      return {}
    case 'image':
      return model.kind === 'external'
        ? { image: { type: 'external', external: { url: model.url }, ...(model.alt === '' ? {} : { caption: [{ type: 'text', text: { content: model.alt } }] }) } }
        : undefined
    default:
      return undefined
  }
}

/** Image caption as alt text. */
function imageAlt(payload) {
  return notionRichTextToSegments(payload?.caption).map((segment) => segment.text).join('')
}

/** Convert one Notion block into a canonical model. */
export function notionBlockToModel(block) {
  const type = block?.type
  if (typeof type !== 'string') return undefined
  const payload = block[type]
  if (type === 'divider') return { type: 'divider' }
  if (type === 'image') {
    const alt = imageAlt(payload)
    if (payload?.type === 'external' && typeof payload.external?.url === 'string') {
      return { type: 'image', kind: 'external', url: payload.external.url, alt }
    }
    if (payload?.type === 'file') {
      return { type: 'image', kind: 'file', blockId: block.id, alt }
    }
    if (payload?.type === 'file_upload' && typeof payload.file_upload?.id === 'string') {
      return { type: 'image', kind: 'upload', uploadId: payload.file_upload.id, alt }
    }
    return undefined
  }
  if (type === 'code') {
    return {
      type: 'code',
      text: notionRichTextToSegments(payload?.rich_text).map((segment) => segment.text).join(''),
      language: typeof payload?.language === 'string' ? payload.language : 'plain text',
    }
  }
  if (type === 'to_do') {
    return { type: 'to_do', rich: notionRichTextToSegments(payload?.rich_text), checked: payload?.checked === true }
  }
  if (type === 'paragraph' || type === 'heading_1' || type === 'heading_2' || type === 'heading_3'
    || type === 'bulleted_list_item' || type === 'numbered_list_item' || type === 'quote') {
    return { type, rich: notionRichTextToSegments(payload?.rich_text) }
  }
  if (type === 'callout' || type === 'toggle' || type === 'template') {
    return { type: 'paragraph', rich: notionRichTextToSegments(payload?.rich_text) }
  }
  if (type === 'table_row') {
    // A table has no Markdown equivalent here; keep each row's text so saving
    // the article cannot silently lose it.
    const cells = Array.isArray(payload?.cells)
      ? payload.cells.map((cell) => notionRichTextToSegments(cell).map((segment) => segment.text).join(''))
      : []
    return { type: 'paragraph', rich: parseInline(cells.join(' | ')) }
  }
  if (type === 'child_page') {
    const title = typeof payload?.title === 'string' ? payload.title : ''
    return { type: 'paragraph', rich: parseInline(title) }
  }
  if (Array.isArray(payload?.rich_text)) return { type: 'paragraph', rich: notionRichTextToSegments(payload.rich_text) }
  return undefined
}

/** A stable signature of one model, used to diff a page. */
export function modelKey(model) {
  if (model === undefined) return ''
  if (model.type === 'image') {
    const reference = model.kind === 'file' ? model.blockId
      : model.kind === 'upload' ? model.uploadId
        : model.kind === 'local' ? model.mediaKey
          : model.url
    return `image|${model.kind}|${reference}|${model.alt ?? ''}`
  }
  if (model.type === 'code') return `code|${model.language}|${model.text}`
  if (model.type === 'divider') return 'divider'
  return `${model.type}|${JSON.stringify(model.rich ?? [])}|${model.checked === true ? '1' : '0'}`
}

/** Render one model (and nested children) as Markdown lines. */
function modelToMarkdownLines(model, children, indent) {
  if (model === undefined) return []
  const pad = '  '.repeat(Math.max(0, indent))
  const lines = []
  const richText = segmentsToMarkdown(model.rich)
  switch (model.type) {
    case 'paragraph':
      lines.push(`${pad}${richText}`)
      break
    case 'heading_1':
      lines.push(`${pad}# ${richText}`)
      break
    case 'heading_2':
      lines.push(`${pad}## ${richText}`)
      break
    case 'heading_3':
      lines.push(`${pad}### ${richText}`)
      break
    case 'bulleted_list_item':
      lines.push(`${pad}- ${richText}`)
      break
    case 'numbered_list_item':
      lines.push(`${pad}1. ${richText}`)
      break
    case 'to_do':
      lines.push(`${pad}- [${model.checked ? 'x' : ' '}] ${richText}`)
      break
    case 'quote':
      lines.push(`${pad}${richText.split('\n').map((line) => `> ${line}`).join('\n')}`)
      break
    case 'code': {
      const fence = '`'.repeat(Math.max(3, longestRun(model.text ?? '', '`') + 1))
      const alias = fromNotionLanguage(model.language)
      lines.push(`${pad}${fence}${alias}\n${model.text ?? ''}\n${pad}${fence}`)
      break
    }
    case 'divider':
      lines.push(`${pad}---`)
      break
    case 'image':
      lines.push(`${pad}![${escapeAlt(model.alt)}](${model.kind === 'file'
        ? `notion-image:${model.blockId}`
        : model.kind === 'upload'
          ? `notion-pending:${model.uploadId}`
          : model.kind === 'local'
            ? `media/${model.mediaKey}`
            : model.url})`)
      break
    default:
      if (richText !== '') lines.push(`${pad}${richText}`)
      break
  }
  for (const child of children ?? []) {
    lines.push(...modelToMarkdownLines(child.model, child.children, indent + 1))
  }
  return lines
}

/**
 * Render a Notion page as Markdown.
 * @param blocks - child blocks; each may carry a `children` array.
 * @returns Markdown body.
 */
export function blocksToMarkdown(blocks) {
  const entries = []
  const collect = (block) => {
    const model = block?.model ?? notionBlockToModel(block)
    if (model === undefined) {
      for (const child of block?.children ?? []) collect(child)
      return
    }
    entries.push({ model, children: block?.children ?? [] })
  }
  for (const block of blocks ?? []) collect(block)
  const parts = []
  for (const entry of entries) {
    const isList = entry.model.type === 'bulleted_list_item'
      || entry.model.type === 'numbered_list_item'
      || entry.model.type === 'to_do'
    const lines = modelToMarkdownLines(entry.model, entry.children, 0)
    if (lines.length === 0) continue
    parts.push({ text: lines.join('\n'), isList })
  }
  let output = ''
  for (let index = 0; index < parts.length; index += 1) {
    if (index > 0) {
      const linked = parts[index - 1].isList && parts[index].isList
      output += linked ? '\n' : '\n\n'
    }
    output += parts[index].text
  }
  return output
}