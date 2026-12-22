/** A coloured box with an icon, for tips and warnings. Clicking the icon changes its kind. */
import { Node, mergeAttributes } from '@tiptap/core'

export const CALLOUT_VARIANTS = {
  info: { icon: '💡', label: 'Info' },
  warning: { icon: '⚠️', label: 'Warning' },
  success: { icon: '✅', label: 'Success' },
  danger: { icon: '❗', label: 'Important' },
  note: { icon: '📝', label: 'Note' },
} as const

export type CalloutVariant = keyof typeof CALLOUT_VARIANTS
const ORDER = Object.keys(CALLOUT_VARIANTS) as CalloutVariant[]

const variantOf = (v: unknown): CalloutVariant =>
  ORDER.includes(v as CalloutVariant) ? (v as CalloutVariant) : 'info'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Puts the current block(s) in a callout, or changes the kind of the callout it is in. */
      setCallout: (variant?: CalloutVariant) => ReturnType
      /** Takes the content out of the callout. */
      unsetCallout: () => ReturnType
    }
  }
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'info',
        parseHTML: (el) => variantOf(el.getAttribute('data-variant')),
        renderHTML: (attrs) => ({ 'data-variant': variantOf(attrs.variant) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0]
  },

  addCommands() {
    return {
      setCallout:
        (variant = 'info') =>
        ({ editor, commands }) =>
          editor.isActive(this.name)
            ? commands.updateAttributes(this.name, { variant })
            : commands.wrapIn(this.name, { variant }),
      unsetCallout:
        () =>
        ({ commands }) =>
          commands.lift(this.name),
    }
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node
      const dom = document.createElement('div')
      dom.dataset.type = 'callout'
      const icon = document.createElement('button')
      icon.type = 'button'
      icon.className = 'callout-icon'
      icon.contentEditable = 'false'
      const content = document.createElement('div')
      content.className = 'callout-content'
      dom.append(icon, content)

      const draw = () => {
        const v = variantOf(current.attrs.variant)
        dom.dataset.variant = v
        icon.textContent = CALLOUT_VARIANTS[v].icon
        icon.title = `${CALLOUT_VARIANTS[v].label} (click to change)`
        icon.setAttribute('aria-label', `${CALLOUT_VARIANTS[v].label} callout. Change kind`)
      }
      draw()

      icon.addEventListener('mousedown', (e) => e.preventDefault())
      icon.addEventListener('click', () => {
        const pos = getPos()
        if (typeof pos !== 'number' || !editor.isEditable) return
        const next = ORDER[(ORDER.indexOf(variantOf(current.attrs.variant)) + 1) % ORDER.length]
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, variant: next }),
        )
      })

      return {
        dom,
        contentDOM: content,
        update(next) {
          if (next.type !== current.type) return false
          current = next
          draw()
          return true
        },
        stopEvent: (e) => icon.contains(e.target as globalThis.Node),
        ignoreMutation: (m) => m.type !== 'selection' && !content.contains(m.target),
      }
    }
  },
})
