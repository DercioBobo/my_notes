/**
 * Reads the reminder time typed after "@" in the capture bar, and formats reminder times.
 *
 *   @tomorrow 9am   @fri   @fri 14:00   @20/12 9:00   @9am   @in 2h   @in 30 min   @tonight
 *
 * Rules (all in local time):
 *  - A time alone means today, or tomorrow if that time has already passed.
 *  - A day without a time means 9:00 (tonight: 20:00). "@today" after 9:00 means the next full hour.
 *  - A weekday means the next one (today only if the time given is still ahead).
 *  - A date without a year means the next time that date comes round.
 *  - Repeats: "every day 9am", "daily", "every weekday 8:30", "every sunday", "weekly", "monthly",
 *    "every year". The first date is the next one to come round (9:00 when no time is given).
 */
import { localTimeZone, nextOccurrence, ruleFor, type Repeat, type RepeatEvery } from './repeat'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const DEFAULT_HOUR = 9

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
}

const UNITS: Record<string, number> = {
  m: MIN,
  min: MIN,
  mins: MIN,
  minute: MIN,
  minutes: MIN,
  h: HOUR,
  hr: HOUR,
  hrs: HOUR,
  hour: HOUR,
  hours: HOUR,
  d: DAY,
  day: DAY,
  days: DAY,
  w: 7 * DAY,
  wk: 7 * DAY,
  week: 7 * DAY,
  weeks: 7 * DAY,
}

type DayPart =
  | { kind: 'offset'; days: number; tonight?: boolean }
  | { kind: 'weekday'; day: number }
  | { kind: 'date'; day: number; month: number; year: number | null }

interface TimePart {
  hour: number
  minute: number
}

function parseDay(token: string): DayPart | null {
  const t = token.toLowerCase()
  if (t === 'today') return { kind: 'offset', days: 0 }
  if (t === 'tonight') return { kind: 'offset', days: 0, tonight: true }
  if (t === 'tomorrow' || t === 'tmr' || t === 'tmrw' || t === 'tom') return { kind: 'offset', days: 1 }
  if (t in WEEKDAYS) return { kind: 'weekday', day: WEEKDAYS[t]! }
  const m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(t)
  if (m) {
    const day = Number(m[1])
    const month = Number(m[2])
    let year = m[3] ? Number(m[3]) : null
    if (year !== null && year < 100) year += 2000
    if (day < 1 || day > 31 || month < 1 || month > 12) return null
    return { kind: 'date', day, month, year }
  }
  return null
}

function parseTime(token: string): TimePart | null {
  const t = token.toLowerCase()
  if (t === 'noon') return { hour: 12, minute: 0 }
  if (t === 'midnight') return { hour: 0, minute: 0 }
  // 9am, 9:30pm, 9.30am
  let m = /^(\d{1,2})(?:[:.](\d{2}))?(am|pm)$/.exec(t)
  if (m) {
    let hour = Number(m[1])
    const minute = Number(m[2] ?? 0)
    if (hour < 1 || hour > 12 || minute > 59) return null
    if (hour === 12) hour = 0
    if (m[3] === 'pm') hour += 12
    return { hour, minute }
  }
  // 18:00, 9:30, 18h, 18h30
  m = /^(\d{1,2})(?::(\d{2})|h(\d{2})?)$/.exec(t)
  if (m) {
    const hour = Number(m[1])
    const minute = Number(m[2] ?? m[3] ?? 0)
    if (hour > 23 || minute > 59) return null
    return { hour, minute }
  }
  return null
}

/** "in 2h", "in 2 h", "in 30min", "in 3 days" (tokens after "in"). Returns [ms, tokensUsed]. */
function parseOffset(tokens: string[]): [number, number] | null {
  const joined = /^(\d+)([a-z]+)$/.exec(tokens[0]?.toLowerCase() ?? '')
  if (joined && UNITS[joined[2]!]) return [Number(joined[1]) * UNITS[joined[2]!]!, 1]
  const n = /^\d+$/.test(tokens[0] ?? '') ? Number(tokens[0]) : NaN
  const unit = UNITS[tokens[1]?.toLowerCase() ?? '']
  if (!Number.isNaN(n) && unit) return [n * unit, 2]
  return null
}

