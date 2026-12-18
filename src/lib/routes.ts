import type { RouteLocationNormalizedLoaded, RouteLocationRaw } from 'vue-router'
import { INBOX_ID, type Scope, type ViewId } from '@/db/types'

export function scopeRoute(scope: Scope, itemId?: string | null): RouteLocationRaw {
  const params: Record<string, string> = {}
  if (itemId) params.itemId = itemId
  return scope.kind === 'list'
    ? { name: 'list', params: { listId: scope.id, ...params } }
    : { name: 'view', params: { view: scope.id, ...params } }
}

export function scopeFromRoute(route: RouteLocationNormalizedLoaded): Scope {
  if (route.name === 'view') return { kind: 'view', id: String(route.params.view) as ViewId }
  return { kind: 'list', id: String(route.params.listId ?? INBOX_ID) }
}

export function itemIdFromRoute(route: RouteLocationNormalizedLoaded): string | null {
  const id = route.params.itemId
  return typeof id === 'string' && id ? id : null
}

export function sameScope(a: Scope, b: Scope): boolean {
  return a.kind === b.kind && a.id === b.id
}
