import type { ExtractProps } from '#seq-ui/lib/prop-types';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import './uplot.css';
import type { ChartOptions, ChartRenderLegend, ChartRenderLoader } from './types';
export declare const baseChartProps: {
    options: import("#seq-ui/lib/prop-types").RequiredProp<ChartOptions>;
    data: import("#seq-ui/lib/prop-types").RequiredProp<uPlot.AlignedData>;
    height: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    width: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    isLoading: import("#seq-ui/lib/prop-types").DefaultedProp<boolean>;
    timezone: import("#seq-ui/lib/prop-types").OptionalProp<string>;
    renderLegend: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLegend>;
    renderLoader: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLoader>;
};
export type BaseChartProps = ExtractProps<typeof baseChartProps>;
export declare const BaseChart: import("vue").DefineComponent<import("vue").ExtractPropTypes<{
    options: import("#seq-ui/lib/prop-types").RequiredProp<ChartOptions>;
    data: import("#seq-ui/lib/prop-types").RequiredProp<uPlot.AlignedData>;
    height: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    width: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    isLoading: import("#seq-ui/lib/prop-types").DefaultedProp<boolean>;
    timezone: import("#seq-ui/lib/prop-types").OptionalProp<string>;
    renderLegend: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLegend>;
    renderLoader: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLoader>;
}>, () => import("vue/jsx-runtime").JSX.Element, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<import("vue").ExtractPropTypes<{
    options: import("#seq-ui/lib/prop-types").RequiredProp<ChartOptions>;
    data: import("#seq-ui/lib/prop-types").RequiredProp<uPlot.AlignedData>;
    height: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    width: import("#seq-ui/lib/prop-types").OptionalProp<number>;
    isLoading: import("#seq-ui/lib/prop-types").DefaultedProp<boolean>;
    timezone: import("#seq-ui/lib/prop-types").OptionalProp<string>;
    renderLegend: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLegend>;
    renderLoader: import("#seq-ui/lib/prop-types").OptionalProp<ChartRenderLoader>;
}>> & Readonly<{}>, {
    isLoading: boolean;
}, {}, {}, {}, string, import("vue").ComponentProvideOptions, true, {}, any>;
