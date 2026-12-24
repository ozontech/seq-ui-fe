import { getSeriesStroke, getSeriesFill } from "../utils.js";
const FILL_HEX_OPACITY = "4D";
const createFillColor = (color) => {
  return `${color}${FILL_HEX_OPACITY}`;
};
const stackedPlugin = (rawData) => {
  let stacked;
  let bandsCount = 0;
  let updating = false;
  let minFromIdx = Infinity;
  const restack = (u, fromIdx = 1) => {
    const seriesLength = u.series.length - 1;
    const timesLength = rawData[0].length;
    const acc = new Array(timesLength).fill(null);
    for (let seriesIndex = 1; seriesIndex < fromIdx; seriesIndex++) {
      if (!u.series[seriesIndex].show) {
        continue;
      }
      const originalData = rawData[seriesIndex];
      for (let i = 0; i < timesLength; i++) {
        const value = originalData[i];
        const prev = acc[i];
        acc[i] = value === null && prev === null ? null : (prev ?? 0) + (value ?? 0);
      }
    }
    for (let seriesIndex = fromIdx; seriesIndex <= seriesLength; seriesIndex++) {
      const originalData = rawData[seriesIndex] ?? [];
      const seriesData = stacked[seriesIndex];
      const visible = u.series[seriesIndex].show;
      for (let i = 0; i < timesLength; i++) {
        const value = originalData[i];
        const prev = acc[i];
        acc[i] = value === null && prev === null ? null : (prev ?? 0) + (visible ? value ?? 0 : 0);
        seriesData[i] = acc[i];
      }
    }
    u.setData(stacked);
  };
  const scheduleRecalculate = (u, fromIdx = 1) => {
    if (fromIdx < minFromIdx) {
      minFromIdx = fromIdx;
    }
    if (updating) return;
    updating = true;
    queueMicrotask(() => {
      const start = isFinite(minFromIdx) ? minFromIdx : 1;
      minFromIdx = Infinity;
      restack(u, start);
      buildBands(u);
      updating = false;
    });
  };
  const buildBands = (u) => {
    for (let i = bandsCount - 1; i >= 0; i--) {
      u.delBand(i);
    }
    bandsCount = 0;
    const indexes = u.series.reduce((acc, item, index) => {
      if (item.show && index !== 0) {
        acc.push(index);
      }
      return acc;
    }, []);
    if (indexes.length < 2) {
      return;
    }
    for (let i = 1; i < indexes.length; i++) {
      const currentIndex = indexes[i];
      const prevIndex = indexes[i - 1];
      u.addBand({ series: [currentIndex, prevIndex] });
      bandsCount++;
    }
  };
  const init = (u) => {
    const seriesLength = u.series.length;
    const timesLength = rawData[0].length;
    stacked = Array.from({ length: seriesLength }, (_, s) => s === 0 ? rawData[0].slice() : new Array(timesLength).fill(null));
    for (let seriesIndex = 1; seriesIndex < seriesLength; seriesIndex++) {
      const series = u.series[seriesIndex];
      const seriesColor = getSeriesStroke(u, seriesIndex);
      const seriesFill = getSeriesFill(u, seriesIndex);
      const computedFill = createFillColor(seriesColor);
      series.fill = () => seriesFill ?? computedFill;
    }
    restack(u, 1);
    buildBands(u);
  };
  const destroy = (u) => {
    for (let i = bandsCount - 1; i >= 0; i--) {
      u.delBand(i);
    }
    bandsCount = 0;
  };
  return {
    hooks: {
      init,
      setSeries: (u, seriesIndex) => {
        scheduleRecalculate(u, Math.max(1, seriesIndex ?? 1));
      },
      setData: (u) => {
        if (updating) return;
        scheduleRecalculate(u, 1);
      },
      destroy
    }
  };
};
export {
  createFillColor,
  stackedPlugin
};
