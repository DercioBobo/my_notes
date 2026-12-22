/**
 * Enter in a toggle's title opens the toggle and goes to its first line (making one only if
 * that line is not empty). Tiptap's own Enter here measures the page, and on Android the
 * browser splits the title itself before the key arrives (it ends up as a toggle inside the
 * toggle), so both are replaced.
 */
import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'

function enterInSummary(editor: Editor): boolean {
  const { state, view } = editor
  const { $head } = state.selection
  if ($head.parent.type.name !== 'detailsSummary' || $head.depth < 2) return false
  const details = $head.node(-1)
  const detailsPos = $head.before(-1)
  const content = details.child(1)
  // Inside detailsContent: past the details' opening, the whole summary, and its own opening.
  const contentStart = detailsPos + 1 + details.firstChild!.nodeSize + 1

  const tr = state.tr
  if ('open' in details.attrs) tr.setNodeAttribute(detailsPos, 'open', true)
  const first = content.firstChild
  if (!(first?.type.name === 'paragraph' && first.content.size === 0))
    tr.insert(contentStart, state.schema.nodes.paragraph!.create())
  tr.setSelection(TextSelection.create(tr.doc, contentStart + 1)).scrollIntoView()
  view.dispatch(tr)
  return true
}

export const ToggleEnter = Extension.create({
  name: 'toggleEnter',
  priority: 200, // before the Details extension's own Enter

  addKeyboardShortcuts() {
    return { Enter: ({ editor }) => enterInSummary(editor) }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        key: new PluginKey('toggleEnter'),
        props: {
          handleDOMEvents: {
            beforeinput: (_view, event) => {
              const e = event as InputEvent
              if (e.inputType !== 'insertParagraph' && e.inputType !== 'insertLineBreak')
                return false
              if (!enterInSummary(editor)) return false
              e.preventDefault()
              return true
            },
          },
        },
      }),
    ]
  },
})
