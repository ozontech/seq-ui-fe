import type { EditToQueryOptions } from '#seq-ui/composables/search'

export type LogFieldQuery = {
  fields: ReadonlySet<string>
  edit: (change: EditToQueryOptions) => void
  searchHref?: (key: string, value: string) => string | undefined
}

export function canQueryField(fields: ReadonlySet<string> | undefined, key: string, value: unknown): value is string | number | boolean {
  // editQuery quotes the value, but inserts the field name directly into the expression.
  if (!/^[\w@.-]+$/.test(key) || ['_exists_', '_id', 'timestamp', 'rawTime', '_unique_key'].includes(key)) return false
  if (fields?.size && !fields.has(key)) return false
  if (typeof value === 'string') return value.trim().length > 0 || /[\t\r\n]/.test(value)
  return typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
}
