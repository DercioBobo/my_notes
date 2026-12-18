import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'my-notes:theme'

function readTheme(): Theme {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

/** Applies the theme to <html>. Also used before the app mounts to avoid a flash. */
export function applyTheme(theme: Theme = readTheme()) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
}

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<Theme>(readTheme())

  watch(theme, (t) => {
    localStorage.setItem(KEY, t)
    applyTheme(t)
  })

  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => applyTheme(theme.value))

  return { theme }
})
