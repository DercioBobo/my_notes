/**
 * Repeating reminders. Used by the app and by the server (supabase/functions/send-reminders,
 * which gets a copy of this file when deployed), so it has no imports and no path aliases.
 *
 * A rule keeps its own time of day and time zone ("every Sunday 09:00, Europe/Lisbon"), so:
 *  - every device and the server work out the same next date;
 *  - a snoozed reminder goes back to the usual time next time (no drift);
 *  - the time stays 09:00 across daylight saving changes.
 */

export type RepeatEvery = 'day' | 'weekday' | 'week' | 'month' | 'year'

export interface Repeat {
  every: RepeatEvery
  /** 'HH:MM', 24 hours, in `tz`. */
  time: string
  /** IANA time zone, e.g. 'Europe/Lisbon'. */
  tz: string
  /** week: days of the week (0 = Sunday). */
  days?: number[]
  /** month and year: day of the month (31 = the last day in shorter months). */
  date?: number
  /** year: month, 1–12. */
  month?: number
}

export const REPEAT_CHOICES: { every: RepeatEvery; label: string }[] = [
  { every: 'day', label: 'Every day' },
  { every: 'weekday', label: 'Every weekday' },
  { every: 'week', label: 'Every week' },
  { every: 'month', label: 'Every month' },
  { every: 'year', label: 'Every year' },
]

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

interface Parts {
  y: number
  m: number
  d: number
  h: number
  mi: number
  wd: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        weekday: 'short',
      })
    } catch {
      f = formatter('UTC')
    }
    formatters.set(tz, f)
  }
  return f
}

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** Wall-clock date and time of an instant in a time zone. */
function partsIn(ms: number, tz: string): Parts {
  const p: Record<string, string> = {}
  for (const x of formatter(tz).formatToParts(new Date(ms))) p[x.type] = x.value
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour) % 24,
    mi: Number(p.minute),
    wd: WD[p.weekday ?? 'Sun'] ?? 0,
  }
}

/** The instant when the wall clock in `tz` shows this date and time. */
function instantFor(y: number, m: number, d: number, h: number, mi: number, tz: string): number {
  const want = Date.UTC(y, m - 1, d, h, mi)
  let guess = want
  for (let i = 0; i < 3; i++) {
    const p = partsIn(guess, tz)
    const diff = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - want
    if (diff === 0) break
    guess -= diff
  }
  return guess
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

function parseTime(time: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time)
  const h = m ? Math.min(23, Number(m[1])) : 9
  const mi = m ? Math.min(59, Number(m[2])) : 0
  return [h, mi]
}

function matches(rule: Repeat, y: number, m: number, d: number, wd: number): boolean {
  switch (rule.every) {
    case 'day':
      return true
    case 'weekday':
      return wd >= 1 && wd <= 5
    case 'week':
      return (rule.days?.length ? rule.days : [0]).includes(wd)
    case 'month':
      return d === Math.min(rule.date ?? 1, daysInMonth(y, m))
    case 'year':
      return m === (rule.month ?? 1) && d === Math.min(rule.date ?? 1, daysInMonth(y, m))
  }
}

/** The first time the rule comes round after `after` (ms). */
export function nextOccurrence(rule: Repeat, after: number): number {
  const [h, mi] = parseTime(rule.time)
  const start = partsIn(after, rule.tz)
  for (let i = 0; i < 800; i++) {
    const day = new Date(Date.UTC(start.y, start.m - 1, start.d + i))
    const y = day.getUTCFullYear()
    const m = day.getUTCMonth() + 1
    const d = day.getUTCDate()
    if (!matches(rule, y, m, d, day.getUTCDay())) continue
    const at = instantFor(y, m, d, h, mi, rule.tz)
    if (at > after) return at
  }
  return after + 24 * 60 * 60 * 1000
}

/** The next date for an item that was due at `remindAt`: never in the past. */
export function nextAfterDue(rule: Repeat, remindAt: number | null, now: number): number {
  return nextOccurrence(rule, Math.max(now, remindAt ?? now))
}

/** A rule that repeats the way `at` falls: "every week" from a Sunday means every Sunday. */
export function ruleFor(every: RepeatEvery, at: number, tz: string = localTimeZone()): Repeat {
  const p = partsIn(at, tz)
  const time = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`
  const rule: Repeat = { every, time, tz }
  if (every === 'week') rule.days = [p.wd]
  if (every === 'month' || every === 'year') rule.date = p.d
  if (every === 'year') rule.month = p.m
  return rule
}

/** Accepts only well-formed rules (they arrive from the server and other devices). */
export function cleanRepeat(v: unknown): Repeat | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Partial<Repeat>
  if (!['day', 'weekday', 'week', 'month', 'year'].includes(r.every as string)) return null
  if (typeof r.time !== 'string' || !/^\d{1,2}:\d{2}$/.test(r.time)) return null
  const out: Repeat = {
    every: r.every as RepeatEvery,
    time: r.time,
    tz: typeof r.tz === 'string' && r.tz ? r.tz : 'UTC',
  }
  if (Array.isArray(r.days))
    out.days = r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  if (Number.isInteger(r.date)) out.date = Math.min(31, Math.max(1, r.date as number))
  if (Number.isInteger(r.month)) out.month = Math.min(12, Math.max(1, r.month as number))
  return out
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]
const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13
  const s = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10]
  return `${n}${s ?? 'th'}`
}

/** "Every day", "Every weekday", "Every Sun", "Every month on the 15th", "Every year on 25 Dec". */
export function formatRepeat(rule: Repeat): string {
  switch (rule.every) {
    case 'day':
      return 'Every day'
    case 'weekday':
      return 'Every weekday'
    case 'week':
      return `Every ${(rule.days?.length ? rule.days : [0]).map((d) => DAY_NAMES[d]).join(', ')}`
    case 'month':
      return `Every month on the ${ordinal(rule.date ?? 1)}`
    case 'year':
      return `Every year on ${rule.date ?? 1} ${MONTH_NAMES[(rule.month ?? 1) - 1]}`
  }
}
