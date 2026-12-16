export type LogFieldActions = {
  visibleColumns?: ReadonlySet<string>
  moveColumnToStart?: (key: string) => void
  topValueFields?: ReadonlySet<string>
  showTopValues?: (key: string) => void
}
