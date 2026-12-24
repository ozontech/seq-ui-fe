import type { ChartDataset } from '../base-chart/types';
export type HistogramChartData = {
    id?: string;
    dataset: ChartDataset[];
    label?: string;
    color?: string;
    fill?: string;
};
export type HistogramChartColors = {
    tick?: string;
    gridLine?: string;
    scaleLabel?: string;
};
