import type { VNode } from 'vue';
import type { ChartAnnotation } from '../types';
export declare const annotationPlugin: <T extends ChartAnnotation>(annotations: T[], renderAnnotation?: (annotation: T) => VNode | null) => {
    hooks: {
        init: () => void;
        destroy: () => void;
        draw: (u: uPlot) => void;
    };
};
