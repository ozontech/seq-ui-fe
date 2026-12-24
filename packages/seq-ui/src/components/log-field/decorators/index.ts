import type { VNode } from 'vue'
import type { Log } from '#seq-ui/types/messages'

import { renderErrorGroupLink } from './error-group'
import { renderLogSizeDecorator } from './size'

export const decorators: Record<keyof Log, (log: Log) => string | VNode> = {
  _group_hash: renderErrorGroupLink,
  size: renderLogSizeDecorator
} as const
