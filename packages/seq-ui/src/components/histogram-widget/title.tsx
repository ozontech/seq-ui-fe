import { formatNumber } from '#seq-ui/helpers/format-number'

export function histogramTitle(total?: number, partial = false) {
  return (
    <div class="flex flex-wrap items-baseline gap-2">
      <span class="text-base font-semibold">Messages count</span>
      {total != null && (
        <span class="text-sm text-muted-foreground tabular-nums">
          {partial ? 'Partial total' : 'Total'} {formatNumber(total)}
        </span>
      )}
    </div>
  )
}
