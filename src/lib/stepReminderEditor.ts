import { TaskItem, type TaskItemOptions } from '@tiptap/extension-list'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { findWhen, formatWhen } from './when'

/**
 * Checklist lines with their own reminder: "Book flights @fri 9am". When the cursor leaves the
 * line (Enter, a tap elsewhere, closing the note), the "@…" at its end becomes the line's
 * reminder: kept as attributes of the line (remindAt, rid) and shown as a chip at its end.
 * Ticking the line clears it. See stepReminders.ts for who reads them.
 */

const CONVERT = 'stepReminderConvert'
const BELL =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/></svg>'

const newId = () => Math.random().toString(36).slice(2, 10)
const isLine = (n: PMNode | null | undefined): n is PMNode => n?.type.name === 'taskItem'

/** Start of the checklist line holding `pos` (the innermost one), or null. */
function lineAt(doc: PMNode, pos: number): number | null {
  const $p = doc.resolve(Math.min(pos, doc.content.size))
  for (let d = $p.depth; d > 0; d--) if (isLine($p.node(d))) return $p.before(d)
  return null
}

/** Reads "@…" at the end of the line at `pos` and makes it the line's reminder. */
export function convertLine(tr: Transaction, pos: number, now = new Date()): boolean {
  const line = tr.doc.nodeAt(pos)
  if (!isLine(line) || line.attrs.checked) return false
  const para = line.firstChild
  if (para?.type.name !== 'paragraph') return false
  let onlyText = true
  para.forEach((c) => (onlyText &&= c.isText))
  if (!onlyText) return false
  const text = para.textContent
  const m = findWhen(text, now)
  // Only a plain "@time" at the very end ("@john" and "every …" stay text).
  if (!m || m.repeat || m.plain || text.slice(m.end).trim()) return false
  let from = m.start
  while (from > 0 && /\s/.test(text[from - 1] ?? '')) from--
  const start = pos + 2 // inside the line, inside its paragraph
  tr.delete(start + from, start + text.length)
  tr.setNodeMarkup(pos, undefined, {
    ...line.attrs,
    remindAt: m.at,
    rid: line.attrs.rid ?? newId(),
  })
  return true
}

function chip(view: EditorView, rid: string, at: number): HTMLElement {
  const el = document.createElement('span')
  el.className = at <= Date.now() ? 'step-reminder late' : 'step-reminder'
  el.contentEditable = 'false'
  el.setAttribute('data-step-reminder', '')
  el.innerHTML = BELL
  const label = document.createElement('span')
  label.textContent = formatWhen(at)
  el.append(label)
  if (view.editable) {
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'step-reminder-x'
    x.textContent = '×'
    x.setAttribute('aria-label', `Remove the reminder (${formatWhen(at)})`)
    // Keep the cursor (and the phone keyboard) where it is.
    x.addEventListener('mousedown', (e) => e.preventDefault())
    x.addEventListener('click', () => {
      let found = -1
      view.state.doc.descendants((n, p) => {
        if (found >= 0) return false
        if (isLine(n) && n.attrs.rid === rid) found = p
      })
      const n = found >= 0 ? view.state.doc.nodeAt(found) : null
      if (n)
        view.dispatch(view.state.tr.setNodeMarkup(found, undefined, { ...n.attrs, remindAt: null }))
    })
    el.append(x)
  }
  return el
}

function plugin(enabled: () => boolean) {
  return new Plugin({
    key: new PluginKey('stepReminders'),
    appendTransaction(trs, oldState, newState) {
      const tr = newState.tr
      let changed = false
      if (trs.some((t) => t.docChanged)) {
        const seen = new Set<string>()
        newState.doc.descendants((n, pos) => {
          if (!isLine(n)) return
          // A ticked line has no reminder; a copied line gets its own id.
          const clear = n.attrs.checked && n.attrs.remindAt !== null
          const copy = n.attrs.rid && seen.has(n.attrs.rid)
          if (n.attrs.rid) seen.add(n.attrs.rid)
          if (clear || copy) {
            tr.setNodeMarkup(pos, undefined, {
              ...n.attrs,
              remindAt: clear ? null : n.attrs.remindAt,
              rid: copy ? newId() : n.attrs.rid,
            })
            changed = true
          }
        })
      }
      if (enabled()) {
        const forced = trs.some((t) => t.getMeta(CONVERT))
        const before = lineAt(oldState.doc, oldState.selection.head)
        if (before !== null) {
          let pos = before
          for (const t of trs) pos = t.mapping.map(pos)
          pos = tr.mapping.map(pos)
          const left = forced || lineAt(tr.doc, tr.selection.head) !== pos
          if (left && convertLine(tr, pos)) changed = true
        }
      }
      return changed ? tr : null
    },
    props: {
      decorations(state) {
        const decos: Decoration[] = []
        state.doc.descendants((n, pos) => {
          if (!isLine(n) || n.attrs.remindAt === null || n.attrs.checked || !n.attrs.rid) return
          const para = n.firstChild
          if (!para) return
          const { rid, remindAt } = n.attrs as { rid: string; remindAt: number }
          decos.push(
            Decoration.widget(pos + 2 + para.content.size, (view) => chip(view, rid, remindAt), {
              side: 1,
              key: `${rid}-${remindAt}`,
              ignoreSelection: true,
              stopEvent: () => true,
            }),
          )
        })
        return DecorationSet.create(state.doc, decos)
      },
      handleDOMEvents: {
        // Closing the note, or tapping outside it, also counts as leaving the line.
        blur(view) {
          if (enabled())
            view.dispatch(view.state.tr.setMeta(CONVERT, true).setMeta('addToHistory', false))
          return false
        },
      },
    },
  })
}

export interface NoteTaskItemOptions extends TaskItemOptions {
  /** Read "@…" on checklist lines as reminders (Settings). Chips always show. */
  stepReminders: () => boolean
}

export const NoteTaskItem = TaskItem.extend<NoteTaskItemOptions>({
  addOptions() {
    return { ...this.parent!(), stepReminders: () => false }
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      remindAt: {
        default: null,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-remind-at')) || null,
        renderHTML: (a: { remindAt: number | null }) =>
          a.remindAt ? { 'data-remind-at': String(a.remindAt) } : {},
      },
      rid: {
        default: null,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-rid'),
        renderHTML: (a: { rid: string | null }) => (a.rid ? { 'data-rid': a.rid } : {}),
      },
    }
  },
  addNodeView() {
    const parent = this.parent?.()
    if (!parent) return null
    return (props) => {
      const view = parent(props)
      const label = (view.dom as HTMLElement).querySelector(':scope > label')
      // A tap on the edge of the box must not move the cursor into the text either.
      label?.addEventListener('mousedown', (e) => e.preventDefault())
      // Tiptap's own handler focuses the text after a tick, which opens the keyboard on phones.
      // There, tick the box without touching the focus (an open keyboard stays open).
      label?.addEventListener(
        'change',
        (e) => {
          const { editor, getPos } = props
          if (!editor.isEditable || !window.matchMedia?.('(pointer: coarse)').matches) return
          e.stopPropagation()
          const pos = getPos()
          if (typeof pos !== 'number') return
          const { checked } = e.target as HTMLInputElement
          editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'checked', checked))
        },
        true,
      )
      return view
    }
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), plugin(() => this.options.stepReminders())]
  },
})