function at(base: Date, hour: number, minute: number): Date {
  const d = new Date(base)
  d.setHours(hour, minute, 0, 0)
  return d
}

function resolve(day: DayPart | null, time: TimePart | null, now: Date): number {
  if (!day) {
    // Time only: today, or tomorrow if it has passed.
    const d = at(now, time!.hour, time!.minute)
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
    return d.getTime()
  }
  const hour = time?.hour ?? (day.kind === 'offset' && day.tonight ? 20 : DEFAULT_HOUR)
  const minute = time?.minute ?? 0

  if (day.kind === 'offset') {
    const d = at(now, hour, minute)
    d.setDate(d.getDate() + day.days)
    if (day.days === 0 && !time && d.getTime() <= now.getTime()) {
      // "@today" late in the day: the next full hour.
      const next = new Date(now)
      next.setMinutes(0, 0, 0)
      next.setHours(next.getHours() + 1)
      return next.getTime()
    }
    return d.getTime()
  }

  if (day.kind === 'weekday') {
    const d = at(now, hour, minute)
    let add = (day.day - now.getDay() + 7) % 7
    if (add === 0 && d.getTime() <= now.getTime()) add = 7
    d.setDate(d.getDate() + add)
    return d.getTime()
  }

  const year = day.year ?? now.getFullYear()
  let d = new Date(year, day.month - 1, day.day, hour, minute)
  if (day.year === null && d.getTime() <= now.getTime()) {
    d = new Date(year + 1, day.month - 1, day.day, hour, minute)
  }
  return d.getTime()
}

export interface WhenMatch {
  /** The reminder time (ms). */
  at: number
  /** "every …": the reminder repeats. */
  repeat?: Repeat
  /** Position of the "@…" text in the input, so it can be removed from the title. */
  start: number
  end: number
  /** Found without "@" ("call mom tomorrow 9am"). */
  plain?: boolean
}

const AT_RE = /(^|\s)@(?=\S)/g

/**
 * Finds the first "@…" that reads as a date or time. Text like "email me @john" is left alone.
 */
export function findWhen(input: string, now: Date = new Date()): WhenMatch | null {
  for (const m of input.matchAll(AT_RE)) {
    const start = (m.index ?? 0) + (m[1]?.length ?? 0)
    const rest = input.slice(start + 1)
    // Tokens with their end offsets (relative to `rest`).
    const tokens: { text: string; end: number }[] = []
    for (const t of rest.matchAll(/\S+/g)) {
      tokens.push({ text: t[0], end: (t.index ?? 0) + t[0].length })
      if (tokens.length >= 5) break
    }
    // Stop at a token that touches the next part (a #tag or "!").
    const words = tokens.map((t) => t.text.replace(/!+$/, ''))
    const parsed = parseTokens(words, now)
    if (parsed?.used) {
      const last = tokens[parsed.used - 1]!
      // Keep a trailing "!" (pin) in the text.
      const bang = /!+$/.exec(last.text)?.[0].length ?? 0
      return { at: parsed.at, start, end: start + 1 + last.end - bang, repeat: parsed.repeat }
    }
  }
  return null
}

interface Parsed {
  at: number
  used: number
  day: DayPart | null
  time: TimePart | null
  offset: boolean
  repeat?: Repeat
  /** The repeat was a bare word ("daily"), not "every …". */
  bareRepeat?: boolean
}

const REPEAT_WORDS: Record<string, RepeatEvery> = {
  daily: 'day',
  everyday: 'day',
  weekdays: 'weekday',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
  annually: 'year',
}
const EVERY_UNITS: Record<string, RepeatEvery> = {
  day: 'day',
  weekday: 'weekday',
  week: 'week',
  month: 'month',
  year: 'year',
}

