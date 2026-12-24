import { getSeriesStroke } from "../utils.js";
import { convertJsxToString, getTooltipPosition } from "./utils.js";
const tooltipsPlugin = (getPoint, offset, renderTooltip) => {
  const tooltip = document.createElement("div");
  tooltip.style.position = "absolute";
  tooltip.style.pointerEvents = "none";
  tooltip.style.zIndex = "9010";
  const init = () => {
    document.body.appendChild(tooltip);
  };
  const destroy = () => {
    document.body.removeChild(tooltip);
  };
  const setCursor = (u) => {
    const point = getPoint(u);
    if (!point) {
      tooltip.style.visibility = "hidden";
      return;
    }
    const { position, indexes, values } = point;
    const timestamp = u.data[0][indexes.time];
    const points = u.series.slice(1).reduce((acc, { show, id, scale, label }, index) => {
      if (show) {
        acc.push({
          seriesId: id,
          scale,
          label,
          color: getSeriesStroke(u, index + 1),
          // +1 because of previous slice
          value: u.data[index + 1][indexes.time],
          hovered: values.value === u.data[index + 1][indexes.time],
          index
        });
      }
      return acc;
    }, []);
    const tooltipNode = renderTooltip == null ? void 0 : renderTooltip(timestamp, points);
    if (!tooltipNode) {
      return;
    }
    const content = convertJsxToString(tooltipNode);
    tooltip.innerHTML = content;
    const tooltipPos = getTooltipPosition({
      ...position,
      tooltip,
      rect: u.over.getBoundingClientRect(),
      offset
    });
    tooltip.style.left = tooltipPos.x;
    tooltip.style.top = tooltipPos.y;
    tooltip.style.visibility = "visible";
  };
  return {
    hooks: {
      init,
      setCursor,
      destroy
    }
  };
};
export {
  tooltipsPlugin
};
