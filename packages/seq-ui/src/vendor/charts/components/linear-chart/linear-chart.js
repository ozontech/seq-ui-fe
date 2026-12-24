import { defineComponent, computed, createVNode } from "vue";
import { prop } from "#seq-ui/lib/prop-types";
import { defaultTo } from "ramda";
import { TIME_VALUES, TIME_INCREASES, CHART_COLORS, CHART_FONT, CHART_OFFSETS } from "../base-chart/constants.js";
import { BaseChart } from "../base-chart/base-chart.js";
import { makeId } from "../../utils/make-id.js";
import { generateXAxis, getYValues, xAxisSpaces, yAxisAutosize } from "../base-chart/utils.js";
import { tooltipsPlugin } from "../base-chart/plugins/tooltip-plugin.js";
import { getSeriesColor, findLinearPoint, getOriginalValues } from "./utils.js";
import { CHART_POINTS_COUNT_FOR_MARKER_SHOW, CHART_POINT_SIZE, TOTAL_LINE_COLOR, CHART_LINE_WIDTH, AVERAGE_LINE_COLOR, CHART_TOOLTIP_ACTIVATING_DISTANCE } from "./constants.js";
import { hoverPointPlugin } from "../base-chart/plugins/hover-point-plugin.js";
import { stackedPlugin } from "../base-chart/plugins/stacked-plugin.js";
import { additionalLinePlugin } from "../base-chart/plugins/additional-line-plugin.js";
const linearChartProps = {
  data: prop().required(),
  timeParams: prop().optional(),
  axes: prop().optional(),
  scales: prop().optional(),
  bands: prop().optional(),
  cursor: prop().optional(),
  plugins: prop().optional(),
  hooks: prop().optional(),
  height: prop().optional(),
  width: prop().optional(),
  isLoading: prop().optional(false),
  connectNulls: prop().optional(false),
  stacked: prop().optional(false),
  totalParams: prop().optional(),
  averageParams: prop().optional(),
  tooltipDistance: prop().optional(CHART_TOOLTIP_ACTIVATING_DISTANCE),
  timezone: prop().optional(),
  colors: prop().optional(),
  renderLegend: prop().optional(),
  renderTooltip: prop().optional(),
  renderLoader: prop().optional()
};
const LinearChart = /* @__PURE__ */ defineComponent({
  name: "LinearChart",
  props: linearChartProps,
  setup(props) {
    const dataset = computed(() => {
      return props.data.map((item) => ({
        id: item.id ?? makeId(),
        ...item
      }));
    });
    const showTotalLine = computed(() => {
      var _a;
      return !props.stacked && ((_a = props.totalParams) == null ? void 0 : _a.enabled);
    });
    const showAverageLine = computed(() => {
      var _a;
      return !props.stacked && ((_a = props.averageParams) == null ? void 0 : _a.enabled);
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
      return props.data.length > 0 ? props.data[0].dataset.map((item) => item.timestamp) : [];
    });
    const yValuesArr = computed(() => {
      return props.data.map((item) => getYValues(item.dataset, xValues.value));
    });
    const data = computed(() => {
      return [xValues.value, ...yValuesArr.value];
    });
    const showPoints = computed(() => {
      const maxPointsCount = yValuesArr.value.flat().length;
      return maxPointsCount < CHART_POINTS_COUNT_FOR_MARKER_SHOW;
    });
    const series = computed(() => {
      const dataSeries = dataset.value.map((item, index) => {
        const color = item.color ?? getSeriesColor(index);
        return {
          id: item.id ?? makeId(),
          scale: item.scale ?? "y",
          label: item.label,
          spanGaps: props.connectNulls,
          stroke: color,
          fill: item.fill,
          points: {
            show: showPoints.value,
            size: CHART_POINT_SIZE
          },
          show: !item.hidden
        };
      });
      return [
        {},
        // x-axes series
        ...dataSeries
      ];
    });
    const totalSeries = computed(() => {
      var _a, _b, _c, _d, _e;
      return {
        ...props.totalParams,
        id: defaultTo("total", (_a = props.totalParams) == null ? void 0 : _a.id),
        scale: defaultTo("y", (_b = props.totalParams) == null ? void 0 : _b.scale),
        label: defaultTo("Итого", (_c = props.totalParams) == null ? void 0 : _c.label),
        spanGaps: props.connectNulls,
        stroke: ((_d = props.colors) == null ? void 0 : _d.totalLine) ?? TOTAL_LINE_COLOR,
        width: defaultTo(CHART_LINE_WIDTH, (_e = props.totalParams) == null ? void 0 : _e.width),
        points: {
          show: showPoints.value,
          size: CHART_POINT_SIZE
        },
        show: true
      };
    });
    const averageSeries = computed(() => {
      var _a, _b, _c, _d, _e;
      return {
        ...props.averageParams,
        id: defaultTo("average", (_a = props.averageParams) == null ? void 0 : _a.id),
        scale: defaultTo("y", (_b = props.averageParams) == null ? void 0 : _b.scale),
        label: defaultTo("Среднее", (_c = props.averageParams) == null ? void 0 : _c.label),
        spanGaps: props.connectNulls,
        stroke: ((_d = props.colors) == null ? void 0 : _d.averageLine) ?? AVERAGE_LINE_COLOR,
        width: defaultTo(CHART_LINE_WIDTH, (_e = props.averageParams) == null ? void 0 : _e.width),
        points: {
          show: showPoints.value,
          size: CHART_POINT_SIZE
        },
        show: true
      };
    });
    const axes = computed(() => {
      var _a, _b, _c, _d, _e, _f, _g;
      return ((_a = props.axes) == null ? void 0 : _a.map((axis) => ({
        ...axis,
        font: CHART_FONT
      }))) ?? [{
        scale: "x",
        show: true,
        side: 2,
        ticks: {
          stroke: ((_b = props.colors) == null ? void 0 : _b.tick) ?? CHART_COLORS.TICK
        },
        grid: {
          width: CHART_LINE_WIDTH,
          stroke: ((_c = props.colors) == null ? void 0 : _c.gridLine) ?? CHART_COLORS.GRID
        },
        font: CHART_FONT,
        stroke: ((_d = props.colors) == null ? void 0 : _d.scaleLabel) ?? CHART_COLORS.LABEL,
        incrs: TIME_INCREASES,
        values: TIME_VALUES,
        space: xAxisSpaces
      }, {
        scale: "y",
        show: true,
        side: 3,
        ticks: {
          stroke: ((_e = props.colors) == null ? void 0 : _e.tick) ?? CHART_COLORS.TICK
        },
        grid: {
          width: CHART_LINE_WIDTH,
          stroke: ((_f = props.colors) == null ? void 0 : _f.gridLine) ?? CHART_COLORS.GRID
        },
        font: CHART_FONT,
        stroke: ((_g = props.colors) == null ? void 0 : _g.scaleLabel) ?? CHART_COLORS.LABEL,
        size: yAxisAutosize
      }];
    });
    const scales = computed(() => {
      return props.scales ?? {
        x: {
          time: true
        },
        y: {
          auto: true
        }
      };
    });
    const cursor = computed(() => {
      return props.cursor ?? {};
    });
    const renderTooltip = (timestamp, points) => {
      var _a;
      const originalPoints = props.stacked ? getOriginalValues({
        timestamp,
        points,
        xValues: xValues.value,
        yValuesArr: yValuesArr.value
      }) : points;
      return ((_a = props.renderTooltip) == null ? void 0 : _a.call(props, timestamp, originalPoints)) ?? null;
    };
    const options = computed(() => ({
      legend: {
        show: false
      },
      series: series.value,
      scales: scales.value,
      cursor: cursor.value,
      axes: axes.value,
      bands: props.bands,
      hooks: props.hooks,
      plugins: [hoverPointPlugin(), tooltipsPlugin((u) => findLinearPoint(u, props.tooltipDistance), CHART_OFFSETS.LINE_AND_TOOLTIP, renderTooltip), ...props.stacked ? [stackedPlugin(data.value)] : [], ...showTotalLine.value ? [additionalLinePlugin("total", data.value, totalSeries.value)] : [], ...showAverageLine.value ? [additionalLinePlugin("average", data.value, averageSeries.value)] : [], ...props.plugins ?? []]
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
  LinearChart,
  linearChartProps
};
