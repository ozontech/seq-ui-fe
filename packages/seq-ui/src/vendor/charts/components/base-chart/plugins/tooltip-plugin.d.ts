import type uPlot from 'uplot';
import type { ChartGetTooltipPoint, ChartRenderTooltip } from '../types';
export declare const tooltipsPlugin: (getPoint: ChartGetTooltipPoint, offset: number, renderTooltip?: ChartRenderTooltip) => uPlot.Plugin;
