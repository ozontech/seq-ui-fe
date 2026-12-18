import { h } from 'vue'
import DefaultPagination from '#seq-ui/slots/LogPagination'
import type { LogPaginationProps } from '#seq-ui-slots'

export default (props: LogPaginationProps) => h('div', { 'data-host-pagination': props.view.mode }, [
  h(DefaultPagination, props),
])
