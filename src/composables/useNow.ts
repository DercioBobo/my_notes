import { ref, type Ref } from 'vue'

let now: Ref<number> | null = null

/** The current time, updated every 30 seconds (shared by the whole app). */
export function useNow(): Ref<number> {
  if (!now) {
    now = ref(Date.now())
    const r = now
    setInterval(() => (r.value = Date.now()), 30_000)
    document.addEventListener('visibilitychange', () => (r.value = Date.now()))
  }
  return now
}
