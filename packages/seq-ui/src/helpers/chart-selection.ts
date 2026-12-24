import type uPlot from 'uplot'

// A scale change also fires on chart initialization and redraw. Only a
// selection made by the user should submit the editor and push history.
export function chartSelection(onSelect: (from: number, to: number) => void): uPlot.Hooks.Arrays {
  return {
    setSelect: [chart => {
      const { left, width } = chart.select
      if (!width) return
      const from = Math.round(chart.posToVal(left, 'x') * 1000)
      const to = Math.round(chart.posToVal(left + width, 'x') * 1000)
      if (from < to) onSelect(from, to)
    }],
  }
}
