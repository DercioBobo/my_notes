/** What the "/" menu in a note offers, and how each entry changes the note. */
import type { Editor, Range } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import {
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  Minus,
  Quote,
  Table,
  Type,
} from '@lucide/vue'
import { CALLOUT_VARIANTS, type CalloutVariant } from './callout'
import { NOTE_COLORS } from './noteColors'
import { insertImages, pickImageFiles } from './noteImage'
import { fold } from './search'

export type SlashGroup = 'Basic blocks' | 'Insert' | 'Text color' | 'Background'

export type SlashItem = {
  id: string
  title: string
  group: SlashGroup
  /** Other words that find it ("h1", "todo"…). */
  keywords?: string
  /** A Lucide icon, an emoji, or a colour swatch. */
  icon?: typeof Type
  emoji?: string
  swatch?: { text?: string; bg?: string }
  hint?: string
  run: (editor: Editor, range: Range) => void
}

/** Starts a chain with the typed "/query" removed. */
const begin = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range)

/** Colours the whole block the cursor is in (or what is typed next, when it is empty). */
function colorBlock(editor: Editor, range: Range, kind: 'text' | 'bg', value: string | null) {
  begin(editor, range).run()
  const { state } = editor
  const { $from } = state.selection
  const cursor = $from.pos
  const start = $from.start()
  const end = $from.end()
  const chain = editor.chain()
  if (end > start) chain.setTextSelection({ from: start, to: end })
  if (kind === 'text') {
    if (value) chain.setColor(value)
    else chain.unsetColor()
  } else if (value) chain.setBackgroundColor(value)
  else chain.unsetBackgroundColor()
  if (end > start) chain.setTextSelection(cursor)
  chain.run()
}

/** A toggle whose title is the current line (if it has text) and an empty line inside. */
function insertToggle(editor: Editor, range: Range) {
  begin(editor, range).run()
  const { $from } = editor.state.selection
  if ($from.depth < 1 || !$from.parent.isTextblock) return
  const from = $from.before()
  const to = $from.after()
  const text = $from.parent.content.toJSON() ?? []
  editor
    .chain()
    .insertContentAt(
      { from, to },
      {
        type: 'details',
        attrs: { open: true },
        content: [
          { type: 'detailsSummary', content: text },
          { type: 'detailsContent', content: [{ type: 'paragraph' }] },
        ],
      },
    )
    .command(({ tr }) => {
      // Cursor at the end of the title (or in the empty title, ready to type).
      const summary = tr.doc.resolve(from + 2)
      tr.setSelection(TextSelection.create(tr.doc, summary.end()))
      return true
    })
    .run()
}

const callout = (variant: CalloutVariant): SlashItem => ({
  id: `callout-${variant}`,
  title: variant === 'info' ? 'Callout' : `Callout: ${CALLOUT_VARIANTS[variant].label}`,
  group: 'Insert',
  keywords: `box tip highlight ${variant} ${CALLOUT_VARIANTS[variant].label}`,
  emoji: CALLOUT_VARIANTS[variant].icon,
  run: (ed, r) => begin(ed, r).setCallout(variant).run(),
})

