import { describe, expect, it } from 'vitest'
import { findPlainWhen } from '@/lib/when'
import { parseCapture } from '@/lib/parseCapture'

// Tuesday 22 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 22, 10, 0)
const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime()

const plain = (input: string) => parseCapture(input, NOW, { plainTimes: true })

describe('times in plain words', () => {
  it.each([
    ['Call mom tomorrow 9am', 'Call mom', at(12, 23, 9)],
    ['Call mom tomorrow at 9am', 'Call mom', at(12, 23, 9)],
    ['Call mom tomorrow', 'Call mom', at(12, 23, 9)],
    ['Standup at 15:30', 'Standup', at(12, 22, 15, 30)],
    ['Pay rent on Friday', 'Pay rent', at(12, 25, 9)],
    ['Pay rent friday', 'Pay rent', at(12, 25, 9)],
    ['Pay rent next fri 18:00', 'Pay rent', at(12, 25, 18)],
    ['Dentist 20/1 at 15:00', 'Dentist', new Date(2027, 0, 20, 15).getTime()],
    ['Check the oven in 20 min', 'Check the oven', NOW.getTime() + 20 * 60_000],
    ['Pizza tonight', 'Pizza', at(12, 22, 20)],
    ['tomorrow call the bank', 'call the bank', at(12, 23, 9)],
    ['9am standup', 'standup', at(12, 23, 9)],
    ['remind me to buy coffee tomorrow 8am', 'buy coffee', at(12, 23, 8)],
    ['Call mom tomorrow.', 'Call mom', at(12, 23, 9)],
  ])('%s', (input, title, when) => {
    const p = plain(input)
    expect(p.title).toBe(title)
    expect(p.remindAt).toBe(when)
  })

  it('works with a #tag and "!" after the time', () => {
    const p = plain('Call mom tomorrow 9am #family !')
    expect(p).toMatchObject({ title: 'Call mom', listTag: 'family', pinned: true })
    expect(p.remindAt).toBe(at(12, 23, 9))
  })

  it.each([
    'Call Tom',
    'Enjoy the sun',
    'Release version 1.2',
    'Friday Night Lights',
    'Read 1984',
    'Buy 2 eggs',
    'tomorrow',
    'Wed plans',
    'Meet at 5',
    'Put eggs in 2 bags',
    'Monday mood board',
  ])('leaves "%s" alone', (input) => {
    const p = plain(input)
    expect(p.remindAt).toBeNull()
    expect(p.title).toBe(input)
  })

  it('only reads the title, not the body after " // "', () => {
    const p = plain('Notes // call them tomorrow 9am')
    expect(p.remindAt).toBeNull()
    expect(p.bodyText).toBe('call them tomorrow 9am')
  })

  it('"@" still wins, and is used when both are there', () => {
    const p = plain('Call mom tomorrow @fri 9am')
    expect(p.remindAt).toBe(at(12, 25, 9))
    expect(p.title).toBe('Call mom tomorrow')
    expect(p.plainWhen).toBeNull()
  })

  it('is off unless asked for', () => {
    expect(parseCapture('Call mom tomorrow 9am', NOW).remindAt).toBeNull()
  })

  it('tells which words it read, and can be told to leave them', () => {
    expect(plain('Call mom tomorrow 9am').plainWhen).toBe('tomorrow 9am')
    const kept = parseCapture('Call mom tomorrow 9am', NOW, {
      plainTimes: true,
      ignorePlain: 'Tomorrow 9am',
    })
    expect(kept).toMatchObject({ title: 'Call mom tomorrow 9am', remindAt: null, plainWhen: null })
  })

  it('keeps "remind me" when no time was found', () => {
    expect(plain('remind me to breathe').title).toBe('remind me to breathe')
  })

  it('gives the position of the words, so they can be removed', () => {
    const m = findPlainWhen('Call mom on Friday at 9am', NOW)!
    expect('Call mom on Friday at 9am'.slice(m.start, m.end)).toBe('on Friday at 9am')
    expect(m.plain).toBe(true)
  })
})
