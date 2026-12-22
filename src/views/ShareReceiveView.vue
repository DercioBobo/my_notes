<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { addSharedItem } from '@/db/repo'
import { noteFromShared } from '@/lib/sharedContent'
import { shrinkImage } from '@/lib/noteImage'
import { scopeRoute } from '@/lib/routes'
import { useUiStore } from '@/stores/ui'
import { INBOX_ID } from '@/db/types'

/**
 * "Share → My Notes" lands here (Android, the installed app): the service worker kept what was
 * shared (public/push-sw.js); this saves it as a note in the Inbox and opens it.
 */
const router = useRouter()
const ui = useUiStore()
const failed = ref(false)

interface Pending {
  title?: string
  text?: string
  url?: string
  files?: Blob[]
}

function takePending(): Promise<Pending | null> {
  return new Promise((resolve) => {
    const open = indexedDB.open('my-notes-share', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('shared')
    open.onerror = () => resolve(null)
    open.onsuccess = () => {
      const tx = open.result.transaction('shared', 'readwrite')
      const store = tx.objectStore('shared')
      const get = store.get('pending')
      get.onsuccess = () => store.delete('pending')
      tx.oncomplete = () => resolve((get.result as Pending | undefined) ?? null)
      tx.onerror = () => resolve(null)
    }
  })
}

onMounted(async () => {
  try {
    // Opened as a plain link (GET share): the fields are in the address.
    const q = new URLSearchParams(location.search)
    const pending = (await takePending()) ?? {
      title: q.get('title') ?? '',
      text: q.get('text') ?? '',
      url: q.get('url') ?? '',
    }
    const images: string[] = []
    let skipped = 0
    for (const f of pending.files ?? []) {
      try {
        images.push(await shrinkImage(f))
      } catch {
        skipped++
      }
    }
    const note = noteFromShared(
      { title: pending.title ?? '', text: pending.text ?? '', url: pending.url ?? '' },
      images,
    )
    if (!note.title && !note.body) throw new Error('Nothing was shared')
    const item = await addSharedItem(note)
    await router.replace(scopeRoute({ kind: 'list', id: INBOX_ID }, item.id))
    ui.toast(skipped ? `Saved to Inbox (${skipped} file(s) were not pictures)` : 'Saved to Inbox')
  } catch (e) {
    console.warn('My Notes: share failed', e)
    failed.value = true
  }
})
</script>

<template>
  <div class="flex h-full items-center justify-center p-8 text-center text-muted">
    <p v-if="failed">
      Nothing could be saved from what was shared.
      <RouterLink to="/" class="text-accent">Go to the Inbox</RouterLink>
    </p>
    <p v-else>Saving…</p>
  </div>
</template>
