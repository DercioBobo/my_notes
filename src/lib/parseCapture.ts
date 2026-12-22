import type { ItemKind } from '@/db/types'
import { findPlainWhen, findWhen } from './when'
import type { Repeat } from './repeat'

export interface ParsedCapture {
  title: string
  /** The #tag that chooses the list (without "#"), or null. */
  listTag: string | null
  pinned: boolean
  /** Text after " // ", or null. */
  bodyText: string | null
  /**
   * Chosen by the text itself: "- " at the start = task; a " // " body = note.
   * null = use the Task / Note switch.
   */
  kind: ItemKind | null
  /** Reminder time from "@…" or from plain words (ms), or null. */
  remindAt: number | null
  /** The words read as the reminder when they had no "@" ("tomorrow 9am"), to offer undo. */
  plainWhen: string | null
  /** "every …": the reminder repeats. */
  repeat: Repeat | null
}

export interface CaptureOptions {
  /** Also read times without "@" ("call mom tomorrow 9am"). */
  plainTimes?: boolean
  /** Words the user said are not a time (the chip's ×): leave them in the title. */
  ignorePlain?: string | null
}

/** "remind me to call mom" -> "call mom" (only when a reminder was found). */
const REMIND_ME_RE = /^\s*remind me(?:\s+to)?\s+/i

const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]+)/u

/**
 * Parses the quick capture syntax:
 *   "Dune 3 #movies"            -> title "Dune 3", list "movies"
 *   "Call bank !"               -> pinned
 *   "Trip ideas // beach, hike" -> body "beach, hike" (a note)
 *   "- Pay rent @fri 9am"       -> a task with a reminder
 * Only the first #tag chooses the list; later tags stay in the text.
 */
export function parseCapture(
  input: string,
  now: Date = new Date(),
  { plainTimes = false, ignorePlain = null }: CaptureOptions = {},
): ParsedCapture {
  let head = input
  let bodyText: string | null = null
  let kind: ItemKind | null = null

  const dash = /^\s*-\s+/.exec(head)
  if (dash) {
    kind = 'task'
    head = head.slice(dash[0].length)
  }

  const sep = head.indexOf(' // ')
  if (sep >= 0) {
    bodyText = head.slice(sep + 4).trim() || null
    head = head.slice(0, sep)
    if (bodyText && !kind) kind = 'note'
  }

  let remindAt: number | null = null
  let plainWhen: string | null = null
  let repeat: Repeat | null = null
  let when = findWhen(head, now)
  if (!when && plainTimes) {
    when = findPlainWhen(head, now)
    const words = when ? head.slice(when.start, when.end) : null
    if (words && ignorePlain && words.toLowerCase() === ignorePlain.toLowerCase()) when = null
    else plainWhen = words
  }
  if (when) {
    remindAt = when.at
    repeat = when.repeat ?? null
    head = head.slice(0, when.start) + ' ' + head.slice(when.end)
    const remindMe = REMIND_ME_RE.exec(head)
    if (remindMe && head.slice(remindMe[0].length).trim()) head = head.slice(remindMe[0].length)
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
  return { title, listTag, pinned, bodyText, kind, remindAt, plainWhen, repeat }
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
