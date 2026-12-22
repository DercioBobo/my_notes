/** Typing "/" in a note opens a menu of blocks, colours and inserts (see slashCommands.ts). */
import { Extension, type Editor, type Range } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'
import { VueRenderer } from '@tiptap/vue-3'
import { shift } from '@floating-ui/dom'
import SlashMenu from '@/components/SlashMenu.vue'
import { filterSlashItems, slashItems, type SlashItem } from './slashCommands'

export const slashKey = new PluginKey('slash')

/** True while the "/" menu is open (Esc then closes the menu, not the note). */
export const slashMenuOpen = (state: EditorState) => !!slashKey.getState(state)?.active

type MenuRef = { onKeyDown: (e: KeyboardEvent) => boolean }

export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addProseMirrorPlugins() {
    const all = slashItems()
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: slashKey,
        char: '/',
        // After a space or at the start of a line, so "and/or" and URLs don't open it.
        allowedPrefixes: [' ', ' '],
        allow: ({ editor, state, range }) => {
          if (!editor.isEditable) return false
          const $from = state.doc.resolve(range.from)
          return $from.parent.type.name !== 'codeBlock' && !$from.parent.type.spec.code
        },
        items: ({ query, editor }) => filterSlashItems(all, query, editor),
        command: ({ editor, range, props }) => props.run(editor as Editor, range as Range),
        floatingUi: { strategy: 'fixed', middleware: [shift({ padding: 8 })] },
        render: () => {
          let renderer: VueRenderer | null = null
          let unmount: (() => void) | null = null
          return {
            onStart(props) {
              renderer = new VueRenderer(SlashMenu, { props, editor: props.editor })
              const el = renderer.element as HTMLElement | null
              if (el) unmount = props.mount(el)
            },
            onUpdate(props) {
              renderer?.updateProps(props)
            },
            onKeyDown({ event }) {
              if (event.key === 'Escape') return true
              return (renderer?.ref as MenuRef | undefined)?.onKeyDown(event) ?? false
            },
            onExit() {
              unmount?.()
              renderer?.destroy()
              unmount = null
              renderer = null
            },
          }
        },
      }),
    ]
  },
})
