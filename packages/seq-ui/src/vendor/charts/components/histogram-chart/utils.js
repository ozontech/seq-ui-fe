import { isNil } from "ramda";
import { BAR_COLORS } from "./constants.js";
const getSeriesColor = (index) => {
  return BAR_COLORS[index % BAR_COLORS.length];
};
const findHistogramPoint = (u) => {
  if (!u.cursor || isNil(u.cursor.left) || isNil(u.cursor.top) || u.cursor.top < 0 || isNil(u.cursor.idx)) {
    return;
  }
  const xIndex = u.cursor.idx;
  const xValue = u.data[0][xIndex];
  const yValue = u.data[1][xIndex];
  const xScaleKey = u.series[0].scale ?? "x";
  const yScaleKey = u.series[1].scale ?? "y";
  if (isNil(yValue)) {
    return;
  }
  const x = u.valToPos(xValue, xScaleKey);
  const y = u.valToPos(yValue, yScaleKey);
  return {
    position: { x, y },
    indexes: { time: xIndex, series: 0 },
    values: { timestamp: xValue, value: yValue }
  };
};
export {
  findHistogramPoint,
  getSeriesColor
};
