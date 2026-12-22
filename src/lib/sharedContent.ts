import type { JSONContent } from '@tiptap/vue-3'

/**
 * What another app shared with My Notes ("Share → My Notes" on Android), turned into a note.
 * Apps fill the fields differently: a browser sends the page title and the link (sometimes the
 * link only in `text`), a notes app sends `text`, a gallery sends only pictures.
 */
export interface SharedContent {
  title: string
  text: string
  url: string
}

const URL_RE = /https?:\/\/[^\s<>"]+/i

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function paragraph(line: string): JSONContent {
  if (!line) return { type: 'paragraph' }
  // A line that is a link stays clickable.
  if (URL_RE.test(line) && URL_RE.exec(line)![0] === line) {
    return {
      type: 'paragraph',
      content: [{ type: 'text', text: line, marks: [{ type: 'link', attrs: { href: line } }] }],
    }
  }
  return { type: 'paragraph', content: [{ type: 'text', text: line }] }
}

export function noteFromShared(
  shared: SharedContent,
  images: string[] = [],
): { title: string; body: JSONContent | null; bodyText: string } {
  let text = shared.text.trim()
  let url = shared.url.trim()
  // The link inside the text ("Look at this https://…"): keep it once, on its own line.
  if (!url) {
    const m = URL_RE.exec(text)
    if (m) {
      url = m[0]
      text = text.replace(m[0], '').trim()
    }
  } else if (text.includes(url)) {
    text = text.replace(url, '').trim()
  }

  let title = shared.title.trim()
  const lines = text ? text.split(/\r?\n/) : []
  if (!title && lines.length) {
    title = lines.shift()!.trim()
    while (lines.length && !lines[0]!.trim()) lines.shift()
  }
  if (!title) title = hostOf(url) || (images.length ? 'Picture' : 'Shared')
  if (title.length > 200) {
    lines.unshift(title)
    title = title.slice(0, 120).trimEnd() + '…'
  }

  const bodyLines = [...lines]
  if (url) bodyLines.push(url)
  const content: JSONContent[] = bodyLines.map((l) => paragraph(l.trimEnd()))
  for (const src of images) content.push({ type: 'image', attrs: { src } })
  if (!content.length) return { title, body: null, bodyText: '' }
  return {
    title,
    body: { type: 'doc', content },
    bodyText: bodyLines.join('\n'),
  }
}
