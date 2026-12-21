import type { RpcMethod, RpcRequest, RpcResponse } from "../rpc";
import type {
	CompletionItem,
	Diagnostic,
	HoverInfo,
	LanguageClient,
} from "../types";

export interface TsClientOptions {
	worker: Worker | string | URL;
	workerOptions?: WorkerOptions;
	requestTimeout?: number;
}

interface Pending {
	resolve: (value: any) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

export class TsLanguageClient implements LanguageClient {
	private _worker: Worker;
	private _pending = new Map<number, Pending>();
	private _seq = 0;
	private _timeout: number;

	constructor(options: TsClientOptions) {
		this._worker =
			typeof options.worker === "string" || options.worker instanceof URL
				? new Worker(
						options.worker instanceof URL
							? options.worker.href
							: options.worker,
						options.workerOptions ?? {
							type: "classic",
						},
					)
				: options.worker;
		this._timeout = options.requestTimeout ?? 15000;
		this._worker.addEventListener("message", event => this._onMessage(event));
		this._worker.addEventListener("error", event => this._onError(event));
	}

	private _onMessage(event: MessageEvent<RpcResponse>) {
		const { id, result, error } = event.data;
		const pending = this._pending.get(id);
		if (!pending) return;
		this._pending.delete(id);
		clearTimeout(pending.timer);
		if (error) pending.reject(new Error(error));
		else pending.resolve(result);
	}

	private _onError(event: ErrorEvent) {
		const error = new Error(event.message || "editor worker error");
		for (const pending of this._pending.values()) {
			clearTimeout(pending.timer);
			pending.reject(error);
		}
		this._pending.clear();
	}

	private _request<T>(method: RpcMethod, params?: any): Promise<T> {
		const id = ++this._seq;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				this._pending.delete(id);
				reject(new Error(`editor worker timeout: ${method}`));
			}, this._timeout);
			this._pending.set(id, {
				resolve,
				reject,
				timer,
			});
			const request: RpcRequest = {
				id,
				method,
				params,
			};
			this._worker.postMessage(request);
		});
	}

	setCode(code: string) {
		return this._request<void>("setCode", {
			code,
		});
	}

	addLib(path: string, content: string) {
		return this._request<void>("addLib", {
			path,
			content,
		});
	}

	removeLib(path: string) {
		return this._request<void>("removeLib", {
			path,
		});
	}

	setCompilerOptions(options: Record<string, any>) {
		return this._request<void>("setCompilerOptions", {
			options,
		});
	}

	getCompletions(offset: number) {
		return this._request<CompletionItem[]>("completions", {
			offset,
		});
	}

	getCompletionDetails(offset: number, name: string) {
		return this._request<string>("completionDetails", {
			offset,
			name,
		});
	}

	getHover(offset: number) {
		return this._request<HoverInfo | null>("hover", {
			offset,
		});
	}

	getDiagnostics() {
		return this._request<Diagnostic[]>("diagnostics");
	}

	dispose() {
		for (const pending of this._pending.values()) clearTimeout(pending.timer);
		this._pending.clear();
		this._worker.terminate();
	}
}
