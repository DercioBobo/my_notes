/**
 * Colours for text and highlights in notes. They are saved as CSS variables (`var(--note-red)`),
 * so the same note looks right in light and dark mode, here and on the shared-note page.
 */
export type NoteColor = { name: string; text: string; bg: string }

export const NOTE_COLORS: NoteColor[] = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
].map((id) => ({
  name: id[0]!.toUpperCase() + id.slice(1),
  text: `var(--note-${id})`,
  bg: `var(--note-${id}-bg)`,
}))
