import { createRouter, createWebHistory } from 'vue-router'

import { createSeqUiRoutes } from '#seq-ui/routes'
import { NotFound } from '#seq-ui/components/not-found'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    ...createSeqUiRoutes('/'),
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: NotFound,
    },
  ],
})

export default router
