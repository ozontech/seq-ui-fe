import type { Router, RouteLocationRaw, RouteRecordRaw } from 'vue-router'

export const SEQ_UI_ROUTES = {
	search: 'seq-ui-search',
	admin: 'seq-ui-admin',
	log: 'seq-ui-log',
	errorGroups: 'seq-ui-error-groups-index',
	errorGroupsTop: 'seq-ui-error-groups-top',
	errorGroupsDiff: 'seq-ui-error-groups-diff',
	errorGroup: 'seq-ui-error-groups-details',
	delayedRequests: 'seq-ui-delayed-requests-index',
	delayedRequest: 'seq-ui-delayed-requests-details',
} as const

let router: Router | null = null

/** Роутер хоста. В Nuxt его регистрирует плагин слоя, в standalone — main.ts */
export const registerSeqUiRouter = (value: Router) => {
	router = value
}

export const getSeqUiRouter = (): Router => {
	if (!router) {
		throw new Error('[seq-ui] router is not registered, call registerSeqUiRouter(router)')
	}
	return router
}

/** Абсолютная ссылка на страницу seq-ui с учётом basePath и base URL приложения */
export const resolveSeqUiUrl = (to: RouteLocationRaw, router = getSeqUiRouter()) => {
	// A hash history href starts with # and is relative to the host page.
	return new URL(router.resolve(to).href, window.location.href).toString()
}

const joinPath = (base: string, path: string) => `/${[base, path].join('/').split('/').filter(Boolean).join('/')}`

/** Роуты для приложений без Nuxt. В Nuxt страницы регистрирует модуль слоя */
export const createSeqUiRoutes = (basePath = '/'): RouteRecordRaw[] => [
	{
		path: joinPath(basePath, '/'),
		name: SEQ_UI_ROUTES.search,
		component: () => import('./pages/index'),
	},
	{
		path: joinPath(basePath, 'logs/:id'),
		name: SEQ_UI_ROUTES.log,
		component: () => import('./pages/log'),
	},
	{
		path: joinPath(basePath, 'error-groups'),
		name: SEQ_UI_ROUTES.errorGroups,
		component: () => import('./pages/error-groups/index'),
	},
	{
		path: joinPath(basePath, 'error-groups/top'),
		name: SEQ_UI_ROUTES.errorGroupsTop,
		component: () => import('./pages/error-groups/top'),
	},
	{
		path: joinPath(basePath, 'error-groups/diff'),
		name: SEQ_UI_ROUTES.errorGroupsDiff,
		component: () => import('./pages/error-groups/diff'),
	},
	{
		path: joinPath(basePath, 'error-groups/:id'),
		name: SEQ_UI_ROUTES.errorGroup,
		component: () => import('./pages/error-groups/details'),
	},
	{
		path: joinPath(basePath, 'admin'),
		name: SEQ_UI_ROUTES.admin,
		component: () => import('./pages/mass-export/index'),
	},
	{
		path: joinPath(basePath, 'delayed-requests'),
		name: SEQ_UI_ROUTES.delayedRequests,
		component: () => import('./pages/delayed-requests/index-page'),
	},
	{
		path: joinPath(basePath, 'delayed-requests/:id'),
		name: SEQ_UI_ROUTES.delayedRequest,
		component: () => import('./pages/delayed-requests/details-page'),
	},
]
