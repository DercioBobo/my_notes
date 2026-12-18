export interface ParsedCapture {
  title: string
  /** The #tag that chooses the list (without "#"), or null. */
  listTag: string | null
  pinned: boolean
  /** Text after " // ", or null. */
  bodyText: string | null
}

const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]+)/u

/**
 * Parses the quick capture syntax:
 *   "Dune 3 #movies"            -> title "Dune 3", list "movies"
 *   "Call bank !"               -> pinned
 *   "Trip ideas // beach, hike" -> body "beach, hike"
 * Only the first #tag chooses the list; later tags stay in the text.
 */
export function parseCapture(input: string): ParsedCapture {
  let head = input
  let bodyText: string | null = null
  const sep = input.indexOf(' // ')
  if (sep >= 0) {
    head = input.slice(0, sep)
    bodyText = input.slice(sep + 4).trim() || null
  }

  let listTag: string | null = null
  const match = TAG_RE.exec(head)
  if (match) {
    listTag = match[2] ?? null
    head = head.slice(0, match.index) + (match[1] ?? '') + head.slice(match.index + match[0].length)
  }

  let pinned = false
  head = head.trim()
  if (head.endsWith('!')) {
    pinned = true
    head = head.slice(0, -1)
  }

  const title = head.replace(/\s+/g, ' ').trim()
  return { title, listTag, pinned, bodyText }
}

/** Returns the "#partial" tag being typed at the caret, for suggestions. */
export function tagAtCaret(
  value: string,
  caret: number,
): { query: string; start: number; end: number } | null {
  const before = value.slice(0, caret)
  const m = /(^|\s)#([\p{L}\p{N}_-]*)$/u.exec(before)
  if (!m) return null
  const start = caret - (m[2]?.length ?? 0) - 1
  // Extend over the rest of the word after the caret.
  const after = /^[\p{L}\p{N}_-]*/u.exec(value.slice(caret))
  return { query: m[2] ?? '', start, end: caret + (after?.[0].length ?? 0) }
}
