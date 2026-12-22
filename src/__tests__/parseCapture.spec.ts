import { describe, expect, it } from 'vitest'
import { parseCapture, tagAtCaret } from '@/lib/parseCapture'

describe('parseCapture', () => {
  it('reads a plain title', () => {
    expect(parseCapture('  Buy milk  ')).toEqual({
      title: 'Buy milk',
      listTag: null,
      pinned: false,
      bodyText: null,
      kind: null,
      remindAt: null,
      plainWhen: null,
      repeat: null,
    })
  })

  it('takes the list from #tag and removes it from the title', () => {
    const p = parseCapture('Dune 3 #movies')
    expect(p.title).toBe('Dune 3')
    expect(p.listTag).toBe('movies')
  })

  it('finds the tag anywhere in the title', () => {
    expect(parseCapture('#work Send report').title).toBe('Send report')
    expect(parseCapture('Send #work report').title).toBe('Send report')
  })

  it('only uses the first tag', () => {
    const p = parseCapture('Read #books about #history')
    expect(p.listTag).toBe('books')
    expect(p.title).toBe('Read about #history')
  })

  it('does not treat "#" inside a word as a tag', () => {
    expect(parseCapture('Learn C# today').listTag).toBeNull()
  })

  it('pins when the title ends with "!"', () => {
    expect(parseCapture('Call bank !')).toMatchObject({ title: 'Call bank', pinned: true })
    expect(parseCapture('Call bank!')).toMatchObject({ title: 'Call bank', pinned: true })
    expect(parseCapture('Buy milk #shopping!')).toMatchObject({
      title: 'Buy milk',
      listTag: 'shopping',
      pinned: true,
    })
  })

  it('puts text after " // " into the body', () => {
    const p = parseCapture('Trip ideas #travel ! // beach, hiking')
    expect(p).toEqual({
      title: 'Trip ideas',
      listTag: 'travel',
      pinned: true,
      bodyText: 'beach, hiking',
      kind: 'note',
      remindAt: null,
      plainWhen: null,
      repeat: null,
    })
  })

  it('keeps "!" inside the body as text', () => {
    const p = parseCapture('Note // wow!')
    expect(p.pinned).toBe(false)
    expect(p.bodyText).toBe('wow!')
  })

  it('returns an empty title for tag-only input', () => {
    expect(parseCapture('#movies').title).toBe('')
  })
})

describe('tagAtCaret', () => {
  it('finds the tag being typed', () => {
    expect(tagAtCaret('Dune #mo', 8)).toEqual({ query: 'mo', start: 5, end: 8 })
    expect(tagAtCaret('#', 1)).toEqual({ query: '', start: 0, end: 1 })
  })

  it('returns null when not typing a tag', () => {
    expect(tagAtCaret('Dune', 4)).toBeNull()
    expect(tagAtCaret('Dune #mo x', 10)).toBeNull()
    expect(tagAtCaret('C#', 2)).toBeNull()
  })
})
