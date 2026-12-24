import { isNil } from "ramda";
const additionalLinePlugin = (type, rawData, additionalSeries) => {
  let lineIndex = -1;
  let summarized = [];
  let counts = [];
  let updating = false;
  const recalculate = (u, triggerIndex) => {
    if (triggerIndex === lineIndex) {
      return;
    }
    const seriesLength = u.series.length;
    const timesLength = rawData[0].length;
    summarized = new Array(timesLength).fill(null);
    counts = new Array(timesLength).fill(0);
    for (let seriesIndex = 1; seriesIndex < seriesLength; seriesIndex++) {
      if (seriesIndex === lineIndex) continue;
      if (!u.series[seriesIndex].show) continue;
      const originalData = rawData[seriesIndex] ?? [];
      for (let i = 0; i < timesLength; i++) {
        const value = originalData[i];
        if (isNil(value)) continue;
        summarized[i] = (summarized[i] ?? 0) + value;
        counts[i]++;
      }
    }
    const additionalData = type === "average" ? summarized.map((sum, index) => isNil(sum) ? sum : sum / counts[index]) : summarized;
    u.setData([...rawData, additionalData]);
  };
  const update = (u) => {
    updating = true;
    recalculate(u);
    updating = false;
  };
  const init = (u) => {
    lineIndex = u.series.length;
    const timesLength = rawData[0].length;
    const initialData = [...rawData, new Array(timesLength).fill(null)];
    u.setData(initialData);
    u.addSeries(additionalSeries, lineIndex);
    update(u);
  };
  return {
    hooks: {
      init,
      setSeries: update,
      setData: (u) => {
        if (updating) return;
        update(u);
      }
    }
  };
};
export {
  additionalLinePlugin
};
