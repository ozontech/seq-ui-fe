import { formatNumber } from '#seq-ui/helpers/format-number'

export function histogramTitle(total?: number, partial = false) {
  return (
    <div class="flex min-h-11 flex-col sm:min-h-0 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-2">
      <span class="text-base font-semibold">Messages count</span>
      {total != null && (
        <span class="text-sm text-muted-foreground tabular-nums">
          {partial ? 'Partial total' : 'Total'} {formatNumber(total)}
        </span>
      )}
    </div>
  )
}
