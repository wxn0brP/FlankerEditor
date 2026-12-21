export type DiagnosticCategory = "error" | "warning" | "suggestion" | "message";
export interface CompletionItem {
    name: string;
    kind: string;
    insertText: string;
    start?: number;
    length?: number;
    sortText?: string;
    detail?: string;
}
export interface HoverInfo {
    display: string;
    documentation?: string;
}
export interface Diagnostic {
    start: number;
    length: number;
    message: string;
    category: DiagnosticCategory;
    code?: number;
}
export interface LanguageClient {
    setCode(code: string): void | Promise<void>;
    addLib(path: string, content: string): void | Promise<void>;
    removeLib(path: string): void | Promise<void>;
    getCompletions(offset: number): Promise<CompletionItem[]>;
    getHover(offset: number): Promise<HoverInfo | null>;
    getDiagnostics(): Promise<Diagnostic[]>;
    dispose(): void;
}
