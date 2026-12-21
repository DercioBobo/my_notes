import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/vue-3'
import { noteExtensions, readBody, showBody } from '@/lib/editor'

let ed: Editor
const make = (html: string) => {
  ed = new Editor({ content: html, extensions: noteExtensions() })
  return ed
}
afterEach(() => ed?.destroy())

/** "type:text" of each top-level block, without the empty trailing paragraph. */
const blocks = () =>
  ((ed.getJSON() as JSONContent).content ?? [])
    .map((n) => {
      const texts: string[] = []
      const walk = (x: JSONContent) => {
        if (x.text) texts.push(x.text)
        x.content?.forEach(walk)
      }
      walk(n)
      return `${n.type}:${texts.join('|')}`
    })
    .filter((b) => b !== 'paragraph:')

/** Selects from the start of `a` to the end of `b`. */
function select(a: string, b = a) {
  let from = 0
  let to = 0
  ed.state.doc.descendants((n, pos) => {
    if (n.isText && n.text!.includes(a) && !from) from = pos + n.text!.indexOf(a)
    if (n.isText && n.text!.includes(b)) to = pos + n.text!.indexOf(b) + b.length
  })
  ed.commands.setTextSelection({ from, to })
}

describe('code block', () => {
  it('puts all selected paragraphs in one block', () => {
    make('<p>before</p><p>a = 1</p><p></p><p>b = 2</p><p>after</p>')
    select('a = 1', 'b = 2')
    ed.commands.toggleCodeBlock()
    expect(blocks()).toEqual(['paragraph:before', 'codeBlock:a = 1\n\nb = 2', 'paragraph:after'])
  })

  it('inline Code with several lines selected also makes one block', () => {
    make('<p>one</p><p>two</p>')
    ed.commands.selectAll()
    ed.commands.toggleCode()
    expect(blocks()).toEqual(['codeBlock:one\ntwo'])
  })

  it('treats Shift+Enter lines as lines', () => {
    make('<p>one<br>two</p>')
    select('one', 'two')
    ed.commands.toggleCode()
    expect(blocks()).toEqual(['codeBlock:one\ntwo'])
  })

  it('inline Code inside one line stays inline', () => {
    make('<p>run npm test now</p>')
    select('npm test')
    ed.commands.toggleCode()
    expect(ed.getHTML()).toContain('<code>npm test</code>')
    expect(blocks()[0]).toMatch(/^paragraph:/)
  })

  it('joins separate code blocks (as older notes have)', () => {
    make('<pre><code>one</code></pre><pre><code>two</code></pre>')
    ed.commands.selectAll()
    ed.commands.toggleCodeBlock()
    expect(blocks()).toEqual(['codeBlock:one\ntwo'])
  })

  it('turning it off gives one paragraph per line and keeps the cursor', () => {
    make('<pre><code>one\ntwo\nthree</code></pre>')
    select('two\n')
    ed.commands.setTextSelection(1 + 'one\ntw'.length)
    ed.commands.toggleCodeBlock()
    expect(blocks()).toEqual(['paragraph:one', 'paragraph:two', 'paragraph:three'])
    expect(ed.state.selection.$from.parent.textContent).toBe('two')
    expect(ed.state.selection.$from.parentOffset).toBe(2)
  })

  it('cuts a list around the selected items', () => {
    make('<ol><li><p>a</p></li><li><p>b</p></li><li><p>c</p></li><li><p>d</p></li></ol>')
    select('b', 'c')
    ed.commands.toggleCodeBlock()
    expect(blocks()).toEqual(['orderedList:a', 'codeBlock:b\nc', 'orderedList:d'])
    expect(ed.getJSON().content![2]!.attrs!.start).toBe(4)
    ed.state.doc.check()
  })

  it('works from a paragraph into a list, and never loses text of nested items', () => {
    make('<p>x</p><ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul>')
    select('x', 'a')
    ed.commands.toggleCodeBlock()
    ed.state.doc.check()
    expect(ed.state.doc.textContent.replace(/\n/g, '')).toBe('xabc')
    make('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul>')
    select('a')
    ed.commands.toggleCodeBlock()
    ed.state.doc.check()
    expect(blocks()).toEqual(['codeBlock:a\nb', 'bulletList:c'])
  })

  it('has a Copy button that is not part of the note', () => {
    make('<pre><code>hello</code></pre>')
    expect(ed.view.dom.querySelector('.code-copy')?.textContent).toBe('Copy')
    expect(readBody(ed).text).toBe('hello')
  })
})

describe('showBody', () => {
  it('shows a newer version and keeps the cursor inside the note', () => {
    make('<p>hello world</p>')
    ed.commands.setTextSelection(8)
    showBody(ed, { type: 'doc', content: [{ content: [{ text: 'hi', type: 'text' }], type: 'paragraph' }] })
    expect(ed.getText()).toBe('hi')
    expect(ed.state.selection.to).toBeLessThanOrEqual(ed.state.doc.content.size)
    showBody(ed, null)
    expect(ed.isEmpty).toBe(true)
  })
})
