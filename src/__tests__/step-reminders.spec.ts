import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { noteExtensions } from '@/lib/editor'
import { firstReminderAt, firstStep, stepReminders } from '@/lib/stepReminders'
import { allReminders, dueReminders, nextReminderAt, pruneFired } from '@/lib/reminders'
import { inToday } from '@/lib/today'
import { isScheduled } from '@/stores/data'
import type { ItemRecord } from '@/db/types'

let ed: Editor | null = null
let on = true
afterEach(() => {
  ed?.destroy()
  ed = null
  on = true
})

const checklist = (...lines: string[]) =>
  `<ul data-type="taskList">${lines.map((l) => `<li data-type="taskItem" data-checked="false"><p>${l}</p></li>`).join('')}</ul><p>After</p>`

function editor(html: string) {
  ed = new Editor({
    content: html,
    extensions: noteExtensions(undefined, { stepReminders: () => on }),
  })
  return ed
}
/** Puts the cursor at the end of the line holding `text`. */
function cursorAfter(e: Editor, text: string) {
  let at = -1
  e.state.doc.descendants((n, pos) => {
    if (n.isText && n.text?.includes(text)) at = pos + n.text.indexOf(text) + text.length
  })
  e.commands.setTextSelection(at)
}
const lines = (e: Editor) => {
  const out: { text: string; remindAt: number | null; rid: string | null }[] = []
  e.state.doc.descendants((n) => {
    if (n.type.name === 'taskItem')
      out.push({
        text: n.firstChild?.textContent ?? '',
        remindAt: n.attrs.remindAt,
        rid: n.attrs.rid,
      })
  })
  return out
}
const tomorrow9 = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(9, 0, 0, 0)
  return d.getTime()
}

describe('reminders on checklist lines (editor)', () => {
  it('Enter at the end of the line makes "@…" its reminder', () => {
    const e = editor(checklist('Book flights @tomorrow 9am'))
    cursorAfter(e, '9am')
    e.commands.enter()
    const [first, second] = lines(e)
    expect(first).toMatchObject({ text: 'Book flights', remindAt: tomorrow9() })
    expect(first!.rid).toBeTruthy()
    // The new line does not copy it.
    expect(second).toMatchObject({ text: '', remindAt: null, rid: null })
    expect(e.view.dom.querySelector('[data-step-reminder]')?.textContent).toContain('9:00')
  })

  it('also when the cursor goes to another line', () => {
    const e = editor(checklist('Pay rent @tomorrow 9am', 'Other'))
    cursorAfter(e, '9am')
    cursorAfter(e, 'Other')
    expect(lines(e)[0]).toMatchObject({ text: 'Pay rent', remindAt: tomorrow9() })
  })

  it('not while still typing on the line, nor for "@john", text after it, or "every …"', () => {
    const e = editor(
      checklist(
        'Ask @john',
        'Call @tomorrow 9am about it',
        'Gym @every day 9am',
        'Here @tomorrow 9am',
      ),
    )
    for (const t of ['@john', 'about it', '9am', 'Here @tomorrow 9am']) {
      cursorAfter(e, t)
    }
    expect(lines(e).map((l) => l.remindAt)).toEqual([null, null, null, null])
    expect(lines(e)[3]!.text).toBe('Here @tomorrow 9am')
  })

  it('not when switched off in Settings', () => {
    on = false
    const e = editor(checklist('Book flights @tomorrow 9am'))
    cursorAfter(e, '9am')
    e.commands.enter()
    expect(lines(e)[0]).toMatchObject({ text: 'Book flights @tomorrow 9am', remindAt: null })
  })

  it('ticking the line clears it; × removes it', () => {
    const e = editor(checklist('One @tomorrow 9am', 'Two @tomorrow 9am', 'x'))
    cursorAfter(e, 'One @tomorrow 9am')
    cursorAfter(e, 'Two @tomorrow 9am')
    cursorAfter(e, 'x')
    expect(lines(e).map((l) => l.remindAt)).toEqual([tomorrow9(), tomorrow9(), null])
    let first = -1
    e.state.doc.descendants((n, pos) => {
      if (first < 0 && n.type.name === 'taskItem') first = pos
    })
    e.commands.command(({ tr }) => {
      tr.setNodeMarkup(first, undefined, { ...tr.doc.nodeAt(first)!.attrs, checked: true })
      return true
    })
    expect(lines(e)[0]!.remindAt).toBeNull()
    const x = e.view.dom.querySelector<HTMLButtonElement>('.step-reminder-x')!
    x.click()
    expect(lines(e).map((l) => l.remindAt)).toEqual([null, null, null])
  })

  it('is kept in the saved note and read back', () => {
    const e = editor(checklist('Book flights @tomorrow 9am'))
    cursorAfter(e, '9am')
    e.commands.enter()
    const json = e.getJSON()
    expect(stepReminders(json)).toEqual([
      { id: lines(e)[0]!.rid, at: tomorrow9(), text: 'Book flights' },
    ])
    // And from HTML (copy and paste between notes).
    const again = editor(e.getHTML())
    expect(lines(again)[0]).toMatchObject({ remindAt: tomorrow9() })
  })
})

