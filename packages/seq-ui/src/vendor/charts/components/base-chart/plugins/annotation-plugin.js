import { CHART_OFFSETS, CHART_SIZES } from "../constants.js";
import { convertJsxToString, getTooltipPosition } from "./utils.js";
const drawAnnotationLines = (u, annotations) => {
  const { top, height } = u.bbox;
  const bottom = top + height;
  const xScaleKey = u.series[0].scale ?? "x";
  annotations.forEach(({ color, timestamp }) => {
    const xPos = u.valToPos(timestamp, xScaleKey, true);
    u.ctx.save();
    u.ctx.setLineDash([6, 4]);
    u.ctx.strokeStyle = color;
    u.ctx.beginPath();
    u.ctx.moveTo(xPos, top);
    u.ctx.lineTo(xPos, bottom);
    u.ctx.stroke();
    u.ctx.restore();
    u.ctx.beginPath();
    u.ctx.moveTo(xPos, bottom + CHART_OFFSETS.ANNOTATION_TRIGGER);
    u.ctx.lineTo(
      xPos - CHART_SIZES.ANNOTATION_TRIANGLE,
      bottom + CHART_OFFSETS.ANNOTATION_TRIGGER + CHART_SIZES.ANNOTATION_TRIANGLE
    );
    u.ctx.lineTo(
      xPos + CHART_SIZES.ANNOTATION_TRIANGLE,
      bottom + CHART_OFFSETS.ANNOTATION_TRIGGER + CHART_SIZES.ANNOTATION_TRIANGLE
    );
    u.ctx.closePath();
    u.ctx.fillStyle = color;
    u.ctx.fill();
  });
};
const getHoveredAnnotation = (u, { cursorX, cursorY }, annotations) => {
  const xScaleKey = u.series[0].scale ?? "x";
  const sizes = annotations.map((annotation) => {
    const x = u.valToPos(annotation.timestamp, xScaleKey, false);
    const y = CHART_OFFSETS.ANNOTATION_TRIGGER * 2;
    const left = x - CHART_OFFSETS.ANNOTATION_TRIGGER;
    const right = x + CHART_OFFSETS.ANNOTATION_TRIGGER;
    return { x, y, left, right, top: 0, bottom: y + CHART_OFFSETS.ANNOTATION_TRIGGER };
  });
  const index = annotations.findIndex((_, index2) => {
    const { left, right, top, bottom } = sizes[index2];
    return cursorX >= left && right >= cursorX && cursorY >= top && bottom >= cursorY;
  });
  return index === -1 ? { sizes: null, annotation: null } : {
    sizes: sizes[index],
    annotation: annotations[index]
  };
};
const annotationPlugin = (annotations, renderAnnotation) => {
  let isHovered = false;
  const timeoutDuration = 100;
  const tooltip = document.createElement("div");
  tooltip.style.position = "absolute";
  tooltip.style.pointerEvents = "auto";
  tooltip.style.zIndex = "9010";
  const hideTooltip = () => {
    tooltip.style.visibility = "hidden";
  };
  const mouseEnter = () => {
    isHovered = true;
  };
  const mouseLeave = () => {
    isHovered = false;
    hideTooltip();
  };
  const init = () => {
    document.body.appendChild(tooltip);
    tooltip.addEventListener("mouseenter", mouseEnter);
    tooltip.addEventListener("mouseleave", mouseLeave);
  };
  const destroy = () => {
    document.body.removeChild(tooltip);
    tooltip.removeEventListener("mouseenter", mouseEnter);
    tooltip.removeEventListener("mouseleave", mouseLeave);
  };
  const draw = (u) => {
    const xAxis = u.root.querySelector(".u-axis");
    if (!xAxis) return;
    drawAnnotationLines(u, annotations);
    xAxis.onmousemove = (e) => {
      const rect = xAxis.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const { sizes, annotation } = getHoveredAnnotation(u, { cursorX, cursorY }, annotations);
      const tooltipNode = annotation && (renderAnnotation == null ? void 0 : renderAnnotation(annotation));
      if (!annotation || !sizes || !tooltipNode) {
        hideTooltip();
        return;
      }
      const content = convertJsxToString(tooltipNode);
      tooltip.innerHTML = content;
      const position = getTooltipPosition({
        x: sizes.x,
        y: sizes.y,
        tooltip,
        rect,
        offset: CHART_OFFSETS.ANNOTATION_TRIGGER
      });
      tooltip.style.left = position.x;
      tooltip.style.top = position.y;
      tooltip.style.visibility = "visible";
    };
    xAxis.onmouseleave = () => {
      setTimeout(() => {
        !isHovered && hideTooltip();
      }, timeoutDuration);
    };
  };
  return {
    hooks: {
      init,
      destroy,
      draw
    }
  };
};
export {
  annotationPlugin
};
