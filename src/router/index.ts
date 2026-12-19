import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { isTauri } from '@/lib/platform'
import { useAuthStore } from '@/stores/auth'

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
      path: '/view/:view(all|scheduled|pinned|notes|completed|trash)/:itemId?',
      name: 'view',
      component: () => import('@/views/MainView.vue'),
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
    { path: '/:pathMatch(.*)*', redirect: '/list/inbox' },
  ],
})

// With Supabase keys set, the app needs one sign-in per device. Afterwards it works offline.
router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.init()
  if (!auth.canUseApp && !to.meta.public) return { name: 'login' }
  if (to.name === 'login' && auth.session) return '/'
  return true
})

export default router