const item = (p: Partial<ItemRecord>): ItemRecord => ({
  id: 'n',
  listId: 'inbox',
  kind: 'note',
  title: 'Trip',
  body: null,
  bodyText: '',
  completed: false,
  completedAt: null,
  pinned: false,
  sortOrder: 0,
  remindAt: null,
  repeat: null,
  plannedOn: null,
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
  purged: false,
  dirty: 0,
  ...p,
})
const doc = (...steps: { text: string; at: number | null; id?: string; checked?: boolean }[]) => ({
  type: 'doc',
  content: [
    {
      type: 'taskList',
      content: steps.map((s, i) => ({
        type: 'taskItem',
        attrs: { checked: !!s.checked, remindAt: s.at, rid: s.at ? (s.id ?? `r${i}`) : null },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: s.text }] }],
      })),
    },
  ],
})

describe('reminders on checklist lines (data)', () => {
  const now = 1_000_000_000_000
  it('ring like the item’s own, once each', () => {
    const trip = item({
      remindAt: now - 2000,
      body: doc(
        { text: 'Book flights', at: now - 1000 },
        { text: 'Pack', at: now + 5000 },
        { text: 'Done', at: now - 10, checked: true },
      ),
    })
    const { alert } = dueReminders([trip], {}, now)
    expect(alert.map((r) => [r.key, r.step?.text ?? null])).toEqual([
      ['n', null],
      ['n#r0', 'Book flights'],
    ])
    expect(dueReminders([trip], { n: now - 2000, 'n#r0': now - 1000 }, now).alert).toEqual([])
    expect(nextReminderAt([trip], now)).toBe(now + 5000)
    expect(pruneFired({ 'n#r0': now - 1000, 'n#gone': 1 }, [trip])).toEqual({ 'n#r0': now - 1000 })
    // Not for a note in the Trash.
    expect(allReminders([{ ...trip, deletedAt: now }])).toEqual([])
  })

  it('put the note in Scheduled and Today, and show the first on the row', () => {
    const trip = item({
      body: doc({ text: 'Pack', at: now + 60_000 }, { text: 'Book', at: now + 1000 }),
    })
    expect(isScheduled(trip)).toBe(true)
    expect(firstReminderAt(trip)).toBe(now + 1000)
    expect(firstStep(trip)?.text).toBe('Book')
    expect(inToday(trip, now)).toBe(true)
    expect(isScheduled(item({ body: doc({ text: 'Plain', at: null }) }))).toBe(false)
    expect(isScheduled({ ...trip, completed: true })).toBe(false)
  })
})
