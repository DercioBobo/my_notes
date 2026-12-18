import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { isTauri } from '@/lib/platform'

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
      path: '/view/:view(all|pinned|completed|trash)/:itemId?',
      name: 'view',
      component: () => import('@/views/MainView.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/list/inbox' },
  ],
})

export default router
