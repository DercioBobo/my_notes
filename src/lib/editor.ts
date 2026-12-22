/** The rich text editor's extensions, shared by the item editor and the shared-note page. */
import { type Editor, type Extensions } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Code } from '@tiptap/extension-code'
import { CodeBlock } from '@tiptap/extension-code-block'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { Image } from '@tiptap/extension-image'
import { TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { Placeholder } from '@tiptap/extensions'
import { TextSelection } from '@tiptap/pm/state'
import type { JSONContent } from '@tiptap/vue-3'
import { Callout } from './callout'
import { isMultiline, toggleCodeBlock } from './codeBlock'
import { copyText } from './clipboard'
import { ImageDrop } from './noteImage'
import { SlashCommand } from './slash'
import { ToggleEnter } from './toggle'
import { NoteTaskItem } from './stepReminderEditor'

const COPY_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>'

/** A code block with a Copy button. Toggling it puts all selected lines in one block. */
const NoteCodeBlock = CodeBlock.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      toggleCodeBlock:
        () =>
        ({ state, tr, dispatch }) =>
          toggleCodeBlock(state, tr, !!dispatch),
    }
  },

  addNodeView() {
    return ({ node }) => {
      const type = node.type
      let current = node
      const dom = document.createElement('div')
      dom.className = 'code-block'
      const pre = document.createElement('pre')
      const code = document.createElement('code')
      pre.append(code)

      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'code-copy'
      button.contentEditable = 'false'
      const label = document.createElement('span')
      const setLabel = (text: string) => (label.textContent = text)
      button.innerHTML = COPY_ICON
      button.append(label)
      button.setAttribute('aria-label', 'Copy code')
      setLabel('Copy')

      let timer: ReturnType<typeof setTimeout> | undefined
      // Keep the cursor (and the phone keyboard) where it is.
      button.addEventListener('mousedown', (e) => e.preventDefault())
      button.addEventListener('click', async () => {
        const ok = await copyText(current.textContent)
        setLabel(ok ? 'Copied' : 'Could not copy')
        clearTimeout(timer)
        timer = setTimeout(() => setLabel('Copy'), 1500)
      })
      dom.append(pre, button)

      return {
        dom,
        contentDOM: code,
        update(next) {
          if (next.type !== type) return false
          current = next
          return true
        },
        stopEvent: (e) => button.contains(e.target as Node),
        ignoreMutation: (m) => m.type !== 'selection' && !code.contains(m.target),
        destroy: () => clearTimeout(timer),
      }
    }
  },
})

/** Inline code; with several lines selected, "Code" makes one code block instead. */
const NoteCode = Code.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      toggleCode:
        () =>
        ({ state, commands }) =>
          isMultiline(state) ? commands.toggleCodeBlock() : commands.toggleMark(this.name),
    }
  },
})

export function noteExtensions(
  placeholder = 'Write a note… (type / for more)',
  {
    onImageError = () => {},
    stepReminders = () => false,
  }: {
    onImageError?: () => void
    /** Read "@…" at the end of a checklist line as its reminder (Settings). */
    stepReminders?: () => boolean
  } = {},
): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      code: false,
      codeBlock: false,
    }),
    NoteCode,
    NoteCodeBlock,
    TaskList,
    NoteTaskItem.configure({ nested: true, stepReminders }),
    TextStyle,
    Color,
    BackgroundColor,
    Callout,
    // Open/closed is saved, so a collapsed toggle stays collapsed on every device.
    Details.configure({ persist: true, openWithoutDelay: true }),
    DetailsSummary,
    DetailsContent,
    ToggleEnter,
    // Columns are resized by dragging their edge (computer); see TableControls.vue for the rest.
    TableKit.configure({
      table: { resizable: true, cellMinWidth: 60, lastColumnResizable: false },
    }),
    Image.configure({
      allowBase64: true,
      resize: {
        enabled: true,
        directions: ['bottom-right', 'bottom-left'],
        minWidth: 60,
        minHeight: 40,
        alwaysPreserveAspectRatio: true,
      },
    }),
    ImageDrop.configure({ onError: onImageError }),
    SlashCommand,
    Placeholder.configure({
      placeholder: ({ node }) =>
        node.type.name === 'detailsSummary' ? 'Toggle title' : placeholder,
      includeChildren: true,
    }),
  ]
}

export const NOTE_ATTRS = {
  'aria-label': 'Note',
  role: 'textbox',
  'aria-multiline': 'true',
}

/** The editor's content as it is saved: null and '' when empty. */
export function readBody(ed: Editor): { body: JSONContent | null; text: string } {
  return ed.isEmpty
    ? { body: null, text: '' }
    : { body: ed.getJSON(), text: ed.getText({ blockSeparator: '\n' }).trim() }
}

/** Shows a version that was edited elsewhere, keeping the cursor about where it was. */
export function showBody(ed: Editor, body: JSONContent | null) {
  if (ed.view.composing) return
  try {
    // Compare documents, not JSON text: Postgres returns the keys in another order.
    if (body ? ed.schema.nodeFromJSON(body).eq(ed.state.doc) : ed.isEmpty) return
  } catch {
    // Not a valid document: setContent below keeps what it can.
  }
  const { anchor, head } = ed.state.selection
  ed.commands.setContent(body ?? '', { emitUpdate: false })
  const { doc, tr } = ed.state
  const clamp = (pos: number) => doc.resolve(Math.min(pos, doc.content.size))
  ed.view.dispatch(tr.setSelection(TextSelection.between(clamp(anchor), clamp(head))))
}
