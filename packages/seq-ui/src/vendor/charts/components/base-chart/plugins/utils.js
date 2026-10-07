import { createApp, h, defineComponent } from "vue";
import { CHART_OFFSETS } from "../constants.js";
const convertJsxToString = (jsx) => {
  const tempApp = createApp({
    render: () => h(defineComponent({
      render: () => jsx
    }))
  });
  const el = document.createElement("div");
  const mountedApp = tempApp.mount(el);
  const htmlString = mountedApp.$el.outerHTML;
  return htmlString;
};
const getTooltipPosition = ({ rect, x, y, tooltip, offset }) => {
  const tooltipWidth = tooltip.offsetWidth;
  const tooltipHeight = tooltip.offsetHeight;
  let tooltipX = rect.left + x + window.scrollX - tooltipWidth / 2;
  let tooltipY = rect.top + y + window.scrollY + offset;
  if (tooltipY + tooltipHeight > window.scrollY + window.innerHeight) {
    tooltipY = tooltipY - tooltipHeight - 2 * offset;
  }
  if (tooltipY < window.scrollY) {
    tooltipY = window.scrollY;
  }
  if (tooltipHeight === window.innerHeight) {
    tooltipX = tooltipX + tooltipWidth / 2;
  }
  if (tooltipX < 0) {
    tooltipX = CHART_OFFSETS.TOOLTIP_LEDGE;
  }
  if (tooltipX + tooltipWidth + CHART_OFFSETS.TOOLTIP_LEDGE > window.innerWidth) {
    tooltipX = window.innerWidth - CHART_OFFSETS.TOOLTIP_LEDGE - tooltipWidth;
  }
  return {
    x: `${tooltipX}px`,
    y: `${tooltipY}px`
  };
};
export {
  convertJsxToString,
  getTooltipPosition
};
