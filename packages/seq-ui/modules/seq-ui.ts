import { existsSync } from 'node:fs'
import {
	addPlugin,
	addTemplate,
	createResolver,
	defineNuxtModule,
	extendPages,
	hasNuxtModule,
	installModule,
	resolveAlias,
	useLogger,
} from '@nuxt/kit'

import { SEQ_UI_ROUTES } from '../src/routes'

import { SLOT_NAMES, type SlotName } from '../src/slots/defaults'

export interface ModuleOptions {
	/** Путь, под которым живут страницы seq-ui: `/` в standalone, например `/seq` в хосте */
	basePath: string
	/** Layout хоста для страниц seq-ui */
	layout: string | false
	/** Адрес бэкенда по умолчанию. Хост может переопределить его адаптером `config` */
	apiUrl: string
	/** Свой UI-кит вместо встроенного (путь к модулю с теми же экспортами, что src/ui) */
	ui?: string
	/** Свои реализации слотов */
	slots?: Partial<Record<SlotName, string>>
	/** Подключить собранный CSS слоя (dist/seq-ui.css). Выключить, если хост сам собирает Tailwind по исходникам слоя */
	css: boolean
	/** Подключить сброс стилей Tailwind. По умолчанию выключен, чтобы не трогать стили хоста */
	preflight: boolean
}

declare module '@nuxt/schema' {
	interface NuxtConfig {
		seqUi?: Partial<ModuleOptions>
	}
	interface PublicRuntimeConfig {
		seqUi: {
			apiUrl: string
		}
	}
}

const joinPath = (base: string, path: string) => `/${[base, path].join('/').split('/').filter(Boolean).join('/')}`

export default defineNuxtModule<ModuleOptions>({
	meta: {
		name: 'seq-ui',
		configKey: 'seqUi',
	},
	defaults: {
		basePath: '/',
		layout: 'default',
		apiUrl: '',
		css: true,
		preflight: false,
	},
	async setup(options, nuxt) {
		const logger = useLogger('seq-ui')
		const { resolve } = createResolver(import.meta.url)
		const resolveHostPath = (path: string) => resolveAlias(path, nuxt.options.alias)

		if (!hasNuxtModule('@pinia/nuxt')) {
			await installModule('@pinia/nuxt')
		}

		// Алиасы: ядро, заменяемый UI-кит и слоты
		nuxt.options.alias['#seq-ui'] = resolve('../src')
		nuxt.options.alias['#seq-ui-kit'] = options.ui ? resolveHostPath(options.ui) : resolve('../src/ui')

		// Отдельный модуль на слот: компоненты ядра могут использовать другие слоты без цикла через общий индекс.
		const slotsDir = 'seq-ui/slots'
		for (const name of SLOT_NAMES) {
			const custom = options.slots?.[name]
			const source = custom ? resolveHostPath(custom) : resolve(`../src/slots/${name}`)
			addTemplate({
				filename: `${slotsDir}/${name}.ts`,
				write: true,
				getContents: () => `export { default } from ${JSON.stringify(source)}\n`,
			})
		}
		addTemplate({
			filename: `${slotsDir}/index.ts`,
			write: true,
			getContents: () => [
				...SLOT_NAMES.map((name) => `export { default as ${name} } from './${name}'`),
				`export type * from ${JSON.stringify(resolve('../src/slots/types'))}`,
			].join('\n'),
		})
		nuxt.options.alias['#seq-ui-slots'] = resolve(nuxt.options.buildDir, slotsDir)
		nuxt.hook('prepare:types', ({ tsConfig }) => {
			tsConfig.compilerOptions ||= {}
			tsConfig.compilerOptions.paths ||= {}
			tsConfig.compilerOptions.paths['#seq-ui-slots/*'] = [`./${slotsDir}/*`]
		})

		// runtimeConfig хоста (и NUXT_PUBLIC_SEQ_UI_API_URL) приоритетнее опции модуля
		nuxt.options.runtimeConfig.public.seqUi = {
			apiUrl: nuxt.options.runtimeConfig.public.seqUi?.apiUrl || options.apiUrl,
		}

		addPlugin(resolve('../src/nuxt/plugin'))

		const meta = options.layout === false ? { layout: false as const } : { layout: options.layout }
		extendPages((pages) => {
			pages.push(
				{
					name: SEQ_UI_ROUTES.search,
					path: joinPath(options.basePath, '/'),
					file: resolve('../src/pages/index.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.log,
					path: joinPath(options.basePath, 'logs/:id'),
					file: resolve('../src/pages/log/index.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.errorGroups,
					path: joinPath(options.basePath, 'error-groups'),
					file: resolve('../src/pages/error-groups/index.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.errorGroupsTop,
					path: joinPath(options.basePath, 'error-groups/top'),
					file: resolve('../src/pages/error-groups/top.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.errorGroupsDiff,
					path: joinPath(options.basePath, 'error-groups/diff'),
					file: resolve('../src/pages/error-groups/diff.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.errorGroup,
					path: joinPath(options.basePath, 'error-groups/:id'),
					file: resolve('../src/pages/error-groups/details.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.admin,
					path: joinPath(options.basePath, 'admin'),
					file: resolve('../src/pages/mass-export/index.tsx'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.delayedRequests,
					path: joinPath(options.basePath, 'delayed-requests'),
					file: resolve('../src/pages/delayed-requests/index-page.ts'),
					meta,
				},
				{
					name: SEQ_UI_ROUTES.delayedRequest,
					path: joinPath(options.basePath, 'delayed-requests/:id'),
					file: resolve('../src/pages/delayed-requests/details-page.ts'),
					meta,
				},
			)
		})

		// CodeMirror, chart.js и localStorage не рассчитаны на SSR
		if (nuxt.options.ssr) {
			nuxt.options.routeRules = {
				...nuxt.options.routeRules,
				[joinPath(options.basePath, '**')]: { ssr: false },
			}
		}

		// Объявление слоя seq-ui-defaults раньше CSS хоста: токены и сброс seq-ui слабее любых стилей хоста
		nuxt.options.css.unshift(resolve('../src/assets/layers.css'))

		if (options.preflight) {
			nuxt.options.css.push(resolve('../dist/preflight.css'))
		}
		if (options.css) {
			const css = resolve('../dist/seq-ui.css')
			if (!existsSync(css)) {
				logger.warn('dist/seq-ui.css не найден — выполните `npm run build:css` (или `dev:css`) в seq-ui')
			}
			nuxt.options.css.push(css)
		}

		nuxt.hook('vite:extendConfig', (config) => {
			config.resolve ||= {}
			// Слой, подключённый по локальному пути, лежит рядом со своим node_modules.
			// Без dedupe Vue/роутер/Pinia загрузятся второй копией и приложение сломается.
			const dedupe = new Set([...(config.resolve.dedupe ?? []), 'vue', 'vue-router', 'pinia'])
			config.resolve.dedupe = [...dedupe]

			config.server ||= {}
			config.server.fs ||= {}
			config.server.fs.allow = [...(config.server.fs.allow ?? []), resolve('../../..')]
		})
	},
})
