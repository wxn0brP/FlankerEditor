export class TsLanguageClient {
    _worker;
    _pending = new Map();
    _seq = 0;
    _timeout;
    constructor(options) {
        this._worker =
            typeof options.worker === "string" || options.worker instanceof URL
                ? new Worker(options.worker instanceof URL
                    ? options.worker.href
                    : options.worker, options.workerOptions ?? {
                    type: "classic",
                })
                : options.worker;
        this._timeout = options.requestTimeout ?? 15000;
        this._worker.addEventListener("message", event => this._onMessage(event));
        this._worker.addEventListener("error", event => this._onError(event));
    }
    _onMessage(event) {
        const { id, result, error } = event.data;
        const pending = this._pending.get(id);
        if (!pending)
            return;
        this._pending.delete(id);
        clearTimeout(pending.timer);
        if (error)
            pending.reject(new Error(error));
        else
            pending.resolve(result);
    }
    _onError(event) {
        const error = new Error(event.message || "editor worker error");
        for (const pending of this._pending.values()) {
            clearTimeout(pending.timer);
            pending.reject(error);
        }
        this._pending.clear();
    }
    _request(method, params) {
        const id = ++this._seq;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this._pending.delete(id);
                reject(new Error(`editor worker timeout: ${method}`));
            }, this._timeout);
            this._pending.set(id, {
                resolve,
                reject,
                timer,
            });
            const request = {
                id,
                method,
                params,
            };
            this._worker.postMessage(request);
        });
    }
    setCode(code) {
        return this._request("setCode", {
            code,
        });
    }
    addLib(path, content) {
        return this._request("addLib", {
            path,
            content,
        });
    }
    removeLib(path) {
        return this._request("removeLib", {
            path,
        });
    }
    setCompilerOptions(options) {
        return this._request("setCompilerOptions", {
            options,
        });
    }
    getCompletions(offset) {
        return this._request("completions", {
            offset,
        });
    }
    getCompletionDetails(offset, name) {
        return this._request("completionDetails", {
            offset,
            name,
        });
    }
    getHover(offset) {
        return this._request("hover", {
            offset,
        });
    }
    getDiagnostics() {
        return this._request("diagnostics");
    }
    dispose() {
        for (const pending of this._pending.values())
            clearTimeout(pending.timer);
        this._pending.clear();
        this._worker.terminate();
    }
}
