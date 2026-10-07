import uPlot from 'uplot';
import type { HeatmapPathBuilderParams } from './types';
export declare const getMinMax: (arr: (number | null)[]) => {
    min: number;
    max: number;
};
export declare const getHeatmapPathBuilder: (params: HeatmapPathBuilderParams) => uPlot.Series.PathBuilder;
export declare const getHeatmapPoint: (u: uPlot) => {
    position: {
        x: number;
        y: number;
    };
    indexes: {
        time: number;
        series: number;
    };
    values: {
        timestamp: number;
        value: number;
    };
} | undefined;
