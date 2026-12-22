/**
 * Share links. A link opens one item for anyone who has it: /shared#<token>.
 * The token sits after the "#", so it is never sent to the web server or written in its logs.
 * Guests read and save through two database functions (supabase/schema.sql) that check it.
 */
import type { JSONContent } from '@tiptap/vue-3'
import { supabase } from '@/sync/supabase'
import type { ItemKind } from '@/db/types'

const WEB_URL = 'https://dbnotes-app.vercel.app'

/** 192 random bits, safe in a URL. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

export function shareUrl(token: string): string {
  const { protocol, origin, hostname } = window.location
  // The desktop app's own address (tauri.localhost) means nothing to other people.
  const web = /^https?:$/.test(protocol) && hostname !== 'tauri.localhost'
  const base = web ? origin : import.meta.env.VITE_WEB_URL?.trim() || WEB_URL
  return `${base.replace(/\/+$/, '')}/shared#${token}`
}

export interface SharedNote {
  title: string
  body: JSONContent | null
  kind: ItemKind
  completed: boolean
  updatedAt: number
  canEdit: boolean
}

export type SaveResult =
  | { status: 'saved'; note: SharedNote }
  /** Someone else changed it since `base`: nothing was saved. */
  | { status: 'conflict'; note: SharedNote }
  /** The owner turned editing off. */
  | { status: 'denied' }
  /** The link was stopped, or the item was deleted. */
  | { status: 'gone' }

interface RawNote {
  title: string
  body: JSONContent | null
  kind: string
  completed: boolean
  updated_at: number
  can_edit: boolean
}

const fromRaw = (r: RawNote): SharedNote => ({
  title: r.title,
  body: r.body,
  kind: r.kind === 'note' ? 'note' : 'task',
  completed: r.completed,
  updatedAt: Number(r.updated_at),
  canEdit: r.can_edit,
})

/** Null: the link does not work (any more). Throws when the server can't be reached. */
export async function fetchShared(token: string): Promise<SharedNote | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('get_shared_note', { p_token: token })
  if (error) throw new Error(error.message)
  return data ? fromRaw(data as RawNote) : null
}

/** The note (with its pictures) is over the 20 MB a guest may save. */
export class NoteTooBig extends Error {
  constructor() {
    super('This note is too big to save (20 MB with its pictures). Remove a picture.')
  }
}

export async function saveShared(
  token: string,
  edit: { title: string; body: JSONContent | null; text: string },
  base: number,
): Promise<SaveResult> {
  if (!supabase) return { status: 'gone' }
  const { data, error } = await supabase.rpc('update_shared_note', {
    p_token: token,
    p_title: edit.title,
    p_body: edit.body,
    p_body_text: edit.text,
    p_base: base,
  })
  if (error)
    throw error.message.includes('NOTE_TOO_BIG') ? new NoteTooBig() : new Error(error.message)
  const r = data as { status: SaveResult['status']; note?: RawNote }
  return r.note
    ? { status: r.status as 'saved' | 'conflict', note: fromRaw(r.note) }
    : { status: r.status as 'denied' | 'gone' }
}