/** "every sunday", "every day", "daily"… at the start of the words. */
function parseRepeatStart(
  words: string[],
): { every: RepeatEvery; weekday?: number; used: number; bare: boolean } | null {
  const w0 = words[0]?.toLowerCase() ?? ''
  if (REPEAT_WORDS[w0]) return { every: REPEAT_WORDS[w0], used: 1, bare: true }
  if (w0 !== 'every') return null
  const w1 = words[1]?.toLowerCase() ?? ''
  if (EVERY_UNITS[w1]) return { every: EVERY_UNITS[w1], used: 2, bare: false }
  if (w1 in WEEKDAYS) return { every: 'week', weekday: WEEKDAYS[w1], used: 2, bare: false }
  return null
}

function parseTokens(words: string[], now: Date): Parsed | null {
  if (!words.length) return null
  // in 2h / in 2 hours
  if (words[0]!.toLowerCase() === 'in') {
    const off = parseOffset(words.slice(1))
    return off
      ? { at: now.getTime() + off[0], used: 1 + off[1], day: null, time: null, offset: true }
      : null
  }

  let i = 0
  let day: DayPart | null = null
  let time: TimePart | null = null

  const readTime = (): boolean => {
    let j = i
    if (words[j]?.toLowerCase() === 'at') j++
    // "9 am" as two words
    const w = words[j]
    const next = words[j + 1]?.toLowerCase()
    let t: TimePart | null = null
    let used = 0
    if (w && (next === 'am' || next === 'pm')) {
      t = parseTime(w + next)
      used = 2
    }
    if (!t && w) {
      t = parseTime(w)
      used = 1
    }
    if (!t) return false
    time = t
    i = j + used
    return true
  }

  const rep = parseRepeatStart(words)
  if (rep) {
    i = rep.used
    readTime()
    const t = time as TimePart | null
    const anchor = at(now, t?.hour ?? DEFAULT_HOUR, t?.minute ?? 0)
    const rule = ruleFor(rep.every, anchor.getTime(), localTimeZone())
    if (rep.weekday !== undefined) rule.days = [rep.weekday]
    return {
      at: nextOccurrence(rule, now.getTime()),
      used: i,
      day: null,
      time,
      offset: false,
      repeat: rule,
      bareRepeat: rep.bare,
    }
  }

  const first = parseDay(words[0]!)
  if (first) {
    day = first
    i = 1
    readTime()
  } else if (readTime()) {
    const d = words[i] ? parseDay(words[i]!) : null
    if (d) {
      day = d
      i++
    }
  } else {
    return null
  }
  return { at: resolve(day, time, now), used: i, day, time, offset: false }
}

// ------------------------------------------------------------ plain text (no "@")

/** Words that may come just before the time and go with it: "on Friday", "next Monday". */
const LEAD_WORDS = new Set(['on', 'by', 'next', 'this', 'until'])
/** Weekdays written out in full; short forms ("sun", "sat", "wed") are also ordinary words. */
const FULL_WEEKDAYS = new Set([
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
])

interface Token {
  word: string
  start: number
  end: number
}

/**
 * Is this reading of ordinary words safe enough to turn into a reminder?
 * "Call Tom" is not tomorrow, "Release 1.2" is not the 1st of February, "Enjoy the sun"
 * is not Sunday, and "Friday Night Lights" (a weekday at the start) is just a title.
 */
function plainOk(words: string[], p: Parsed, led: boolean, atStart: boolean): boolean {
  const lower = words.map((w) => w.toLowerCase())
  if (lower.includes('tom')) return false
  if (lower.some((w) => /^\d{1,2}\.\d{1,2}/.test(w))) return false
  // A repeat only at the end ("Water plants every sunday"); "Monthly report" is a title.
  if (p.repeat) return !atStart
  if (p.offset || p.time) return true
  const day = p.day
  if (!day) return false
  if (day.kind === 'offset') return true
  if (day.kind === 'date') return true
  // A weekday alone: only written in full (or after "on" / "next"), and only at the end.
  if (atStart) return false
  return led || lower.some((w) => FULL_WEEKDAYS.has(w))
}

/**
 * Finds a date or time written in ordinary words, at the end or the start of the text:
 *   "Call mom tomorrow 9am", "Pay rent on Friday", "Dentist 20/12 at 15:00",
 *   "tomorrow call the bank", "Check the oven in 20 min".
 * Text after a #tag or "!" at the end is fine ("Call mom tomorrow #family").
 */
