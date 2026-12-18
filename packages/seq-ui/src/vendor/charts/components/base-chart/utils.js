import uPlot from "uplot";
import { isNil, keys } from "ramda";
import { CHART_SIZES, CHART_OFFSETS, TEMPLATES_MAPPER, ruNames, TICK_BREAKPOINTS, TICK_COUNT } from "./constants.js";
const formatTickDate = (defaultTemplate) => {
  return (date) => {
    const newYear = defaultTemplate === "{h}{aa}\n{M}/{D}/{YY}" && date.getHours() === 0;
    const template = newYear ? "{D} {MMM}" : TEMPLATES_MAPPER[defaultTemplate] ?? defaultTemplate;
    return uPlot.fmtDate(template, ruNames)(date);
  };
};
const getNeedUpdateChart = (current, previous) => {
  if (Object.keys(current).length !== Object.keys(previous).length) {
    return true;
  }
  for (const k of keys(current)) {
    if (!Object.is(current[k], previous[k])) {
      return true;
    }
  }
  return false;
};
const generateXAxis = (from, to, step) => {
  const values = [];
  for (let value = from; value <= to; value += step) {
    values.push(value / 1e3);
  }
  return values;
};
const getYValues = (dataset, xValues) => {
  let position = 0;
  let usedLast = false;
  let lastPosition = -1;
  return xValues.reduce((data, timestamp) => {
    while (position < dataset.length && ((dataset[position].timestamp && Number(dataset[position].timestamp)) ?? 0) <= timestamp) {
      position++;
    }
    const validSample = dataset[position - 1];
    if (validSample && !usedLast && position !== lastPosition) {
      data.push(validSample.value);
      lastPosition = position;
    } else {
      data.push(null);
    }
    if (position >= dataset.length) {
      usedLast = true;
    }
    return data;
  }, []);
};
const xAxisSpaces = (_self, _axisIdx, _scaleMin, _scaleMax, plotDim) => {
  const maxTicksCount = plotDim < TICK_BREAKPOINTS.MIN ? TICK_COUNT.MIN : plotDim < TICK_BREAKPOINTS.AVG ? TICK_COUNT.AVG : TICK_COUNT.MAX;
  return Math.floor(plotDim / maxTicksCount);
};
const yAxisAutosize = (self, values, axisIdx, cycleNum) => {
  var _a;
  const axis = self.axes[axisIdx];
  if (cycleNum > 1) {
    return axis._size;
  }
  if (isNil((_a = axis.ticks) == null ? void 0 : _a.size) || isNil(axis.gap) || isNil(axis.font)) {
    return CHART_SIZES.Y_AXIS_WIDTH;
  }
  let axisSize = axis.ticks.size + axis.gap + CHART_OFFSETS.Y_LABEL;
  const longestVal = (values ?? []).reduce((acc, val) => val.length > acc.length ? val : acc, "");
  if (longestVal != "") {
    self.ctx.font = axis.font[0];
    axisSize += self.ctx.measureText(longestVal).width / devicePixelRatio;
  }
  return Math.ceil(axisSize);
};
const getSeriesStroke = (u, index) => {
  const series = u.series[index];
  return typeof series.stroke === "function" ? series.stroke(u, index) : series.stroke;
};
const getSeriesFill = (u, index) => {
  const series = u.series[index];
  return typeof series.fill === "function" ? series.fill(u, index) : series.fill;
};
export {
  formatTickDate,
  generateXAxis,
  getNeedUpdateChart,
  getSeriesFill,
  getSeriesStroke,
  getYValues,
  xAxisSpaces,
  yAxisAutosize
};
