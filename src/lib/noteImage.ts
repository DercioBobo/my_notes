/**
 * Pictures in notes. They are saved inside the note (as a data URL), so they work offline and
 * sync with the note. To keep notes small they are shrunk first: at most 1600 px wide or high.
 */
import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

const MAX_SIDE = 1600
const MAX_INPUT = 25 * 1024 * 1024 // 25 MB
const KEEP_AS_IS = 400 * 1024 // a small GIF/SVG stays as it is (keeps animation)

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Not an image'))
    img.src = src
  })

/** Turns a picked or pasted file into a small data URL. */
export async function shrinkImage(file: Blob): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Not an image')
  if (file.size > MAX_INPUT) throw new Error('Image too big')
  const original = await readAsDataUrl(file)
  if ((file.type === 'image/gif' || file.type === 'image/svg+xml') && file.size <= KEEP_AS_IS)
    return original

  const img = await loadImage(original)
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return original
  ctx.drawImage(img, 0, 0, w, h)
  let out = canvas.toDataURL('image/webp', 0.82)
  // Older Safari cannot write WebP and gives a PNG instead: JPEG is much smaller then.
  if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.85)
  return out.length < original.length ? out : original
}

/** Opens the system file picker for one or more pictures. */
export function pickImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = true
    input.addEventListener('change', () => resolve([...(input.files ?? [])]))
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
}

/** Adds pictures at `pos` (or where the cursor is). Returns false if one could not be read. */
export async function insertImages(editor: Editor, files: File[], pos?: number): Promise<boolean> {
  let ok = true
  for (const file of files) {
    try {
      const src = await shrinkImage(file)
      if (editor.isDestroyed) return ok
      const at = pos ?? editor.state.selection.to
      editor
        .chain()
        .focus()
        .insertContentAt(Math.min(at, editor.state.doc.content.size), {
          type: 'image',
          attrs: { src, alt: file.name.replace(/\.[^.]+$/, '') },
        })
        .run()
      pos = undefined
    } catch (e) {
      console.error(e)
      ok = false
    }
  }
  return ok
}

const imagesIn = (list: DataTransfer | null) =>
  [...(list?.files ?? [])].filter((f) => f.type.startsWith('image/'))

/** Pasting or dropping a picture puts it in the note. */
export const ImageDrop = Extension.create<{ onError: () => void }>({
  name: 'imageDrop',
  addOptions: () => ({ onError: () => {} }),
  addProseMirrorPlugins() {
    const { editor } = this
    const report = (ok: boolean) => ok || this.options.onError()
    return [
      new Plugin({
        key: new PluginKey('imageDrop'),
        props: {
          handlePaste(_view, event) {
            const files = imagesIn(event.clipboardData)
            if (!files.length || !editor.isEditable) return false
            event.preventDefault()
            insertImages(editor, files).then(report)
            return true
          },
          handleDrop(view, event) {
            const files = imagesIn(event.dataTransfer)
            if (!files.length || !editor.isEditable) return false
            event.preventDefault()
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
            insertImages(editor, files, at).then(report)
            return true
          },
        },
      }),
    ]
  },
})