export function findPlainWhen(input: string, now: Date = new Date()): WhenMatch | null {
  const all: Token[] = []
  for (const m of input.matchAll(/\S+/g)) {
    const raw = m[0]
    const word = raw.replace(/[,;!?]+$|(?<=[a-z])\.$/i, '')
    // Punctuation after the time goes with it ("tomorrow."), except "!", which pins.
    const tail = raw.slice(word.length)
    const end = (m.index ?? 0) + word.length + (tail.includes('!') ? 0 : tail.length)
    all.push({ word, start: m.index ?? 0, end })
  }
  // A #tag or "!" at the end doesn't count: the time can be just before it.
  let n = all.length
  while (n > 0 && (all[n - 1]!.word.startsWith('#') || all[n - 1]!.word === '')) n--
  const tokens = all.slice(0, n)
  if (tokens.some((t) => t.word.startsWith('@'))) return null
  const words = tokens.map((t) => t.word)
  if (words.length < 2) return null

  // At the end: the longest phrase that reads entirely as a time, with something before it.
  for (let s = 1; s < words.length; s++) {
    if (words.length - s > 6) continue
    const led = LEAD_WORDS.has(words[s]!.toLowerCase())
    const phrase = words.slice(led ? s + 1 : s)
    const p = parseTokens(phrase, now)
    if (!p || p.used !== phrase.length) continue
    if (!plainOk(phrase, p, led, false)) continue
    return {
      at: p.at,
      start: tokens[s]!.start,
      end: tokens[words.length - 1]!.end,
      plain: true,
      repeat: p.repeat,
    }
  }

  // At the start: "tomorrow call the bank", "9am standup".
  for (let e = Math.min(words.length - 1, 5); e >= 1; e--) {
    const phrase = words.slice(0, e)
    const p = parseTokens(phrase, now)
    if (!p || p.used !== phrase.length) continue
    if (!plainOk(phrase, p, false, true)) continue
    return { at: p.at, start: tokens[0]!.start, end: tokens[e - 1]!.end, plain: true }
  }
  return null
}

// ------------------------------------------------------------ display

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** "Today 09:00", "Tomorrow 18:30", "Fri 09:00", "20 Dec 09:00", "20 Dec 2027 09:00". */
export function formatWhen(ms: number, now = Date.now(), locale?: string): string {
  const d = new Date(ms)
  const n = new Date(now)
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const tomorrow = new Date(n)
  tomorrow.setDate(n.getDate() + 1)
  const yesterday = new Date(n)
  yesterday.setDate(n.getDate() - 1)
  if (sameDay(d, n)) return `Today ${time}`
  if (sameDay(d, tomorrow)) return `Tomorrow ${time}`
  if (sameDay(d, yesterday)) return `Yesterday ${time}`
  if (ms > now && ms - now < 6 * DAY) {
    return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${time}`
  }
  const date = d.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric',
  })
  return `${date} ${time}`
}

/** Quick choices for the reminder menu and picker. */
export function reminderPresets(now = new Date()): { label: string; at: number }[] {
  const presets: { label: string; at: number }[] = []
  const later = new Date(now)
  later.setMinutes(0, 0, 0)
  later.setHours(later.getHours() + 3)
  if (sameDay(later, now)) presets.push({ label: 'Later today', at: later.getTime() })
  const evening = at(now, 18, 0)
  if (evening.getTime() - now.getTime() > HOUR) presets.push({ label: 'This evening', at: evening.getTime() })
  const tomorrow = at(now, DEFAULT_HOUR, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)
  presets.push({ label: 'Tomorrow', at: tomorrow.getTime() })
  const monday = at(now, DEFAULT_HOUR, 0)
  monday.setDate(monday.getDate() + (((8 - now.getDay()) % 7) || 7))
  presets.push({ label: 'Next week', at: monday.getTime() })
  return presets
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms)
  const p = (v: number) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fromLocalInput(value: string): number | null {
  if (!value) return null
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}
