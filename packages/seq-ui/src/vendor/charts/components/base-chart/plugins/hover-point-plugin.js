import { isNil } from "ramda";
const hoverPointPlugin = () => {
  const ratio = window.devicePixelRatio;
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.pointerEvents = "none";
  const context = canvas.getContext("2d");
  const ready = (u) => {
    const uPlotCanvas = u.root.getElementsByTagName("canvas")[0];
    canvas.width = uPlotCanvas.width;
    canvas.height = uPlotCanvas.height;
    u.root.children[0].appendChild(canvas);
  };
  const setCursor = (u) => {
    var _a;
    const colIndex = u.cursor.idx;
    const { left, top } = u.bbox;
    const yScale = (_a = u.series.find(({ scale }) => scale !== "x")) == null ? void 0 : _a.scale;
    context == null ? void 0 : context.clearRect(0, 0, canvas.width, canvas.height);
    if (isNil(colIndex) || !context || !yScale) {
      return;
    }
    const yPosZero = u.valToPos(0, yScale, true);
    u.series.forEach((series, index) => {
      const isTimeSeries = index === 0;
      const seriesValue = u.data[index][colIndex];
      const seriesColor = typeof series.stroke === "function" ? series.stroke(u, index) : series.stroke;
      if (isTimeSeries || !series.show || isNil(seriesValue)) {
        return;
      }
      const pointX = u.valToPos(u.data[0][colIndex], "x");
      const pointY = u.valToPos(seriesValue, series.scale ?? yScale);
      if (pointY < yPosZero) {
        return;
      }
      if (!isNaN(pointY)) {
        context.beginPath();
        context.arc(
          left + pointX * ratio,
          top + pointY * ratio,
          4 * ratio,
          0,
          2 * Math.PI
        );
        context.fillStyle = seriesColor;
        context.fill();
        context.strokeStyle = "white";
        context.lineWidth = 2;
        context.stroke();
      }
    });
  };
  return {
    hooks: {
      ready,
      setCursor
    }
  };
};
export {
  hoverPointPlugin
};
