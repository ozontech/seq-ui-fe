import type { PointInfo } from '../base-chart/types';
export declare const getSeriesColor: (index: number) => {
    stroke: string;
    fill: string;
};
export declare const findHistogramPoint: (u: uPlot) => PointInfo | undefined;
