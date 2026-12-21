export type RpcMethod = "setCompilerOptions" | "setCode" | "addLib" | "removeLib" | "completions" | "completionDetails" | "hover" | "diagnostics";
export interface RpcRequest {
    id: number;
    method: RpcMethod;
    params?: any;
}
export interface RpcResponse {
    id: number;
    result?: any;
    error?: string;
}
