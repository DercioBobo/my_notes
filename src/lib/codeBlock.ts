/**
 * "Code block" for a whole selection. TipTap's own command turns every selected paragraph into
 * its own code block; here all selected lines end up in ONE block, and turning it off gives one
 * paragraph per line back.
 */
import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'

/** The text of one paragraph, heading or code block. */
function blockText(node: PMNode): string {
  return node.textBetween(0, node.content.size, undefined, (leaf) =>
    leaf.type.name === 'hardBreak' ? '\n' : '',
  )
}

/** Every line of text inside these nodes, in order. */
function linesOf(nodes: PMNode[]): string[] {
  const lines: string[] = []
  const visit = (node: PMNode) => {
    if (node.isTextblock) lines.push(blockText(node))
    else if (node.type.name === 'horizontalRule') lines.push('---')
    else node.forEach(visit)
  }
  nodes.forEach(visit)
  return lines
}

/** The selection covers more than one line of text (and is not inside one code block). */
export function isMultiline(state: EditorState): boolean {
  const { $from, $to, empty } = state.selection
  if (empty) return false
  if (!$from.sameParent($to) || !$from.parent.isTextblock) return true
  if ($from.parent.type.spec.code) return false
  let breaks = false
  $from.parent.nodesBetween($from.parentOffset, $to.parentOffset, (n) => {
    if (n.type.name === 'hardBreak') breaks = true
  })
  return breaks
}

export function toggleCodeBlock(state: EditorState, tr: Transaction, dispatch: boolean): boolean {
  const { $from, $to, empty } = tr.selection
  const { codeBlock, paragraph } = state.schema.nodes
  if (!codeBlock || !paragraph) return false

  // Inside one code block: turn it off, one paragraph per line.
  if ($from.parent.type === codeBlock && $from.sameParent($to)) {
    if (!dispatch) return true
    const start = $from.before()
    const text = $from.parent.textContent
    const paragraphs = text
      .split('\n')
      .map((line) => paragraph.create(null, line ? state.schema.text(line) : null))
    // Every line break before the cursor becomes "end of paragraph + start of paragraph".
    const at = (offset: number) => offset + (text.slice(0, offset).split('\n').length - 1)
    tr.replaceWith(start, $from.after(), paragraphs)
    tr.setSelection(
      TextSelection.create(
        tr.doc,
        start + 1 + at($from.parentOffset),
        start + 1 + at($to.parentOffset),
      ),
    )
    tr.scrollIntoView()
    return true
  }

  const range = $from.blockRange($to)
  if (!range) return false

  // The selected blocks, and what stays before and after them. Climb out of list items (which
  // cannot start with a code block) by cutting the list in two around the selection.
  let depth = range.depth
  let startIndex = range.startIndex
  let endIndex = range.endIndex
  let picked = children($from.node(depth), startIndex, endIndex)
  let before: PMNode[] = []
  let after: PMNode[] = []
  while (!$from.node(depth).canReplaceWith(startIndex, endIndex, codeBlock)) {
    if (depth === 0) return false
    const node = $from.node(depth)
    const head = [...children(node, 0, startIndex), ...before]
    const tail = [...after, ...children(node, endIndex, node.childCount)]
    before = []
    after = []
    if (head.length) {
      if (node.type.validContent(Fragment.from(head))) before = [node.copy(Fragment.from(head))]
      else picked = [...head, ...picked]
    }
    if (tail.length) {
      if (node.type.validContent(Fragment.from(tail))) after = [copyTail(node, tail)]
      else picked = [...picked, ...tail]
    }
    depth--
    startIndex = $from.index(depth)
    endIndex = startIndex + 1
  }
  if (!dispatch) return true

  const parent = $from.node(depth)
  const contentStart = $from.start(depth)
  const from = contentStart + sizeOf(children(parent, 0, startIndex))
  const to = contentStart + sizeOf(children(parent, 0, endIndex))
  // Selecting everything includes the empty last paragraph: no blank lines at the end.
  const text = linesOf(picked).join('\n').replace(/\n+$/, '')
  const block = codeBlock.create(null, text ? state.schema.text(text) : null)
  tr.replaceWith(from, to, [...before, block, ...after])

  const textStart = from + sizeOf(before) + 1
  const single = picked.length === 1 && $from.sameParent($to)
  const cursor = empty && single ? Math.min($from.parentOffset, text.length) : text.length
  tr.setSelection(TextSelection.create(tr.doc, textStart + cursor))
  tr.scrollIntoView()
  return true
}

function children(node: PMNode, from: number, to: number): PMNode[] {
  const out: PMNode[] = []
  for (let i = from; i < to; i++) out.push(node.child(i))
  return out
}

const sizeOf = (nodes: PMNode[]) => nodes.reduce((n, x) => n + x.nodeSize, 0)

/** The rest of a cut list. A numbered list goes on counting where it was cut. */
function copyTail(node: PMNode, tail: PMNode[]): PMNode {
  const attrs =
    typeof node.attrs.start === 'number'
      ? { ...node.attrs, start: node.attrs.start + node.childCount - tail.length }
      : node.attrs
  return node.type.create(attrs, Fragment.from(tail), node.marks)
}
