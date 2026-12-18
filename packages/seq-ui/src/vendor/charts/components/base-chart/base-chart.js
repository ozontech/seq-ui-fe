import { defineComponent, shallowRef, ref, computed, onMounted, onBeforeUnmount, onUnmounted, watch, createVNode, Fragment, mergeProps } from "vue";
import { prop } from "#seq-ui/lib/prop-types";
import { secondsToMilliseconds } from "date-fns";
import uPlot from "uplot";
import throttle from "lodash.throttle";
import "uplot/dist/uPlot.min.css";
/* empty css          */
import styles from "./base-chart.module.css.js";
import { CHART_SIZES, CHART_COLORS } from "./constants.js";
import { formatTickDate, getSeriesStroke, getNeedUpdateChart } from "./utils.js";
const baseChartProps = {
  options: prop().required(),
  data: prop().required(),
  height: prop().optional(),
  width: prop().optional(),
  isLoading: prop().optional(false),
  timezone: prop().optional(),
  renderLegend: prop().optional(),
  renderLoader: prop().optional()
};
const BaseChart = /* @__PURE__ */ defineComponent({
  name: "BaseChart",
  props: baseChartProps,
  setup(props, {
    expose,
    attrs
  }) {
    const chart = shallowRef();
    const chartRef = ref();
    const wrapperRef = ref();
    const observer = ref();
    const getSize = () => {
      var _a;
      return {
        width: props.width ?? ((_a = wrapperRef.value) == null ? void 0 : _a.offsetWidth) ?? CHART_SIZES.WIDTH,
        height: props.height ?? CHART_SIZES.HEIGHT
      };
    };
    const getTzDate = (timestamp) => {
      const timezone = props.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      return uPlot.tzDate(new Date(secondsToMilliseconds(timestamp)), timezone);
    };
    const chartOptions = computed(() => {
      return {
        ...getSize(),
        fmtDate: formatTickDate,
        tzDate: getTzDate,
        ...props.options,
        plugins: [...props.options.plugins ?? []]
      };
    });
    const create = () => {
      if (chartRef.value) {
        chart.value = new uPlot(chartOptions.value, props.data, chartRef.value);
      }
    };
    const destroy = () => {
      var _a;
      (_a = chart.value) == null ? void 0 : _a.destroy();
    };
    onMounted(() => {
      create();
      observer.value = new ResizeObserver(throttle(() => {
        var _a;
        return (_a = chart.value) == null ? void 0 : _a.setSize(getSize());
      }, 100));
      if (wrapperRef.value) {
        observer.value.observe(wrapperRef.value);
      }
    });
    onBeforeUnmount(() => {
      var _a;
      (_a = observer.value) == null ? void 0 : _a.disconnect();
    });
    onUnmounted(() => {
      destroy();
    });
    const chartSeries = computed(() => {
      const uChart = chart.value;
      if (!uChart) {
        return [];
      }
      return uChart.series.slice(1).map((series, index) => ({
        ...series,
        stroke: getSeriesStroke(uChart, index + 1)
        // because of previous slice
      }));
    });
    const selectSeries = (index, visible = true) => {
      if (chart.value) {
        chart.value.setSeries(index + 1, {
          show: visible
        });
      }
    };
    const setAllSeriesVisible = (visible = true) => {
      if (chart.value) {
        for (let i = 1; i < chart.value.series.length; i++) {
          chart.value.setSeries(i, {
            show: visible
          });
        }
      }
    };
    const publicApi = {
      chartSeries,
      selectSeries,
      setAllSeriesVisible
    };
    expose(publicApi);
    watch(() => props.data, (data) => {
      if (chart.value) {
        chart.value.setData(data);
      }
    });
    watch(() => props.options, (options, prevOptions) => {
      const needUpdate = getNeedUpdateChart(prevOptions, options);
      if (!chart.value || needUpdate) {
        destroy();
        create();
      }
    });
    watch([() => props.width, () => props.height], ([width, height]) => {
      var _a;
      (_a = chart.value) == null ? void 0 : _a.setSize({
        width: width ?? CHART_SIZES.WIDTH,
        height: height ?? CHART_SIZES.HEIGHT
      });
    });
    watch(() => props.timezone, () => {
      destroy();
      create();
    });
    const renderLoader = () => {
      if (!props.isLoading) {
        return;
      }
      if (props.renderLoader) {
        return props.renderLoader();
      }
      return createVNode("div", {
        "class": styles.loaderBar,
        "style": {
          "--loader-color": CHART_COLORS.LOADER
        }
      }, null);
    };
    return () => {
      var _a;
      return createVNode(Fragment, null, [createVNode("div", mergeProps(attrs, {
        "class": styles.container,
        "style": {
          "--chart-height": `${props.height}px`,
          "--chart-width": `${props.width}px`
        }
      }), [createVNode("div", {
        "ref": wrapperRef
      }, [createVNode("div", {
        "ref": chartRef,
        "class": styles.wrapper
      }, null)]), renderLoader()]), (_a = props.renderLegend) == null ? void 0 : _a.call(props, publicApi)]);
    };
  }
});
export {
  BaseChart,
  baseChartProps
};