export function slashItems(): SlashItem[] {
  return [
    {
      id: 'text',
      title: 'Text',
      group: 'Basic blocks',
      keywords: 'paragraph normal plain',
      icon: Type,
      run: (ed, r) => begin(ed, r).clearNodes().setParagraph().run(),
    },
    ...([1, 2, 3] as const).map((level): SlashItem => ({
      id: `h${level}`,
      title: `Heading ${level}`,
      group: 'Basic blocks',
      keywords: `h${level} title header${level === 1 ? '' : ' subheading'}`,
      icon: [Heading1, Heading2, Heading3][level - 1],
      hint: '#'.repeat(level),
      run: (ed, r) => begin(ed, r).setHeading({ level }).run(),
    })),
    {
      id: 'bullet',
      title: 'Bulleted list',
      group: 'Basic blocks',
      keywords: 'ul unordered points',
      icon: List,
      hint: '-',
      run: (ed, r) =>
        ed.isActive('bulletList') ? begin(ed, r).run() : begin(ed, r).toggleBulletList().run(),
    },
    {
      id: 'numbered',
      title: 'Numbered list',
      group: 'Basic blocks',
      keywords: 'ol ordered 123',
      icon: ListOrdered,
      hint: '1.',
      run: (ed, r) =>
        ed.isActive('orderedList') ? begin(ed, r).run() : begin(ed, r).toggleOrderedList().run(),
    },
    {
      id: 'checklist',
      title: 'Checklist',
      group: 'Basic blocks',
      keywords: 'todo task check box',
      icon: ListTodo,
      hint: '[]',
      run: (ed, r) =>
        ed.isActive('taskList') ? begin(ed, r).run() : begin(ed, r).toggleTaskList().run(),
    },
    {
      id: 'toggle',
      title: 'Toggle',
      group: 'Basic blocks',
      keywords: 'collapse collapsible details fold expand',
      icon: ListCollapse,
      run: insertToggle,
    },
    {
      id: 'quote',
      title: 'Quote',
      group: 'Basic blocks',
      keywords: 'blockquote citation',
      icon: Quote,
      hint: '>',
      run: (ed, r) =>
        ed.isActive('blockquote') ? begin(ed, r).run() : begin(ed, r).setBlockquote().run(),
    },
    {
      id: 'code',
      title: 'Code block',
      group: 'Basic blocks',
      keywords: 'snippet pre programming',
      icon: Code,
      hint: '```',
      run: (ed, r) =>
        ed.isActive('codeBlock') ? begin(ed, r).run() : begin(ed, r).toggleCodeBlock().run(),
    },
    callout('info'),
    callout('warning'),
    callout('success'),
    callout('danger'),
    {
      id: 'table',
      title: 'Table',
      group: 'Insert',
      keywords: 'grid rows columns spreadsheet',
      icon: Table,
      run: (ed, r) => begin(ed, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      id: 'image',
      title: 'Image',
      group: 'Insert',
      keywords: 'picture photo upload screenshot',
      icon: Image,
      run: async (ed, r) => {
        begin(ed, r).run()
        const at = ed.state.selection.from
        const files = await pickImageFiles()
        if (files.length && !ed.isDestroyed) await insertImages(ed, files, at)
      },
    },
    {
      id: 'divider',
      title: 'Divider',
      group: 'Insert',
      keywords: 'hr horizontal rule line separator',
      icon: Minus,
      hint: '---',
      run: (ed, r) => begin(ed, r).setHorizontalRule().run(),
    },
    {
      id: 'color-default',
      title: 'Default color',
      group: 'Text color',
      keywords: 'text colour reset remove',
      swatch: {},
      run: (ed, r) => colorBlock(ed, r, 'text', null),
    },
    ...NOTE_COLORS.map((c): SlashItem => ({
      id: `color-${c.name.toLowerCase()}`,
      title: c.name,
      group: 'Text color',
      keywords: `text colour color ${c.name}`,
      swatch: { text: c.text },
      run: (ed, r) => colorBlock(ed, r, 'text', c.text),
    })),
    {
      id: 'bg-default',
      title: 'Default background',
      group: 'Background',
      keywords: 'highlight background reset remove',
      swatch: {},
      run: (ed, r) => colorBlock(ed, r, 'bg', null),
    },
    ...NOTE_COLORS.map((c): SlashItem => ({
      id: `bg-${c.name.toLowerCase()}`,
      title: `${c.name} background`,
      group: 'Background',
      keywords: `highlight background marker ${c.name}`,
      swatch: { bg: c.bg },
      run: (ed, r) => colorBlock(ed, r, 'bg', c.bg),
    })),
  ]
}

/**
 * The entries that match what was typed after "/". Every word must match the start of a word
 * in the title or keywords ("he 2" → Heading 2). Title matches come first.
 */
export function filterSlashItems(items: SlashItem[], query: string, editor?: Editor): SlashItem[] {
  // No tables inside tables, and nothing but text in a code block.
  const usable = editor?.isActive('table') ? items.filter((i) => i.id !== 'table') : items
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return usable
  const scored: { item: SlashItem; score: number }[] = []
  for (const item of usable) {
    const titleWords = fold(item.title).split(/[\s:]+/)
    const extra = fold(item.keywords ?? '').split(/\s+/)
    let score = 0
    let ok = true
    for (const w of words) {
      if (titleWords.some((t) => t.startsWith(w))) score += 2
      else if (extra.some((t) => t.startsWith(w))) score += 1
      else {
        ok = false
        break
      }
    }
    if (ok) scored.push({ item, score })
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.item)
}
