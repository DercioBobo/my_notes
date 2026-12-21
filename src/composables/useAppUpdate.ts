import { onBeforeUnmount, onMounted, watch } from 'vue'
import { canUpdate, checkForUpdate, installAndRestart, updateState } from '@/lib/appUpdate'
import { useUiStore } from '@/stores/ui'

const FIRST_CHECK_MS = 15_000
const EVERY_MS = 6 * 60 * 60 * 1000

/** Desktop app: checks for updates on start and every 6 hours, then offers a restart. */
export function useAppUpdate() {
  if (!canUpdate) return
  const ui = useUiStore()
  let first: ReturnType<typeof setTimeout> | undefined
  let every: ReturnType<typeof setInterval> | undefined

  onMounted(() => {
    first = setTimeout(checkForUpdate, FIRST_CHECK_MS)
    every = setInterval(checkForUpdate, EVERY_MS)
  })
  onBeforeUnmount(() => {
    clearTimeout(first)
    clearInterval(every)
  })

  watch(
    () => updateState.value.kind,
    (kind) => {
      const s = updateState.value
      if (kind === 'ready' && s.kind === 'ready') {
        ui.toast(
          `My Notes ${s.version} is ready`,
          { label: 'Restart', run: () => installAndRestart() },
          60_000,
        )
      }
    },
  )
}
