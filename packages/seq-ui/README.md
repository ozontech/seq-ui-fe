# @ozontech/seq-ui

seq-ui как Nuxt-слой: страницы поиска и лога, компоненты и контракты, через которые seq-ui общается с платформой.
Standalone-сборка (`apps/standalone`) использует то же ядро без Nuxt.

## Подключение

```ts
// nuxt.config.ts хоста
export default defineNuxtConfig({
  extends: ['@ozontech/seq-ui'],
  seqUi: {
    basePath: '/seq',                 // страницы: /seq и /seq/logs/:id
    layout: 'default',                // layout хоста
    apiUrl: 'https://seq-ui.example', // или runtimeConfig.public.seqUi.apiUrl, или адаптер config
    ui: '~/seq-ui/kit',               // свой UI-кит (необязательно)
    slots: { LogFieldValue: '~/seq-ui/log-field-value' }, // свои слоты (необязательно)
    css: true,                        // подключить dist/seq-ui.css
    preflight: false,                 // сброс стилей Tailwind: только для хостов без своей дизайн-системы
  },
})
```

## Сервисы (адаптеры)

Контракты описаны в `src/adapters/types.ts`. Хост переопределяет любой контракт целиком в своём плагине:

```ts
// plugins/seq-ui.ts хоста
import { configureSeqUi } from '#seq-ui/adapters'

export default defineNuxtPlugin(() => {
  configureSeqUi({
    config: { apiUrl: '...' },
    http: (Service, baseURL) => new Service(createAxiosWithAuth(baseURL)),
    auth: { user: computed(() => ({ name: '...' })) },
    notify: { success, info, warn, error },
    logger: { error, warn, info },
    storage: { get, set },
  })
})
```

Плагин слоя выполняется раньше плагинов хоста, поэтому переопределения хоста применяются последними.
Дефолты ядра без внешних зависимостей: console, localStorage с префиксом `seq-ui:`, анонимный пользователь.
Уведомления через vue-sonner — `#seq-ui/adapters/sonner`.

## UI-кит и слоты

- Ядро импортирует компоненты только из `#seq-ui-kit`. Опция `ui` направляет алиас на модуль хоста.
  Чтобы заменить отдельные компоненты, реэкспортируйте дефолтный кит и перекройте нужные:

  ```ts
  export * from '#seq-ui/ui'
  export { Button } from './button'
  ```

- Слоты — заменяемые фичи целиком. Контракты пропсов — в `src/slots/types.ts`, список и дефолты — в `src/slots/defaults.ts`:

  | Слот | Что это |
  |---|---|
  | `SearchControls` | строка поиска: запрос, интервал, кнопка поиска, «добавить виджет» |
  | `HistogramWidget` | виджет гистограммы |
  | `AggregationWidget` | виджет одной агрегации |
  | `AggregationDrawer` | форма создания агрегации |
  | `LogTable` | таблица сообщений |
  | `LogView` | карточка лога (в таблице и на странице лога) |
  | `LogFieldValue` | значение поля лога |
  | `NotFound` | лог не найден |

  Слот хоста может использовать логику ядра: компоненты (`#seq-ui/components/...`, например `ExpressionInput` с `bare`),
  сторы, хелперы и `useLogActions` (пермалинк, копирование JSON, соседние сообщения).

## Публичный интерфейс поиска

После подключения слоя импортируйте контроллер, функции маршрутизации и типы из `#seq-ui/composables/search`. Готовый макет доступен как `MessagesLayout` из `#seq-ui/components/layout/messages`. Для своей страницы достаточно создать один контроллер в `setup` и передать его макету.

```vue
<script setup lang="ts">
import { useLogSearch, useSearchMetadata, useSearchRoute, type SearchSpec } from '#seq-ui/composables/search'
import { MessagesLayout } from '#seq-ui/components/layout/messages'

useSearchMetadata()
const search = useLogSearch({ navigation: useSearchRoute(), columnStorageKey: 'columns' })
const preset: SearchSpec = { expression: 'message:"error"', range: { from: 900, to: 0 } }
</script>

<template>
  <div class="seq-ui">
    <button @click="search.submitSpec(preset)">Last 15 minutes</button>
    <MessagesLayout :search="search" />
  </div>
</template>
```

Вызовите `useSearchMetadata()` один раз на странице для загрузки полей, закреплённых полей, настроек и лимитов. Он возвращает `isLoading` и `error`. Для нескольких блоков с одним источником справочники и профиль общие. Для готовой страницы слоя всё это уже сделано. При замене слота берите его параметры из props, иначе второй контроллер может повторить запрос.

### Контракт одного блока

`useLogSearch(options?: LogSearchOptions)` возвращает `LogSearch`. Реактивные значения читаются через `.value`. Для изменений вызывайте команды контроллера. Состояние исполнения, клиент запроса и механизмы отмены остаются внутри экземпляра.

