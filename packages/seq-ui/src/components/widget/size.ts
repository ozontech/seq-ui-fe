export type WidgetSize = { width: number; height: number }

export const GRID_GAP = 16
const MIN_COLUMNS = 4
const MAX_COLUMNS = 12
const MIN_HEIGHT = 330
const MAX_HEIGHT = 2000
const HEIGHT_STEP = 50

export const gridColumns = (width: number) => width > 1200 ? MAX_COLUMNS : width > 720 ? 8 : MIN_COLUMNS

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(value)))
}

// Sizes can come from shared links. Keep the saved span when the viewport narrows.
export function widgetSize({ width, height }: Partial<WidgetSize>, linear = false): WidgetSize {
  return {
    width: clamp(width ?? MIN_COLUMNS, MIN_COLUMNS, MAX_COLUMNS),
    height: clamp(height ?? (linear ? 650 : MIN_HEIGHT), MIN_HEIGHT, MAX_HEIGHT),
  }
}

export function resizeBy(size: WidgetSize, columns: number, dx: number, dy: number): WidgetSize {
  const visible = Math.min(columns, size.width)
  const adjusted = clamp(visible + dx, MIN_COLUMNS, columns)
  return {
    width: adjusted === visible ? size.width : adjusted,
    height: clamp(size.height + HEIGHT_STEP * dy, MIN_HEIGHT, MAX_HEIGHT),
  }
}

export function dragSize(start: WidgetSize, columns: number, pixels: number, dx: number, dy: number) {
  const pitch = (pixels + GRID_GAP) / Math.min(columns, start.width)
  return resizeBy(start, columns, Math.round(dx / pitch), Math.round(dy / HEIGHT_STEP))
}
