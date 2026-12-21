/** Copies text. Returns false when the browser does not allow it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers and http pages: copy from a hidden field.
    const active = document.activeElement as HTMLElement | null
    const el = document.createElement('textarea')
    el.value = text
    el.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'
    document.body.append(el)
    el.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    el.remove()
    active?.focus?.({ preventScroll: true })
    return ok
  }
}
