import type { ItemRecord } from '@/db/types'

/** Lower-case and strip accents so "cafe" finds "Café". */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
}

interface Haystack {
  title: string
  body: string
}
const cache = new WeakMap<ItemRecord, Haystack>()

function haystack(item: ItemRecord): Haystack {
  let h = cache.get(item)
  if (!h) {
    h = { title: fold(item.title), body: fold(item.bodyText) }
    cache.set(item, h)
  }
  return h
}

export interface SearchHit {
  item: ItemRecord
  score: number
}

/**
 * Searches titles, note bodies and list names. Every word of the query must match somewhere.
 * Items in the Trash are not searched.
 */
export function searchItems(
  items: readonly ItemRecord[],
  query: string,
  listNameOf: (item: ItemRecord) => string,
  limit = 50,
): SearchHit[] {
  const q = fold(query.trim())
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)
  const hits: SearchHit[] = []

  for (const item of items) {
    if (item.deletedAt || item.purged) continue
    const h = haystack(item)
    const list = fold(listNameOf(item))
    let score = 0
    let ok = true
    for (const t of tokens) {
      const inTitle = h.title.indexOf(t)
      if (inTitle >= 0) score += inTitle === 0 || h.title[inTitle - 1] === ' ' ? 12 : 8
      else if (h.body.includes(t)) score += 3
      else if (list.includes(t)) score += 2
      else {
        ok = false
        break
      }
    }
    if (!ok) continue
    if (h.title.startsWith(q)) score += 20
    if (!item.completed) score += 1
    hits.push({ item, score })
  }

  hits.sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
  return hits.slice(0, limit)
}

/** Splits text into parts for highlighting matched words. */
export function highlight(text: string, query: string): { text: string; match: boolean }[] {
  const tokens = fold(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return [{ text, match: false }]
  const folded = fold(text)
  // fold() keeps string length for nearly all Latin text; fall back to no highlight otherwise.
  if (folded.length !== text.length) return [{ text, match: false }]
  const marks: boolean[] = Array.from({ length: text.length }, () => false)
  for (const t of tokens) {
    let i = folded.indexOf(t)
    while (i >= 0) {
      marks.fill(true, i, i + t.length)
      i = folded.indexOf(t, i + t.length)
    }
  }
  const parts: { text: string; match: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1]
    if (last && last.match === marks[i]) last.text += text[i]
    else parts.push({ text: text[i] as string, match: !!marks[i] })
  }
  return parts
}
