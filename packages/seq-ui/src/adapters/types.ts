import type { AxiosInstance } from 'axios'
import type { Ref } from 'vue'

export type ApiConstructor<T> = new (axios: AxiosInstance) => T

export type SeqUiUser = {
	name: string
	avatarUrl?: string
}

export type NotifyFn = (message: string) => void

/**
 * Контракты, через которые seq-ui общается с платформой.
 * Хост переопределяет любой контракт целиком через `configureSeqUi`.
 */
export interface SeqUiAdapters {
	config: {
		/** Адрес бэкенда seq-ui */
		apiUrl: string
	}
	/** Создаёт API-сервис. Сигнатура совпадает с `createApi(Api, baseURL)` платформенного бойлерплейта */
	http: <T>(Service: ApiConstructor<T>, baseURL: string) => T
	auth: {
		user: Ref<SeqUiUser | null>
		canManageMassExport?: Readonly<Ref<boolean>>
	}
	notify: Record<'success' | 'info' | 'warn' | 'error', NotifyFn>
	logger: Pick<Console, 'error' | 'warn' | 'info'>
	storage: {
		get: (key: string) => string | null
		set: (key: string, value: string) => void
	}
}
