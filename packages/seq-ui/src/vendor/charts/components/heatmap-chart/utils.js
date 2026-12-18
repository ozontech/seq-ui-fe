import { isNil, keys } from "ramda";
import uPlot from "uplot";
import { HEATMAP_GRID_COLOR, HEATMAP_COLORS_MAP } from "./constants.js";
const getMinMax = (arr) => {
  return arr.reduce(({ min, max }, value) => {
    if (isNil(value)) {
      return { min, max };
    }
    return {
      min: value < min ? value : min,
      max: value > max ? value : max
    };
  }, {
    min: Infinity,
    max: -Infinity
  });
};
const getHeatmapPathBuilder = (params) => {
  const {
    minValue,
    maxValue,
    seriesCount,
    heatmapColorMap = HEATMAP_COLORS_MAP,
    lineColor = HEATMAP_GRID_COLOR
  } = params;
  return (u, seriesIdx) => {
    uPlot.orient(
      u,
      seriesIdx,
      () => {
        const { left, top, width, height } = u.bbox;
        const xValues = u.data[0];
        const values = u.data[seriesIdx];
        const cellWidth = width / xValues.length;
        const cellHeight = height / seriesCount;
        const getHeatmapColor = (value) => {
          if (isNil(value)) {
            return "transparent";
          }
          const mapKey = keys(heatmapColorMap).sort().find((key) => key >= (value - minValue) / (maxValue - minValue));
          return heatmapColorMap[mapKey ?? 0];
        };
        const drawCells = () => {
          const rowIdx = seriesIdx - 1;
          xValues.forEach((_, colIdx) => {
            const intensity = values[colIdx];
            const color = getHeatmapColor(intensity);
            if (color) {
              u.ctx.fillStyle = color;
            }
            u.ctx.fillRect(
              left + colIdx * cellWidth,
              top + (seriesCount - rowIdx - 1) * cellHeight,
              cellWidth,
              cellHeight
            );
            if (lineColor) {
              u.ctx.strokeStyle = lineColor;
            }
            u.ctx.lineWidth = 1;
            u.ctx.strokeRect(
              left + colIdx * cellWidth,
              top + (seriesCount - rowIdx - 1) * cellHeight,
              cellWidth,
              cellHeight
            );
          });
        };
        u.ctx.save();
        drawCells();
        u.ctx.restore();
      }
    );
    return null;
  };
};
const getHeatmapPoint = (u) => {
  var _a;
  if (!u.cursor || isNil(u.cursor.left) || isNil(u.cursor.top) || u.cursor.top < 0) {
    return;
  }
  const { left, top } = u.cursor;
  const width = u.bbox.width / window.devicePixelRatio;
  const height = u.bbox.height / window.devicePixelRatio;
  const xValues = u.data[0];
  const yValues = u.data.slice(1);
  const cellWidth = width / xValues.length;
  const cellHeight = height / (u.series.length - 1);
  const colIdx = Math.floor(left / cellWidth);
  const rowIdx = u.series.length - 2 - Math.floor(top / cellHeight);
  const value = (_a = yValues[rowIdx]) == null ? void 0 : _a[colIdx];
  if (isNil(value)) {
    return void 0;
  }
  return {
    position: {
      // x: colIdx * cellWidth,
      x: colIdx * cellWidth + cellWidth / 2,
      y: (u.series.length - 1 - rowIdx) * cellHeight
    },
    indexes: {
      time: colIdx,
      series: rowIdx
    },
    values: {
      timestamp: u.data[0][colIdx],
      value
    }
  };
};
export {
  getHeatmapPathBuilder,
  getHeatmapPoint,
  getMinMax
};
