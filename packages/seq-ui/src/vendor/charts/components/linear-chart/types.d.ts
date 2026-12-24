import type { ChartDataset } from '../base-chart/types';
export type LinearChartData = {
    id?: string;
    dataset: ChartDataset[];
    label?: string;
    color?: string;
    fill?: string;
    scale?: string;
    hidden?: boolean;
};
export type LinearChartColors = {
    totalLine?: string;
    averageLine?: string;
    tick?: string;
    gridLine?: string;
    scaleLabel?: string;
};
export type AdditionalSeriesParams = uPlot.Series & {
    id?: string;
    enabled: boolean;
};
