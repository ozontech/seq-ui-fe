import Axios from 'axios'
import { ref, shallowRef } from 'vue'

import type { SeqUiAdapters } from './types'

export type * from './types'

const STORAGE_PREFIX = 'seq-ui:'

// Дефолты без внешних зависимостей: всё, что тянет библиотеки (тосты и т.п.), подключает хост
const createDefaults = (): SeqUiAdapters => ({
	config: {
		apiUrl: '',
	},
	http: (Service, baseURL) => new Service(Axios.create({
		timeout: 59000,
		baseURL,
	})),
	auth: {
		user: ref(null),
	},
	notify: {
		success: (message) => console.info(message),
		info: (message) => console.info(message),
		warn: (message) => console.warn(message),
		error: (message) => console.error(message),
	},
	logger: console,
	storage: {
		get: (key) => {
			try {
				return localStorage.getItem(STORAGE_PREFIX + key)
			} catch {
				return null
			}
		},
		set: (key, value) => {
			try {
				localStorage.setItem(STORAGE_PREFIX + key, value)
			} catch {
				// хранилище недоступно (приватный режим и т.п.) — настройки просто не сохраняются
			}
		},
	},
})

const adapters = shallowRef(createDefaults())
let version = 0

/**
 * Переопределяет контракты целиком: `configureSeqUi({ notify: {...} })` заменяет весь `notify`.
 * Можно вызывать несколько раз — например, слой задаёт `config`, а плагин хоста потом `auth` и `notify`.
 */
export const configureSeqUi = (overrides: Partial<SeqUiAdapters>) => {
	version++
	adapters.value = {
		...adapters.value,
		...overrides,
	}
}

/** Типизирует объект адаптеров в коде хоста */
export const defineSeqUiAdapters = (overrides: Partial<SeqUiAdapters>) => overrides

/** Читать в момент использования, а не при импорте модуля: хост может переопределить адаптеры позже */
export const useSeqUi = (): SeqUiAdapters => adapters.value

export const getSeqUiAdaptersVersion = () => version
