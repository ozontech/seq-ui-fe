import type { Duration } from '#seq-ui/types/duration'

export type Histogram = {
  x: string[]
  y: number[]
  partial?: boolean

  // изначальный таймстемп для перевода в другие таймзоны
  _x: Date[]
  width?: number
}

export interface Interval {
  from: Duration
  to: Duration
}

export type LiteralUnion<T extends U, U = string> = T | (U & {})

export type SortDirection = 'asc' | 'desc'
