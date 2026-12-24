import { defineComponent, computed, createVNode } from "vue";
import { prop } from "#seq-ui/lib/prop-types";
import { BaseChart } from "../base-chart/base-chart.js";
import { generateXAxis, getYValues, xAxisSpaces, yAxisAutosize } from "../base-chart/utils.js";
import { TIME_VALUES, TIME_INCREASES, CHART_COLORS, CHART_FONT, CHART_OFFSETS } from "../base-chart/constants.js";
import { makeId } from "../../utils/make-id.js";
import { getMinMax, getHeatmapPathBuilder, getHeatmapPoint } from "./utils.js";
import { HEATMAP_COLORS_MAP } from "./constants.js";
import { tooltipsPlugin } from "../base-chart/plugins/tooltip-plugin.js";
const heatmapChartProps = {
  data: prop().required(),
  timeParams: prop().required(),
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
const HeatmapChart = /* @__PURE__ */ defineComponent({
  name: "HeatmapChart",
  props: heatmapChartProps,
  setup(props) {
    const stepInSeconds = computed(() => props.timeParams.step / 1e3);
    const dataset = computed(() => {
      return props.data.map((item) => ({
        id: item.id ?? makeId(),
        ...item
      }));
    });
    const colorsMap = computed(() => {
      var _a;
      return ((_a = props.colors) == null ? void 0 : _a.heatmap) ?? HEATMAP_COLORS_MAP;
    });
    const categories = computed(() => dataset.value.map((item) => item.label));
    const xValues = computed(() => {
      return generateXAxis(props.timeParams.min, props.timeParams.max, props.timeParams.step);
    });
    const yValuesArr = computed(() => {
      return props.data.map((item) => getYValues(item.dataset, xValues.value));
    });
    const data = computed(() => {
      return [xValues.value, ...yValuesArr.value];
    });
    const yMinMax = computed(() => {
      return getMinMax(yValuesArr.value.flat());
    });
    const xRange = computed(() => {
      const halfStep = stepInSeconds.value / 2;
      const first = xValues.value[0];
      const last = xValues.value[xValues.value.length - 1];
      return [first - halfStep, last + halfStep];
    });
    const series = computed(() => {
      const dataSeries = categories.value.map((category) => {
        var _a;
        return {
          label: category,
          paths: getHeatmapPathBuilder({
            minValue: yMinMax.value.min,
            maxValue: yMinMax.value.max,
            seriesCount: categories.value.length,
            heatmapColorMap: colorsMap.value,
            lineColor: (_a = props.colors) == null ? void 0 : _a.gridLine
          }),
          points: {
            show: false
          }
        };
      });
      return [{}, ...dataSeries];
    });
    const axes = computed(() => {
      var _a, _b, _c, _d, _e;
      return ((_a = props.axes) == null ? void 0 : _a.map((axis) => ({
        ...axis,
        font: CHART_FONT
      }))) ?? [{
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
        show: true,
        ticks: {
          stroke: ((_d = props.colors) == null ? void 0 : _d.tick) ?? CHART_COLORS.TICK
        },
        splits: () => Array.from({
          length: categories.value.length + 1
        }, (_, i) => i),
        values: () => ["0", ...categories.value],
        grid: {
          show: true
        },
        font: CHART_FONT,
        stroke: ((_e = props.colors) == null ? void 0 : _e.scaleLabel) ?? CHART_COLORS.LABEL,
        size: yAxisAutosize
      }];
    });
    const renderTooltip = (timestamp, points) => {
      const hoveredIndex = points.findIndex((point) => point.hovered);
      if (!props.renderTooltip || hoveredIndex === -1) {
        return null;
      }
      const current = points[hoveredIndex];
      const previous = points[hoveredIndex - 1];
      return props.renderTooltip({
        timestamp: {
          from: timestamp,
          to: timestamp + stepInSeconds.value
        },
        category: {
          from: (previous == null ? void 0 : previous.label) ?? "0",
          to: current.label
        },
        value: current.value
      });
    };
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
          auto: true,
          range: [0, categories.value.length]
        }
      },
      cursor: {
        show: true,
        x: false,
        y: false
      },
      axes: axes.value,
      hooks: props.hooks,
      plugins: [tooltipsPlugin(getHeatmapPoint, CHART_OFFSETS.CELL_AND_TOOLTIP, renderTooltip), ...props.plugins ?? []]
    }));
    const renderLegend = () => {
      var _a;
      return ((_a = props.renderLegend) == null ? void 0 : _a.call(props, colorsMap.value)) ?? null;
    };
    return () => createVNode(BaseChart, {
      "options": options.value,
      "data": data.value,
      "width": props.width,
      "height": props.height,
      "isLoading": props.isLoading,
      "timezone": props.timezone,
      "renderLegend": renderLegend,
      "renderLoader": props.renderLoader
    }, null);
  }
});
export {
  HeatmapChart,
  heatmapChartProps
};
