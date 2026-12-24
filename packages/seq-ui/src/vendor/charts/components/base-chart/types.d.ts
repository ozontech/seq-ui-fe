import type { ComputedRef, VNode } from 'vue';
export type ChartOptions = Omit<uPlot.Options, 'width' | 'height'>;
export type ChartDataset = {
    /** in seconds */
    timestamp: number;
    value: number | null;
};
export type TimeSeriesParams = {
    min: number;
    max: number;
    step: number;
};
export type ChartAnnotation = {
    timestamp: number;
    color: string;
};
export type PointPosition = {
    x: number;
    y: number;
};
export type PointIndexes = {
    time: number;
    series: number;
};
export type PointValues = {
    timestamp: number;
    value: number | null | undefined;
};
export type PointInfo = {
    position: PointPosition;
    indexes: PointIndexes;
    values: PointValues;
};
export type TooltipPoint = {
    seriesId: string;
    scale?: string;
    label?: string;
    color: string;
    index: number;
    value: number | null | undefined;
    hovered: boolean;
};
export type ExtendedSeries = uPlot.Series & {
    id: string;
};
export type ChartPublicApi = {
    chartSeries: ComputedRef<ExtendedSeries[]>;
    selectSeries: (index: number, visible?: boolean) => void;
    setAllSeriesVisible: (visible?: boolean) => void;
};
export type ChartRenderLegend = (api: ChartPublicApi) => VNode | null;
export type ChartRenderTooltip = (timestamp: number, points: TooltipPoint[]) => VNode | null;
export type ChartRenderLoader = () => VNode;
export type ChartGetTooltipPoint = (u: uPlot) => PointInfo | undefined;
export type ChartAxis = uPlot.Axis;
export type ChartScales = uPlot.Scales;
export type ChartCursor = uPlot.Cursor;
export type ChartPlugin = uPlot.Plugin;
export type ChartHooks = uPlot.Hooks.Arrays;
export type ChartBand = uPlot.Band;
