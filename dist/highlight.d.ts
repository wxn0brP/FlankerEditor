export declare function escapeHtml(value: string): string;
export declare function identifierAt(value: string, offset: number): {
    start: number;
    text: string;
};
export declare function highlight(value: string, selectionStart: number, selectionEnd: number, diagnostics?: {
    start: number;
    length: number;
    category: string;
}[]): string;
