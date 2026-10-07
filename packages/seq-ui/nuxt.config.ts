import { fileURLToPath } from 'node:url'

// Слой seq-ui. Подключается хостом через `extends`, настраивается ключом `seqUi` в nuxt.config хоста.
// Код лежит в src/: Nuxt его не сканирует, страницы, плагин и алиасы регистрирует модуль явно.
export default defineNuxtConfig({
	modules: [fileURLToPath(new URL('./modules/seq-ui', import.meta.url))],
})
