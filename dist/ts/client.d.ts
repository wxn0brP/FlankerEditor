import type { CompletionItem, Diagnostic, HoverInfo, LanguageClient } from "../types.js";
export interface TsClientOptions {
    worker: Worker | string | URL;
    workerOptions?: WorkerOptions;
    requestTimeout?: number;
}
export declare class TsLanguageClient implements LanguageClient {
    private _worker;
    private _pending;
    private _seq;
    private _timeout;
    constructor(options: TsClientOptions);
    private _onMessage;
    private _onError;
    private _request;
    setCode(code: string): Promise<void>;
    addLib(path: string, content: string): Promise<void>;
    removeLib(path: string): Promise<void>;
    setCompilerOptions(options: Record<string, any>): Promise<void>;
    getCompletions(offset: number): Promise<CompletionItem[]>;
    getCompletionDetails(offset: number, name: string): Promise<string>;
    getHover(offset: number): Promise<HoverInfo>;
    getDiagnostics(): Promise<Diagnostic[]>;
    dispose(): void;
}
