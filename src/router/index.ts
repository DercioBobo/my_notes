import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { isTauri } from '@/lib/platform'
import { useAuthStore } from '@/stores/auth'
import { recovery } from '@/lib/recovery'

const router = createRouter({
  // The desktop app serves files from a custom protocol, so it uses hash URLs.
  history: isTauri ? createWebHashHistory() : createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/list/inbox' },
    {
      path: '/list/:listId/:itemId?',
      name: 'list',
      component: () => import('@/views/MainView.vue'),
    },
    {
      path: '/view/:view(today|all|scheduled|pinned|tasks|notes|completed|trash)/:itemId?',
      name: 'view',
      component: () => import('@/views/MainView.vue'),
    },
    {
      // ?d=2026-12-28 (the chosen day) &m=month|week
      path: '/calendar/:itemId?',
      name: 'calendar',
      component: () => import('@/views/CalendarView.vue'),
    },
    {
      // Share → My Notes (Android): see public/push-sw.js and the manifest's share_target.
      path: '/share',
      name: 'share',
      component: () => import('@/views/ShareReceiveView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { public: true },
    },
    {
      // Opened from the link in the password reset email.
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/views/ResetPasswordView.vue'),
      meta: { public: true },
    },
    {
      // A share link: /shared#<token>. Works without an account.
      path: '/shared',
      name: 'shared',
      component: () => import('@/views/SharedNoteView.vue'),
      meta: { public: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/list/inbox' },
  ],
})

// With Supabase keys set, the app needs one sign-in per device. Afterwards it works offline.
// A password reset link that landed anywhere (e.g. the home page) opens the reset page once.
let recoveryShown = false

router.beforeEach(async (to) => {
  if (recovery && !recoveryShown) {
    recoveryShown = true
    if (to.name !== 'reset-password') return { name: 'reset-password' }
  }
  const auth = useAuthStore()
  await auth.init()
  if (!auth.canUseApp && !to.meta.public) return { name: 'login' }
  if (to.name === 'login' && auth.session) return '/'
  return true
})

export default router
