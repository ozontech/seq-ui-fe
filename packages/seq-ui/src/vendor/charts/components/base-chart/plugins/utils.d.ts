import type { VNode } from 'vue';
export declare const convertJsxToString: (jsx: VNode) => string;
export declare const getTooltipPosition: ({ rect, x, y, tooltip, offset }: {
    rect: DOMRect;
    x: number;
    y: number;
    tooltip: HTMLDivElement;
    offset: number;
}) => {
    x: string;
    y: string;
};
