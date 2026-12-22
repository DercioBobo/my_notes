import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { dueReminders, nextReminderAt, pruneFired, type FiredMap } from '@/lib/reminders'
import { showNotification } from '@/lib/notify'
import { scopeRoute } from '@/lib/routes'
import { formatWhen } from '@/lib/when'
import { pushOnHere } from '@/lib/push'
import { nextAfterDue } from '@/lib/repeat'
import { setReminder, updateItem } from '@/db/repo'

/** "10 min" from a reminder: the notification buttons and the in-app message. */
export const SNOOZE_MS = 10 * 60 * 1000

/** With push on, a reminder older than this already came as a push while the app was closed. */
const PUSH_COVERS = 2 * 60 * 1000

const FIRED_KEY = 'my-notes:reminders-fired'

function readFired(): FiredMap {
  try {
    const v = JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as FiredMap) : {}
  } catch {
    return {}
  }
}

/**
 * Shows reminders when they are due: a system notification (if allowed) and a message in the
 * app. Runs in the main window only. Checks on a timer set for the next reminder, every minute
 * as a safety net, and whenever the data changes (e.g. a reminder synced from another device).
 */
export function useReminders() {
  const data = useDataStore()
  const ui = useUiStore()
  const router = useRouter()
  let timer: ReturnType<typeof setTimeout> | undefined
  let interval: ReturnType<typeof setInterval> | undefined

  function openItem(id: string, listId: string) {
    router.push(scopeRoute({ kind: 'list', id: listId }, id))
  }

  function check() {
    if (!data.ready) return
    const now = Date.now()
    let fired = readFired()
    const due = dueReminders(data.items, fired, now)
    let { alert } = due
    const { skip } = due
    if (pushOnHere()) {
      skip.push(...alert.filter((r) => now - r.at > PUSH_COVERS))
      alert = alert.filter((r) => now - r.at <= PUSH_COVERS)
    }
    for (const r of [...alert, ...skip]) fired[r.key] = r.at
    fired = pruneFired(fired, data.items)
    localStorage.setItem(FIRED_KEY, JSON.stringify(fired))

    // A repeating note moves on to its next date once it has rung (the server does the same
    // when the app is closed; both work out the same date). A repeating task waits to be ticked.
    for (const { item, step } of [...alert, ...skip]) {
      if (!step && item.kind === 'note' && item.repeat && item.remindAt !== null) {
        updateItem(item.id, { remindAt: nextAfterDue(item.repeat, item.remindAt, now) })
      }
    }

    for (const { key, item, at, step } of alert.slice(-3)) {
      const itemTitle = item.title || 'Untitled'
      // A checklist line: its own text, then the note it is in.
      const title = step ? step.text || 'Checklist line' : itemTitle
      const listId = data.effectiveListId(item)
      showNotification({
        title,
        body: step ? `Reminder · ${itemTitle}` : `Reminder · ${formatWhen(at, now)}`,
        tag: `reminder-${key}`,
        // The snooze buttons move the item's own reminder: not for a line.
        itemId: step ? undefined : item.id,
        url: `/list/${encodeURIComponent(listId)}/${encodeURIComponent(item.id)}`,
        onClick: () => openItem(item.id, listId),
      })
      ui.toast(
        step ? `Reminder: ${title} (${itemTitle})` : `Reminder: ${title}`,
        { label: 'Open', run: () => openItem(item.id, listId) },
        15_000,
        step ? undefined : { label: '10 min', run: () => snooze(item.id, Date.now() + SNOOZE_MS) },
      )
    }
    if (alert.length > 3) {
      ui.toast(`${alert.length - 3} more reminders are due`, {
        label: 'Show',
        run: () => router.push(scopeRoute({ kind: 'view', id: 'scheduled' })),
      })
    }
    schedule()
  }

  async function snooze(id: string, at: number) {
    await setReminder(id, at)
    ui.toast(`Snoozed until ${formatWhen(at)}`)
  }

  function schedule() {
    clearTimeout(timer)
    const next = nextReminderAt(data.items, Date.now())
    if (next === null) return
    // setTimeout can't wait longer than ~24 days; the minute check covers anything further.
    const wait = Math.min(next - Date.now() + 250, 2 ** 31 - 1)
    timer = setTimeout(check, Math.max(0, wait))
  }

  watch(() => [data.ready, data.items], check)

  onMounted(() => {
    interval = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    check()
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    clearInterval(interval)
    document.removeEventListener('visibilitychange', check)
  })
}
