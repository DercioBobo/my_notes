import type { JSONContent } from '@tiptap/vue-3'

/** Normalises a list name or #tag for matching: "Work Stuff" and "#work-stuff" both become "workstuff". */
export function normalizeName(name: string): string {
  return name
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** Turns a #tag into a nice list name: "movies" -> "Movies", "to_watch" -> "To watch". */
export function tagToListName(tag: string): string {
  const spaced = tag.replace(/[_-]+/g, ' ').trim()
  return spaced.charAt(0).toLocaleUpperCase() + spaced.slice(1)
}

/** Builds a TipTap document from plain text (one paragraph per line). */
export function docFromText(text: string): JSONContent {
  const lines = text.split(/\r?\n/)
  return {
    type: 'doc',
    content: lines.map((line) =>
      line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' },
    ),
  }
}

/** Extracts plain text from a TipTap document, one block per line. */
export function textFromDoc(doc: JSONContent | null | undefined): string {
  if (!doc) return ''
  const blocks: string[] = []
  const walk = (node: JSONContent): string => {
    if (node.type === 'text') return node.text ?? ''
    if (node.type === 'hardBreak') return '\n'
    return (node.content ?? []).map(walk).join('')
  }
  const visit = (node: JSONContent) => {
    const isContainer = (node.content ?? []).some((c) => c.type !== 'text' && c.type !== 'hardBreak')
    if (isContainer) node.content?.forEach(visit)
    else blocks.push(walk(node))
  }
  visit(doc)
  return blocks.join('\n').trim()
}

/** One line of preview text. */
export function snippet(text: string, max = 120): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? line.slice(0, max - 1) + '…' : line
}
