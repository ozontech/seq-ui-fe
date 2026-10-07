import type { PointInfo, TooltipPoint } from '../base-chart/types';
export declare const getSeriesColor: (index: number) => string;
export declare const findLinearPoint: (u: uPlot, tooltipDistance: number | null) => PointInfo | undefined;
type SeriesData = (number | null)[];
export declare const getOriginalValues: ({ timestamp, xValues, yValuesArr, points }: {
    timestamp: number;
    xValues: number[];
    yValuesArr: SeriesData[];
    points: TooltipPoint[];
}) => TooltipPoint[];
export {};
