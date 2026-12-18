import { isNil } from "ramda";
const zoomPlugin = (onZoom) => {
  const setScale = (u) => {
    const from = u.scales.x.min;
    const to = u.scales.x.max;
    if (!isNil(from) && !isNil(to) && from !== to) {
      onZoom(from, to);
    }
  };
  return {
    hooks: {
      setScale
    }
  };
};
export {
  zoomPlugin
};
