// Reads a password reset link's result from the URL before anything else changes the URL.
import './lib/recovery'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { applyTheme } from './stores/settings'
import { useUiStore } from './stores/ui'
import { isTauri } from './lib/platform'

applyTheme()

async function boot() {
  const pinia = createPinia()

  // The desktop app has a second, small window for quick capture (Ctrl+Shift+Space).
  if (isTauri) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    if (getCurrentWindow().label === 'capture') {
      const { default: CaptureWindow } = await import('./views/CaptureWindow.vue')
      createApp(CaptureWindow).use(pinia).mount('#app')
      return
    }
  }

  const app = createApp(App)
  app.use(pinia)
  app.use(router)
  app.mount('#app')

  // Offline support for the web version (the desktop app does not need a service worker).
  if (!isTauri && import.meta.env.PROD && 'serviceWorker' in navigator) {
    const { registerSW } = await import('virtual:pwa-register')
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        useUiStore(pinia).toast(
          'A new version of My Notes is ready',
          { label: 'Reload', run: () => updateSW(true) },
          30_000,
        )
      },
    })
  }
}

boot()
