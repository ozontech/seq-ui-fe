import { defineComponent, computed, createVNode } from "vue";
import { prop } from "#seq-ui/lib/prop-types";
import uPlot from "uplot";
import { makeId } from "../../utils/make-id.js";
import { generateXAxis, getYValues, xAxisSpaces, yAxisAutosize } from "../base-chart/utils.js";
import { TIME_VALUES, TIME_INCREASES, CHART_COLORS, CHART_FONT, CHART_OFFSETS } from "../base-chart/constants.js";
import { BaseChart } from "../base-chart/base-chart.js";
import { getSeriesColor, findHistogramPoint } from "./utils.js";
import { CHART_LINE_WIDTH } from "./constants.js";
import { tooltipsPlugin } from "../base-chart/plugins/tooltip-plugin.js";
const histogramChartProps = {
  data: prop().required(),
  timeParams: prop().optional(),
  height: prop().optional(),
  width: prop().optional(),
  isLoading: prop().optional(false),
  timezone: prop().optional(),
  axes: prop().optional(),
  plugins: prop().optional(),
  hooks: prop().optional(),
  colors: prop().optional(),
  renderLegend: prop().optional(),
  renderTooltip: prop().optional(),
  renderLoader: prop().optional()
};
const HistogramChart = /* @__PURE__ */ defineComponent({
  name: "HistogramChart",
  props: histogramChartProps,
  setup(props) {
    const dataset = computed(() => {
      return [{
        ...props.data,
        id: props.data.id ?? makeId()
      }];
    });
    const xValues = computed(() => {
      if (props.timeParams) {
        const {
          min,
          max,
          step
        } = props.timeParams;
        return generateXAxis(min, max, step);
      }
      return props.data.dataset.map((item) => item.timestamp);
    });
    const stepInSeconds = computed(() => {
      if (props.timeParams) {
        return props.timeParams.step / 1e3;
      }
      if (xValues.value.length < 2) {
        return 0;
      }
      return xValues.value[1] - xValues.value[0];
    });
    const yValues = computed(() => {
      return getYValues(props.data.dataset, xValues.value);
    });
    const data = computed(() => {
      return [xValues.value, yValues.value];
    });
    const series = computed(() => {
      const dataSeries = dataset.value.map((item, index) => {
        var _a, _b;
        const defaultColors = getSeriesColor(index);
        return {
          id: item.id,
          label: item.label,
          stroke: item.color ?? defaultColors.stroke,
          fill: item.fill ?? defaultColors.fill,
          paths: (_b = (_a = uPlot.paths).bars) == null ? void 0 : _b.call(_a, {
            align: 0,
            size: [0.8, Infinity]
          }),
          points: {
            show: false
          }
        };
      });
      return [{}, ...dataSeries];
    });
    const xRange = computed(() => {
      if (xValues.value.length < 2) {
        return [-Infinity, Infinity];
      }
      const halfStep = stepInSeconds.value / 2;
      const first = xValues.value[0];
      const last = xValues.value[xValues.value.length - 1];
      return [first - halfStep, last + halfStep];
    });
    const axes = computed(() => {
      var _a, _b, _c, _d, _e, _f;
      return ((_a = props.axes) == null ? void 0 : _a.map((axis) => ({
        ...axis,
        font: CHART_FONT
      }))) ?? [{
        scale: "x",
        show: true,
        ticks: {
          stroke: ((_b = props.colors) == null ? void 0 : _b.tick) ?? CHART_COLORS.TICK
        },
        grid: {
          show: false
        },
        font: CHART_FONT,
        stroke: ((_c = props.colors) == null ? void 0 : _c.scaleLabel) ?? CHART_COLORS.LABEL,
        incrs: TIME_INCREASES,
        values: TIME_VALUES,
        space: xAxisSpaces
      }, {
        scale: "y",
        show: true,
        side: 3,
        ticks: {
          stroke: ((_d = props.colors) == null ? void 0 : _d.tick) ?? CHART_COLORS.TICK
        },
        grid: {
          width: CHART_LINE_WIDTH,
          stroke: ((_e = props.colors) == null ? void 0 : _e.gridLine) ?? CHART_COLORS.GRID
        },
        font: CHART_FONT,
        stroke: ((_f = props.colors) == null ? void 0 : _f.scaleLabel) ?? CHART_COLORS.LABEL,
        size: yAxisAutosize
      }];
    });
    const options = computed(() => ({
      series: series.value,
      legend: {
        show: false
      },
      scales: {
        x: {
          time: true,
          range: xRange.value
        },
        y: {
          auto: true
        }
      },
      cursor: {
        show: true
      },
      axes: axes.value,
      hooks: props.hooks,
      plugins: [tooltipsPlugin((u) => findHistogramPoint(u), CHART_OFFSETS.LINE_AND_TOOLTIP, props.renderTooltip), ...props.plugins ?? []]
    }));
    return () => createVNode(BaseChart, {
      "options": options.value,
      "data": data.value,
      "width": props.width,
      "height": props.height,
      "isLoading": props.isLoading,
      "timezone": props.timezone,
      "renderLegend": props.renderLegend,
      "renderLoader": props.renderLoader
    }, null);
  }
});
export {
  HistogramChart,
  histogramChartProps
};
