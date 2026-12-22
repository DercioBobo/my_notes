import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/vue-3'
import { noteExtensions, readBody } from '@/lib/editor'
import { slashKey, slashMenuOpen } from '@/lib/slash'
import { filterSlashItems, slashItems } from '@/lib/slashCommands'

let ed: Editor
afterEach(() => ed?.destroy())

const make = (html: string) => {
  ed = new Editor({ content: html, extensions: noteExtensions() })
  return ed
}

/** Types "/query" at the end of the line with the cursor (the first line at the start). */
function typeSlash(query: string) {
  const end = ed.state.selection.$from.end()
  ed.commands.setTextSelection(end)
  const before = ed.state.selection.$from.parent.textContent
  const prefix = before && !before.endsWith(' ') ? ' ' : ''
  ed.commands.insertContent(prefix + '/' + query)
  const from = end + prefix.length
  return { from, to: from + 1 + query.length }
}
const html = () => ed.getHTML().replace(/<p><\/p>$/, '')

const run = (id: string, query = '') => {
  const range = typeSlash(query)
  slashItems()
    .find((i) => i.id === id)!
    .run(ed, range)
}

const titles = (q: string) => filterSlashItems(slashItems(), q).map((i) => i.title)

describe('slash menu: finding entries', () => {
  it('lists everything when nothing is typed', () => {
    expect(titles('').length).toBe(slashItems().length)
  })

  it('matches the start of words in titles and keywords, ignoring case and accents', () => {
    expect(titles('he 2')).toEqual(['Heading 2'])
    expect(titles('h1')).toEqual(['Heading 1'])
    expect(titles('TODO')).toContain('Checklist')
    expect(titles('tablé')).toEqual(['Table'])
  })

  it('puts title matches before keyword matches', () => {
    expect(titles('red')[0]).toBe('Red')
    expect(titles('red')).toContain('Red background')
  })

  it('offers no table inside a table', () => {
    make('<p>x</p>')
    ed.commands.insertTable({ rows: 2, cols: 2 })
    expect(filterSlashItems(slashItems(), 'table', ed)).toEqual([])
  })
})

describe('slash menu: opening', () => {
  it('opens after a space or at the start of a line, not inside a word or in code', () => {
    make('<p>and</p>')
    ed.commands.setTextSelection(4)
    ed.commands.insertContent('/')
    expect(slashMenuOpen(ed.state)).toBe(false) // "and/"
    ed.commands.setContent('<p></p>')
    ed.commands.insertContent('/he')
    expect(slashMenuOpen(ed.state)).toBe(true)
    expect(slashKey.getState(ed.state).query).toBe('he')
    ed.commands.setContent('<pre><code>x </code></pre>')
    ed.commands.setTextSelection(3)
    ed.commands.insertContent('/')
    expect(slashMenuOpen(ed.state)).toBe(false)
  })
})

describe('slash menu: commands', () => {
  it('removes the typed "/query" and changes the block', () => {
    make('<p>Groceries</p>')
    run('h2', 'head')
    expect(html()).toBe('<h2>Groceries </h2>')
  })

  it('makes lists and turns them back into text', () => {
    make('<p>milk</p>')
    run('checklist')
    expect(ed.isActive('taskList')).toBe(true)
    run('text')
    expect(ed.isActive('taskList')).toBe(false)
    expect(ed.getText().trim()).toBe('milk')
  })

  it('colours the whole line, and Default removes it', () => {
    make('<p>Important</p>')
    run('color-red', 'red')
    expect(ed.getHTML()).toContain('style="color: var(--note-red);"')
    expect(ed.getText()).toBe('Important ')
    run('bg-yellow', 'yel')
    expect(ed.getHTML()).toContain('background-color: var(--note-yellow-bg)')
    run('color-default')
    run('bg-default')
    expect(html()).toBe('<p>Important </p>')
  })

  it('makes a callout, and a second one changes its kind', () => {
    make('<p>Careful</p>')
    run('callout-warning')
    expect(html()).toBe('<div data-variant="warning" data-type="callout"><p>Careful </p></div>')
    run('callout-success')
    expect(ed.getJSON().content![0]!.attrs!.variant).toBe('success')
  })

  it('makes a toggle whose title is the current line', () => {
    make('<p>Details</p>')
    run('toggle')
    const node = ed.getJSON().content![0]!
    expect(node.type).toBe('details')
    expect(node.content!.map((c) => c.type)).toEqual(['detailsSummary', 'detailsContent'])
    expect(ed.state.selection.$from.parent.type.name).toBe('detailsSummary')
    expect(readBody(ed).text).toContain('Details')
  })

  it('inserts a 3×3 table with a header row, and a divider', () => {
    make('<p></p>')
    run('table')
    const table: JSONContent = ed.getJSON().content!.find((n) => n.type === 'table')!
    expect(table.content).toHaveLength(3)
    expect(table.content![0]!.content![0]!.type).toBe('tableHeader')
    expect(table.content![0]!.content).toHaveLength(3)

    make('<p>a</p>')
    ed.commands.insertContentAt(ed.state.doc.content.size, '<p></p>')
    ed.commands.setTextSelection(ed.state.doc.content.size - 1)
    ed.commands.insertContent('/div')
    const { from } = ed.state.selection
    slashItems()
      .find((i) => i.id === 'divider')!
      .run(ed, { from: from - 4, to: from })
    expect(ed.getHTML()).toContain('<hr>')
  })

  it('keeps colours, callouts, toggles, tables and images when the note is saved and loaded', () => {
    const doc =
      '<p><span style="color: var(--note-blue)">blue</span></p>' +
      '<div data-type="callout" data-variant="danger"><p>x</p></div>' +
      '<details open><summary>t</summary><div data-type="detailsContent"><p>y</p></div></details>' +
      '<table><tbody><tr><th><p>h</p></th></tr><tr><td><p>c</p></td></tr></tbody></table>' +
      '<img src="data:image/png;base64,iVBORw0KGgo=" alt="pic">'
    make(doc)
    const saved = readBody(ed).body!
    const again = make('')
    again.commands.setContent(saved)
    // (The editor may add an empty line after a picture at the end.)
    expect(again.getJSON().content!.slice(0, saved.content!.length)).toEqual(saved.content)
    const types = saved.content!.map((n) => n.type)
    expect(types).toEqual(['paragraph', 'callout', 'details', 'table', 'image'])
    expect(saved.content![2]!.attrs!.open).toBe(true)
    expect(saved.content![4]!.attrs!.src).toMatch(/^data:image\/png/)
  })
})
