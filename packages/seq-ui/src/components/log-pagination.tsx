import { RequestError } from '#seq-ui/components/request-error'
import { defineComponent, ref, watch, type ExtractPublicPropTypes, type VNodeChild } from 'vue'
import { ChevronLeft, ChevronRight, List, ListOrdered, LoaderCircle } from 'lucide-vue-next'
import { Button } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { pagePosition, parsePage, type ResultView } from '#seq-ui/helpers/log-pagination'

const props = {
  view: prop<ResultView>().required(),
  displayedPage: prop<number | null>().required(),
  pageSize: prop<number>().required(),
  totalPages: prop<number | null>().required(),
  isChangingPage: prop<boolean>().required(),
  pageError: prop<string>().optional(),
  setMode: prop<(mode: ResultView['mode']) => void>().required(),
  goToPage: prop<(page: number) => void>().required(),
  retry: prop<() => void>().required(),
}

export type LogPaginationProps = ExtractPublicPropTypes<typeof props>

type PageAction = 'mode' | 'previous' | 'next' | number

function buttonContent(label: VNodeChild) {
  return (
    <>
      <span class="inline-flex items-center gap-1.5 transition-opacity duration-150 group-aria-busy/page:opacity-0 motion-reduce:transition-none">
        {label}
      </span>
      <span aria-hidden="true" class="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-aria-busy/page:opacity-100 motion-reduce:transition-none">
        <LoaderCircle class="size-4 group-aria-busy/page:motion-safe:animate-spin" />
      </span>
    </>
  )
}

export const LogPagination = defineComponent({
  name: 'LogPagination',
  props,
  setup(props) {
    const input = ref('')
    const invalid = ref(false)
    const action = ref<PageAction>('mode')
    watch(() => props.isChangingPage, loading => {
      if (!loading) action.value = 'mode'
    })

    function pageButton(key: PageAction, click: () => void) {
      const busy = props.isChangingPage && action.value === key
      return {
        'aria-busy': busy,
        'aria-disabled': busy || undefined,
        whenClick: () => {
          if (busy) return
          action.value = key
          click()
        },
      }
    }

    watch(() => props.view, () => {
      input.value = ''
      invalid.value = false
    })

    function jump() {
      const page = parsePage(input.value)
      if (!page || !pagePosition(page, props.pageSize, props.totalPages)) {
        invalid.value = true
        return
      }
      invalid.value = false
      action.value = 'mode'
      props.goToPage(page)
    }

    function controls(page: number, last: number) {
      if (page > Math.max(1, last)) return (
        <div class="flex items-center gap-2">
          <span>Page {page} is outside the results.</span>
          <Button size="sm" variant="outline" class="group/page relative"
            {...pageButton('previous', () => props.goToPage(Math.max(1, last)))}>
            {buttonContent('Go to page ' + Math.max(1, last))}
          </Button>
        </div>
      )
      if (!last) return <span>0 pages</span>
      const start = Math.max(1, Math.min(page - 2, last - 4))
      const numbers = [1]
      for (let n = Math.max(2, start); n < Math.min(last, start + 5); n++) numbers.push(n)
      if (last > 1) numbers.push(last)
      return (
        <>
          <Button variant="ghost" size="sm" class="group/page relative" aria-label="Previous page" disabled={page === 1}
            {...pageButton('previous', () => props.goToPage(page - 1))}>{buttonContent(<ChevronLeft />)}</Button>
          {numbers.map((n, i) => [
            i && n - numbers[i - 1] > 1 ? <span aria-hidden="true">…</span> : null,
            <Button key={n} size="sm" variant={n === props.displayedPage ? 'secondary' : 'ghost'}
              class="group/page relative"
              disabled={!pagePosition(n, props.pageSize, last)}
              aria-label={'Page ' + n} aria-current={n === props.displayedPage ? 'page' : undefined}
              {...pageButton(n, () => props.goToPage(n))}>{buttonContent(n)}</Button>,
          ])}
          <Button variant="ghost" size="sm" class="group/page relative" aria-label="Next page" disabled={page === last || !pagePosition(page + 1, props.pageSize, last)}
            {...pageButton('next', () => props.goToPage(page + 1))}>{buttonContent(<ChevronRight />)}</Button>
          <form class="flex items-center gap-2" onSubmit={event => { event.preventDefault(); jump() }}>
            <input aria-label="Go to page" inputmode="numeric" placeholder="Page" value={input.value}
              aria-invalid={invalid.value} class="h-8 w-20 rounded-md border bg-background px-2"
              onInput={event => { input.value = (event.target as HTMLInputElement).value; invalid.value = false }} />
            <span class="text-muted-foreground">of {last}</span>
            {invalid.value && <span role="alert">Enter a valid page between 1 and {last}.</span>}
          </form>
        </>
      )
    }

    return () => {
      const requested = props.view.mode === 'pages' ? props.view.page : null
      // Keep the current controls in place until the new rows arrive.
      const page = props.isChangingPage ? props.displayedPage : requested
      const target = requested ? 'page ' + requested : 'scrolling results'
      const shown = props.displayedPage ? 'page ' + props.displayedPage : 'scrolling results'
      return (
        <nav aria-label="Log pagination" class="flex flex-wrap items-center gap-1 text-sm">
          <Button variant="outline" size="sm" class="group/page relative"
            {...pageButton('mode', () => props.setMode(page ? 'scroll' : 'pages'))}>
            {buttonContent(<>
              {page ? <List /> : <ListOrdered />}
              {page ? 'Use scrolling' : 'Use pages'}
            </>)}
          </Button>
          {page && (props.totalPages === null
            ? <span class="px-2">Page {page}</span>
            : controls(page, props.totalPages))}
          {props.isChangingPage && <span role="status" class="sr-only">Loading {target}.</span>}
          {props.pageError && (
            <RequestError message={`Could not load ${target}. Showing ${shown}. ${props.pageError}`}>
              <Button variant="secondary" size="sm" whenClick={props.retry}>Retry</Button>
            </RequestError>
          )}
        </nav>
      )
    }
  },
})
