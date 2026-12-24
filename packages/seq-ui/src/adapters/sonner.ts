import { toast } from 'vue-sonner'

import type { SeqUiAdapters } from './types'

/**
 * Уведомления через vue-sonner. Отдельная точка входа: ядро её не импортирует,
 * поэтому у хоста со своими уведомлениями vue-sonner не попадает в бандл.
 * Тостер (`<Toaster/>`) рендерит оболочка.
 */
export const sonnerNotify: SeqUiAdapters['notify'] = {
	success: (message) => toast.success(message),
	info: (message) => toast.info(message),
	warn: (message) => toast.warning(message),
	error: (message) => toast.error(message),
}
