import type { VNode } from 'vue';
export type HeatmapColorsMap = Record<number, string>;
export type HeatmapRenderLegend = (colorsMap: HeatmapColorsMap) => VNode | null;
export type HeatmapRenderTooltip = (params: {
    timestamp: {
        from: number;
        to: number;
    };
    category: {
        from: string;
        to: string;
    };
    value?: number | null;
}) => VNode | null;
export type HeatmapChartColors = {
    heatmap?: HeatmapColorsMap;
    tick?: string;
    gridLine?: string;
    scaleLabel?: string;
};
export type HeatmapDataset = {
    timestamp: number;
    value: number;
};
export type HeatmapChartData = {
    id?: string;
    dataset: HeatmapDataset[];
    label: string;
};
export type HeatmapPathBuilderParams = {
    minValue: number;
    maxValue: number;
    seriesCount: number;
    heatmapColorMap?: HeatmapColorsMap;
    lineColor?: string;
};
