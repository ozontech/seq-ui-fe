import { isNil } from "ramda";
import { LINE_COLORS } from "./constants.js";
const getSeriesColor = (index) => {
  return LINE_COLORS[index % LINE_COLORS.length];
};
const findLinearPoint = (u, tooltipDistance) => {
  if (!u.cursor || isNil(u.cursor.left) || isNil(u.cursor.top) || u.cursor.top < 0 || isNil(u.cursor.idx)) {
    return;
  }
  let minDistance = Infinity;
  let point;
  const cursorY = u.cursor.top;
  const xIndex = u.cursor.idx;
  const xValue = u.data[0][xIndex];
  const xScaleKey = u.series[0].scale ?? "x";
  const x = u.valToPos(xValue, xScaleKey);
  for (let seriesIdx = 1; seriesIdx < u.data.length; seriesIdx++) {
    const series = u.series[seriesIdx];
    if (!series) {
      continue;
    }
    const { show: visible, scale: yScaleKey } = series;
    const yValue = u.data[seriesIdx][xIndex];
    if (isNil(yValue) || !yScaleKey || !visible) {
      continue;
    }
    const y = u.valToPos(yValue, yScaleKey);
    const distance = Math.abs(y - cursorY);
    if (tooltipDistance !== null && distance > tooltipDistance) {
      continue;
    }
    if (minDistance > distance) {
      minDistance = distance;
      point = {
        position: { x, y },
        indexes: { time: xIndex, series: seriesIdx - 1 },
        // [0] series for time
        values: { timestamp: xValue, value: yValue }
      };
    }
  }
  return point;
};
const getOriginalValues = ({ timestamp, xValues, yValuesArr, points }) => {
  const timeIndex = xValues.findIndex((item) => item === timestamp);
  if (timeIndex === -1) {
    return points;
  }
  return points.map((point) => ({
    ...point,
    value: yValuesArr[point.index][timeIndex]
  }));
};
export {
  findLinearPoint,
  getOriginalValues,
  getSeriesColor
};