| Область | Чтение и команды |
|---|---|
| Редактор | `draft`, `setQuery(text)` и `editQuery({ type, key, value })`. Для `type` допустимы `'add'` и `'exclude'`. Передавайте имя поля из справочника и исходное значение. Ввод изменяет только черновик |
| Запуск | `submitSearch(text?)` принимает текст из слота или текущий черновик. `submitSpec(spec)` применяет готовое выражение и интервал за один запуск. `interval.setInterval(from, to)` готовит первый запуск, после него применяет черновик |
| Параметры | `applied` содержит последний принятый `SearchSpec` или `null`. В `TimeRange` обе границы задаются секундами назад либо обе строками ISO. Для относительного интервала повторный запуск заново определяет время |
| Выполнение | `run` содержит неизменяемый `SearchRun` или `null`. Используйте `run.value.requestQuery`, `from` и `to` для действий над видимой выборкой. Идентификатор запуска уникален внутри экземпляра. Пока источник недоступен, проверяйте `waitingForContext` |
| Строки | `results.phase` принимает `idle`, `loading`, `ready`, `empty` или `error`. Доступны `data`, `total`, `warning`, `error`, `loadMoreError`, `isLoading`, `isLoadingMore`, `hasMore`, `timeDirection`. Команды — `setTimeDirection(order)`, `loadMore()`, `retry()`. Предупреждение может сопровождать данные |
| Колонки | `columns.selected`, `set(names)`, `toggle(name)`, `moveToStart(name)` управляют дополнительными полями. По умолчанию выбор локален. Для сохранения передайте свой `columnStorageKey` в адаптер хранилища через опции контроллера. Основная страница использует `columns` |
| Виджеты | `widgets` содержит только конфигурацию. `histogram.changeVisibility(visible)` и `histogram.fetchHistogram()` управляют гистограммой. Для агрегаций используйте `aggregations.widgets`, `setAggregations(list)`, `refresh(id)` и `move(id, delta)`. ID агрегации локален. При сохранении копируйте только конфигурацию |
| Представление | `keywords`, `pinned` и `functions` доступны своему макету. Готовые секции и типы props доступны через `#seq-ui-slots`. Исходное представление для декоратора импортируйте напрямую из `#seq-ui/slots/SearchControls` или соответствующего файла слота |

### Навигация и контекст

- Без `navigation` контроллер не читает и не пишет URL. Создавайте такой экземпляр в каждом компоненте блока с постоянным Vue-ключом. При размонтировании компонент отменяет свои запросы. Для программного создания в `effectScope` вызовите `scope.stop()` при удалении блока.
- `useSearchRoute()` подключает Vue Router. Стартовый экран соответствует отсутствию выражения. Ссылка `?q=` запускает пустой запрос. Старые ссылки с гистограммой или валидной агрегацией тоже запускают поиск. Изменённый поиск использует push, повтор выполняется на месте, изменения виджетов используют replace.
- Для другого формата параметров передайте `SearchCodec` в `useSearchRoute(codec)`. Примером служит `standaloneCodec`. Для управления навигацией из хоста передайте `SearchNavigation`. Его `current` возвращает подтверждённый `SearchLocation` или `undefined` вне страницы. Методы `push(spec, widgets)` и `replaceWidgets(widgets)` должны отражать успешный переход в `current`. Для нескольких блоков единый адаптер страницы распределяет параметры по ID. Два контроллера с одним набором URL-ключей будут читать один поиск.
- `getClient()` вызывается на каждый запуск и возвращает `SearchClient` с методами `fetchMessages`, `fetchHistogram` и `fetchAggregationsChunk`. При смене источника передавайте реактивный `contextKey`. Значение `null` останавливает выполнение до готовности клиента. Новый ключ перезапускает применённый поиск. Не включайте токены в ключ. Адаптеры приложения остаются общими. Отдельный клиент блока сам по себе не изолирует справочники разных источников.
- Для детерминированных тестов передайте `now: () => timestampMs`. Момент вычисляется один раз на запуск.

Внутренние файлы исполнения, старые импорты поиска через реестр, типы черновой реализации дашборда и вспомогательные функции маршрута не входят в контракт. Для загрузки одного события отдельно доступен `useLogById` из `#seq-ui/composables/use-log-by-id`.

## Стили

- `dist/seq-ui.css` собирается заранее (`npm run build:css`, в разработке `npm run dev:css`), хосту Tailwind не нужен.
- Цвета, шрифт и зазор между блоками страницы (`--seq-page-gap`) берутся из переменных `--seq-*`. Их значения по умолчанию лежат в слое `seq-ui-defaults`,
  который модуль объявляет раньше CSS хоста: хост переопределяет токены обычным CSS (`:root { --seq-font-sans: ... }`).
- Корень страниц помечен классом `.seq-ui`, сброс нативных кнопок и полей действует только внутри него и в порталах reka-ui/vaul.

## Локальная разработка с хостом

```bash
# в seq-ui-fe
npm install
npm run dev:css

# в хосте: nuxt.config.ts → extends: [process.env.SEQ_UI_LAYER || '@ozontech/seq-ui']
SEQ_UI_LAYER=/path/to/seq-ui-fe/packages/seq-ui npm run dev
```

Модуль сам добавляет `vite.resolve.dedupe` для vue/vue-router/pinia и разрешает Vite читать файлы из `seq-ui-fe`.
Ограничение режима: `tsc` хоста видит типы vue/axios из двух `node_modules`, поэтому возможны ложные ошибки несовместимости типов.
При установке слоя пакетом их нет.
