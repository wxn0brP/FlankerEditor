import { formatCode } from "./format.js";
import { escapeHtml, highlight, identifierAt } from "./highlight.js";
import { injectEditorStyles } from "./styles.js";
import { TsLanguageClient } from "./ts/client.js";
function wordRange(value, offset) {
    let start = offset;
    while (start > 0 && /[\w$]/.test(value[start - 1]))
        start--;
    let end = offset;
    while (end < value.length && /[\w$]/.test(value[end]))
        end++;
    return {
        start,
        text: value.slice(start, end),
    };
}
function lineAt(value, offset) {
    let line = 1;
    for (let i = 0; i < Math.min(offset, value.length); i++)
        if (value[i] === "\n")
            line++;
    return line;
}
function completionContext(value, offset) {
    const text = wordRange(value, offset).text;
    const line = value.slice(value.lastIndexOf("\n", offset - 1) + 1, offset);
    let quotes = 0;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === "\\") {
            i++;
            continue;
        }
        if (line[i] === '"' || line[i] === "'" || line[i] === "`")
            quotes++;
    }
    const inString = quotes % 2 === 1;
    return {
        text,
        inString,
        allowed: text.length > 0 || inString || line.endsWith("."),
    };
}
const NAVIGATION_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "Enter",
    "Tab",
    "Escape",
    "Control",
    "Shift",
    "Alt",
    "Meta",
]);
const PAIRS = {
    '"': '"',
    "'": "'",
    "`": "`",
    "(": ")",
    "[": "]",
    "{": "}",
};
export class Editor {
    _root;
    _code;
    _gutter;
    _highlight;
    _input;
    _popup;
    _tooltip;
    _status;
    _mirror = null;
    _options;
    _client;
    _value;
    _diagnostics = [];
    _completions = [];
    _completionIndex = 0;
    _completionActive = false;
    _completionValue = "";
    _manualCompletionValue = null;
    _undoStack = [];
    _redoStack = [];
    _historyValue;
    _historyCursor = 0;
    _lastHistoryTime = 0;
    _analysisVersion = 0;
    _completionVersion = 0;
    _analysisTimer;
    _completionTimer;
    _hoverTimer;
    _commands = new Map();
    _lastHighlightHtml = "";
    _gutterSignature = "";
    _disposed = false;
    _onSelectionChange = () => {
        if (document.activeElement === this._input)
            this._renderHighlight();
    };
    constructor(options) {
        this._options = options;
        this._value = options.value ?? "";
        this._historyValue = this._value;
        injectEditorStyles();
        this._client = new TsLanguageClient({
            worker: options.workerUrl ?? new URL("./ts.worker.js", import.meta.url),
        });
        const container = typeof options.element === "string"
            ? document.querySelector(options.element)
            : options.element;
        if (!container)
            throw new Error(`[editor] element not found: ${options.element}`);
        this._root = document.createElement("div");
        this._root.className = "flanker-editor";
        this._root.innerHTML = `
			<div class="flanker-editor-body">
				<div class="flanker-editor-gutter"></div>
				<div class="flanker-editor-code">
					<pre class="flanker-editor-highlight" aria-hidden="true"></pre>
					<textarea class="flanker-editor-input" spellcheck="false" autocomplete="off"
						autocapitalize="off" autocorrect="off" wrap="off"></textarea>
				</div>
			</div>
			<div class="flanker-editor-status" hidden></div>
			<div class="flanker-editor-popup" hidden></div>
			<div class="flanker-editor-tooltip" hidden></div>
		`;
        container.appendChild(this._root);
        this._gutter = this._root.querySelector(".flanker-editor-gutter");
        this._code = this._root.querySelector(".flanker-editor-code");
        this._highlight = this._root.querySelector(".flanker-editor-highlight");
        this._input = this._root.querySelector(".flanker-editor-input");
        this._popup = this._root.querySelector(".flanker-editor-popup");
        this._tooltip = this._root.querySelector(".flanker-editor-tooltip");
        this._status = this._root.querySelector(".flanker-editor-status");
        this._input.value = this._value;
        this._input.readOnly = options.readOnly ?? false;
        if (options.placeholder)
            this._input.placeholder = options.placeholder;
        this._bindEvents();
        this._renderHighlight();
        void this._analyze();
    }
    _bindEvents() {
        this._input.addEventListener("input", () => this._onInput());
        this._input.addEventListener("keydown", event => this._onKeyDown(event));
        this._input.addEventListener("keyup", event => {
            if (NAVIGATION_KEYS.has(event.key))
                return;
            this._scheduleCompletion();
        });
        this._input.addEventListener("click", () => {
            this._hideTooltip();
            this._scheduleCompletion();
        });
        this._input.addEventListener("scroll", () => this._syncScroll());
        this._input.addEventListener("blur", () => {
            this._hoverTimer = setTimeout(() => this._hidePopup(), 150);
        });
        this._popup.addEventListener("mousedown", event => {
            const item = event.target.closest(".flanker-editor-popup-item");
            if (!item)
                return;
            event.preventDefault();
            this._acceptCompletion(Number(item.dataset.index));
        });
        this._popup.addEventListener("mouseover", event => {
            const item = event.target.closest(".flanker-editor-popup-item");
            if (!item)
                return;
            this._completionIndex = Number(item.dataset.index);
            this._renderPopup();
        });
        this._input.addEventListener("mousemove", event => {
            const { clientX, clientY } = event;
            clearTimeout(this._hoverTimer);
            this._hoverTimer = setTimeout(() => void this._showHoverAt(clientX, clientY), 250);
        });
        this._input.addEventListener("mouseleave", () => this._hideTooltip());
        this._input.addEventListener("mouseup", () => this._renderHighlight());
        this._input.addEventListener("keyup", () => this._renderHighlight());
        document.addEventListener("selectionchange", this._onSelectionChange);
        this._status.addEventListener("click", event => {
            const item = event.target.closest(".flanker-editor-status-item");
            if (item)
                this.setCursor(Number(item.dataset.offset));
        });
    }
    _onInput() {
        this._recordHistory();
        this._value = this._input.value;
        this._options.onChange?.(this._value);
        this._hideTooltip();
        this._hidePopup();
        this._renderHighlight();
        this._scheduleAnalysis();
    }
    _scheduleAnalysis() {
        clearTimeout(this._analysisTimer);
        this._analysisTimer = setTimeout(() => void this._analyze(), 140);
    }
    async _analyze() {
        if (this._disposed)
            return;
        const version = ++this._analysisVersion;
        const code = this._options.transformCode?.(this._value) ?? this._value;
        try {
            await this._client.setCode(code);
            if (this._disposed || version !== this._analysisVersion)
                return;
            this._diagnostics = await this._client.getDiagnostics();
            if (this._disposed || version !== this._analysisVersion)
                return;
            this._renderHighlight();
            this._renderStatus();
            this._renderGutter();
        }
        catch (error) {
            console.warn("[editor] analysis failed", error);
        }
    }
    _renderHighlight() {
        const html = highlight(this._value, this._input.selectionStart, this._input.selectionEnd, this._diagnostics);
        if (html === this._lastHighlightHtml)
            return;
        this._highlight.innerHTML = html;
        this._lastHighlightHtml = html;
        this._syncScroll();
    }
    _renderGutter() {
        const lines = this._value.split("\n").length;
        const linesWith = (category) => [
            ...new Set(this._diagnostics
                .filter(item => item.category === category)
                .map(item => lineAt(this._value, item.start))),
        ].sort((a, b) => a - b);
        const errorLines = linesWith("error");
        const warningLines = linesWith("warning");
        const signature = `${lines}|${errorLines.join(",")}|${warningLines.join(",")}`;
        if (signature === this._gutterSignature)
            return;
        this._gutterSignature = signature;
        const errors = new Set(errorLines);
        const warnings = new Set(warningLines);
        let html = "";
        for (let i = 1; i <= lines; i++) {
            const marker = errors.has(i)
                ? " has-error"
                : warnings.has(i)
                    ? " has-warning"
                    : "";
            html += `<div class="flanker-editor-line${marker}">${i}</div>`;
        }
        this._gutter.innerHTML = html;
    }
    _renderStatus() {
        if (!this._diagnostics.length) {
            this._status.hidden = true;
            this._status.textContent = "";
            return;
        }
        this._status.hidden = false;
        this._status.innerHTML = this._diagnostics
            .map(item => {
            const line = lineAt(this._value, item.start);
            const message = escapeHtml(item.message.split("\n")[0]);
            const kind = item.category === "error"
                ? " error"
                : item.category === "warning"
                    ? " warning"
                    : "";
            return `<div class="flanker-editor-status-item${kind}" data-offset="${item.start}"><span class="flanker-editor-status-line">${line}</span>${message}</div>`;
        })
            .join("");
    }
    _syncScroll() {
        this._highlight.scrollTop = this._input.scrollTop;
        this._highlight.scrollLeft = this._input.scrollLeft;
        this._gutter.scrollTop = this._input.scrollTop;
    }
    _recordHistory() {
        const value = this._input.value;
        const cursor = this._input.selectionStart;
        if (value === this._historyValue)
            return;
        const now = Date.now();
        const singleChar = Math.abs(value.length - this._historyValue.length) === 1 &&
            Math.abs(cursor - this._historyCursor) === 1;
        if (!singleChar ||
            now - this._lastHistoryTime > 400 ||
            this._undoStack.length === 0) {
            this._undoStack.push({
                value: this._historyValue,
                cursor: this._historyCursor,
            });
            if (this._undoStack.length > 200)
                this._undoStack.shift();
        }
        this._redoStack = [];
        this._historyValue = value;
        this._historyCursor = cursor;
        this._lastHistoryTime = now;
    }
    _applyHistory(entry) {
        this._value = entry.value;
        this._input.value = entry.value;
        this._input.setSelectionRange(entry.cursor, entry.cursor);
        this._historyValue = entry.value;
        this._historyCursor = entry.cursor;
        this._hidePopup();
        this._hideTooltip();
        this._renderHighlight();
        this._renderGutter();
        this._scheduleAnalysis();
    }
    _undo() {
        this._recordHistory();
        const entry = this._undoStack.pop();
        if (!entry)
            return;
        this._redoStack.push({
            value: this._historyValue,
            cursor: this._historyCursor,
        });
        this._applyHistory(entry);
    }
    _redo() {
        this._recordHistory();
        const entry = this._redoStack.pop();
        if (!entry)
            return;
        this._undoStack.push({
            value: this._historyValue,
            cursor: this._historyCursor,
        });
        this._applyHistory(entry);
    }
    _cut() {
        const start = this._input.selectionStart;
        const end = this._input.selectionEnd;
        if (start === end)
            return;
        const text = this._value.slice(start, end);
        if (navigator.clipboard?.writeText)
            void navigator.clipboard.writeText(text).catch(() => { });
        this._insertText("", start, end);
    }
    _neighborIndent(lineStart) {
        const lines = this._value.split("\n");
        let current = 0;
        let offset = 0;
        for (let i = 0; i < lines.length; i++) {
            if (offset === lineStart) {
                current = i;
                break;
            }
            offset += lines[i].length + 1;
        }
        if (current === 0)
            return "";
        for (let i = current - 1; i >= 0; i--) {
            if (!lines[i].trim())
                continue;
            return lines[i].match(/^[ \t]*/)?.[0] ?? "";
        }
        for (let i = current + 1; i < lines.length; i++) {
            if (!lines[i].trim())
                continue;
            return lines[i].match(/^[ \t]*/)?.[0] ?? "";
        }
        return "";
    }
    _onKeyDown(event) {
        const parts = [];
        if (event.ctrlKey)
            parts.push("ctrl");
        if (event.metaKey)
            parts.push("cmd");
        if (event.shiftKey)
            parts.push("shift");
        if (event.altKey)
            parts.push("alt");
        parts.push(event.key === " " ? "space" : event.key.toLowerCase());
        const binding = parts.join("+");
        const command = this._commands.get(binding);
        if (command) {
            event.preventDefault();
            command();
            return;
        }
        if (binding === "ctrl+z" || binding === "cmd+z") {
            event.preventDefault();
            this._undo();
            return;
        }
        if (binding === "ctrl+u" ||
            binding === "cmd+u" ||
            binding === "ctrl+y" ||
            binding === "ctrl+shift+z" ||
            binding === "cmd+shift+z") {
            event.preventDefault();
            this._redo();
            return;
        }
        if (binding === "ctrl+x" || binding === "cmd+x") {
            event.preventDefault();
            this._cut();
            return;
        }
        if (binding === "ctrl+shift+f" || binding === "ctrl+k") {
            event.preventDefault();
            this.format();
            return;
        }
        if (this._completionActive) {
            const limit = Math.min(this._completions.length, 50);
            if (event.key === "ArrowDown") {
                event.preventDefault();
                this._completionIndex = (this._completionIndex + 1) % limit;
                this._renderPopup();
                return;
            }
            if (event.key === "ArrowUp") {
                event.preventDefault();
                this._completionIndex = (this._completionIndex - 1 + limit) % limit;
                this._renderPopup();
                return;
            }
            if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) {
                event.preventDefault();
                this._acceptCompletion(this._completionIndex);
                return;
            }
            if (event.key === "Escape") {
                event.preventDefault();
                this._hidePopup();
                return;
            }
        }
        const start = this._input.selectionStart;
        const end = this._input.selectionEnd;
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            const lineStart = this._value.lastIndexOf("\n", start - 1) + 1;
            const indent = this._value.slice(lineStart, start).match(/^[ \t]*/)?.[0] ?? "";
            const trimmed = this._value.slice(lineStart, start).trimEnd();
            const extra = /[{[(]$/.test(trimmed) ? "\t" : "";
            if (this._value[start - 1] === "{" && this._value[start] === "}") {
                this._insertText(`\n${indent}${extra}\n${indent}`, start, start);
                const caret = start + 1 + indent.length + extra.length;
                this._input.setSelectionRange(caret, caret);
                return;
            }
            this._insertText(`\n${indent}${extra}`, start, end);
            return;
        }
        if (event.key === "Backspace" && start === end && start > 0) {
            const pair = PAIRS[this._value[start - 1]];
            if (pair && this._value[start] === pair) {
                event.preventDefault();
                this._input.setRangeText("", start - 1, start + 1, "end");
                this._input.dispatchEvent(new Event("input"));
                return;
            }
        }
        const closing = PAIRS[event.key];
        if (closing) {
            event.preventDefault();
            const isQuote = event.key === '"' || event.key === "'" || event.key === "`";
            if (start === end && this._value[start] === closing) {
                this._input.setSelectionRange(start + 1, start + 1);
                return;
            }
            if (start !== end) {
                const selected = this._value.slice(start, end);
                this._insertText(event.key + selected + closing, start, end);
                this._input.setSelectionRange(start + 1, start + 1 + selected.length);
                return;
            }
            if (isQuote && this._value[start] && /[\w]/.test(this._value[start])) {
                this._insertText(event.key, start, end);
                return;
            }
            this._insertText(event.key + closing, start, end);
            this._input.setSelectionRange(start + 1, start + 1);
            return;
        }
        if (event.key === "Tab") {
            event.preventDefault();
            const lineStart = this._value.lastIndexOf("\n", start - 1) + 1;
            const nextBreak = this._value.indexOf("\n", start);
            const lineEnd = nextBreak === -1 ? this._value.length : nextBreak;
            const leading = this._value.slice(lineStart, lineEnd).match(/^[ \t]*/)?.[0] ?? "";
            const leadingEnd = lineStart + leading.length;
            if (event.shiftKey) {
                if (leading.startsWith("\t"))
                    this._insertText("", lineStart, lineStart + 1);
                return;
            }
            if (start !== end) {
                const blockEndRaw = this._value.indexOf("\n", end);
                const blockEnd = blockEndRaw === -1 ? this._value.length : blockEndRaw;
                const block = this._value.slice(lineStart, blockEnd);
                this._insertText(block
                    .split("\n")
                    .map(item => "\t" + item)
                    .join("\n"), lineStart, blockEnd);
                return;
            }
            if (start <= leadingEnd) {
                const reference = this._neighborIndent(lineStart);
                this._insertText(leading + (leading.length === 0 ? reference : "") + "\t", lineStart, leadingEnd);
                return;
            }
            this._insertText("\t", start, end);
            return;
        }
        if (binding === "ctrl+space" || binding === "cmd+space") {
            event.preventDefault();
            void this._updateCompletions(true);
        }
    }
    _insertText(text, start, end) {
        this._input.setRangeText(text, start, end, "end");
        this._input.dispatchEvent(new Event("input"));
        this._input.focus();
    }
    _scheduleCompletion() {
        clearTimeout(this._completionTimer);
        this._completionTimer = setTimeout(() => void this._updateCompletions(), 80);
    }
    async _updateCompletions(force = false) {
        if (this._disposed)
            return;
        if (force) {
            this._manualCompletionValue = this._value;
        }
        else if (this._completionActive &&
            this._value === this._completionValue) {
            return;
        }
        else if (this._manualCompletionValue !== null) {
            const manual = this._manualCompletionValue === this._value;
            this._manualCompletionValue = null;
            if (manual)
                return;
        }
        const offset = this._input.selectionStart;
        const analysis = this._options.transformCode?.(this._value) ?? this._value;
        if (offset > analysis.length) {
            this._hidePopup();
            return;
        }
        const context = completionContext(this._value, offset);
        if (!force && !context.allowed) {
            this._hidePopup();
            return;
        }
        const version = ++this._completionVersion;
        try {
            const items = await this._client.getCompletions(offset);
            if (this._disposed || version !== this._completionVersion)
                return;
            let suggestions = items;
            if (context.inString)
                suggestions = suggestions.filter(item => item.kind === "string" && (item.name || item.insertText));
            this._completions = context.text
                ? suggestions.filter(item => item.name.startsWith(context.text) ||
                    item.insertText.startsWith(context.text))
                : suggestions;
            this._completionIndex = 0;
            if (!this._completions.length) {
                this._hidePopup();
                return;
            }
            this._completionActive = true;
            this._completionValue = this._value;
            this._renderPopup();
        }
        catch (error) {
            console.warn("[editor] completions failed", error);
        }
    }
    _renderPopup() {
        const coords = this._caretCoords();
        this._popup.innerHTML = this._completions
            .slice(0, 50)
            .map((item, index) => {
            const active = index === this._completionIndex ? " active" : "";
            return `<div class="flanker-editor-popup-item${active}" data-index="${index}">${escapeHtml(item.name)}<span class="flanker-editor-kind">${escapeHtml(item.kind)}</span></div>`;
        })
            .join("");
        this._popup.hidden = false;
        let left = Math.max(0, coords.left);
        let top = coords.top + 22;
        if (top + this._popup.offsetHeight > this._root.clientHeight)
            top = Math.max(0, coords.top - this._popup.offsetHeight);
        left = Math.min(left, Math.max(0, this._root.clientWidth - this._popup.offsetWidth));
        this._popup.style.left = `${left}px`;
        this._popup.style.top = `${top}px`;
        const active = this._popup.querySelector(".flanker-editor-popup-item.active");
        if (active) {
            const itemTop = active.offsetTop;
            const itemBottom = itemTop + active.offsetHeight;
            if (itemTop < this._popup.scrollTop)
                this._popup.scrollTop = itemTop;
            else if (itemBottom > this._popup.scrollTop + this._popup.clientHeight)
                this._popup.scrollTop = itemBottom - this._popup.clientHeight;
        }
    }
    _acceptCompletion(index) {
        const item = this._completions[index];
        if (!item)
            return;
        const caret = this._input.selectionStart;
        const word = wordRange(this._value, caret);
        const start = item.start ?? word.start;
        const end = item.length ? start + item.length : caret;
        this._insertText(item.insertText, start, end);
        this._hidePopup();
    }
    _hidePopup() {
        this._completionActive = false;
        this._completionValue = "";
        this._manualCompletionValue = null;
        this._popup.hidden = true;
    }
    _caretCoords() {
        const input = this._input;
        const computed = getComputedStyle(input);
        let mirror = this._mirror;
        if (!mirror) {
            mirror = document.createElement("div");
            this._mirror = mirror;
        }
        for (const prop of [
            "fontFamily",
            "fontSize",
            "fontWeight",
            "fontStyle",
            "lineHeight",
            "letterSpacing",
            "paddingTop",
            "paddingRight",
            "paddingBottom",
            "paddingLeft",
            "borderTopWidth",
            "borderLeftWidth",
            "tabSize",
        ]) {
            mirror.style[prop] = computed[prop];
        }
        mirror.style.position = "absolute";
        mirror.style.left = "0";
        mirror.style.top = "0";
        mirror.style.visibility = "hidden";
        mirror.style.pointerEvents = "none";
        mirror.style.whiteSpace = "pre";
        mirror.style.width = `${input.clientWidth}px`;
        const caret = input.selectionStart;
        mirror.textContent = this._value.slice(0, caret);
        const marker = document.createElement("span");
        marker.textContent = "\u200b";
        mirror.appendChild(marker);
        this._code.appendChild(mirror);
        const root = this._root.getBoundingClientRect();
        const markerRect = marker.getBoundingClientRect();
        mirror.remove();
        return {
            left: markerRect.left - root.left - input.scrollLeft,
            top: markerRect.top - root.top - input.scrollTop,
        };
    }
    async _showHoverAt(clientX, clientY) {
        const doc = this._highlight.ownerDocument;
        let range = null;
        if (doc.caretRangeFromPoint)
            range = doc.caretRangeFromPoint(clientX, clientY);
        if (!range) {
            this._hideTooltip();
            return;
        }
        let offset = 0;
        try {
            if (this._input.contains(range.startContainer)) {
                offset = range.startOffset;
            }
            else {
                const prefix = doc.createRange();
                prefix.selectNodeContents(this._highlight);
                prefix.setEnd(range.startContainer, range.startOffset);
                offset = prefix.toString().length;
            }
        }
        catch {
            this._hideTooltip();
            return;
        }
        const queryStart = this._value.indexOf("=");
        const queryEnd = this._value.indexOf(";;");
        if (queryStart === -1 ||
            queryEnd === -1 ||
            offset <= queryStart ||
            offset >= queryEnd) {
            this._hideTooltip();
            return;
        }
        const token = identifierAt(this._value, offset);
        if (!token) {
            this._hideTooltip();
            return;
        }
        const analysis = this._options.transformCode?.(this._value) ?? this._value;
        if (token.start > analysis.length) {
            this._hideTooltip();
            return;
        }
        const info = await this._client.getHover(token.start);
        if (!info || this._disposed) {
            this._hideTooltip();
            return;
        }
        const root = this._root.getBoundingClientRect();
        const text = info.display + (info.documentation ? `\n${info.documentation}` : "");
        this._tooltip.textContent = text;
        this._tooltip.hidden = false;
        const left = Math.min(Math.max(0, clientX - root.left + 12), Math.max(0, this._root.clientWidth - this._tooltip.offsetWidth));
        let top = clientY - root.top + 16;
        if (top + this._tooltip.offsetHeight > this._root.clientHeight)
            top = Math.max(0, clientY - root.top - this._tooltip.offsetHeight - 8);
        this._tooltip.style.left = `${left}px`;
        this._tooltip.style.top = `${top}px`;
    }
    _hideTooltip() {
        this._tooltip.hidden = true;
    }
    addLib(path, content) {
        return this._client.addLib(path, content);
    }
    removeLib(path) {
        return this._client.removeLib(path);
    }
    addCommand(binding, handler) {
        this._commands.set(binding.toLowerCase(), handler);
        return this;
    }
    getValue() {
        return this._input.value;
    }
    format() {
        const cursor = this._input.selectionStart;
        const formatted = formatCode(this._value);
        if (formatted === this._value)
            return;
        this.setValue(formatted);
        this.setCursor(Math.min(cursor, formatted.length));
    }
    setValue(value) {
        this._value = value;
        this._input.value = value;
        this._recordHistory();
        this._diagnostics = [];
        this._lastHighlightHtml = "";
        this._gutterSignature = "";
        this._hidePopup();
        this._hideTooltip();
        this._renderHighlight();
        void this._analyze();
    }
    getCursor() {
        return this._input.selectionStart;
    }
    getSelection() {
        return this._value.slice(this._input.selectionStart, this._input.selectionEnd);
    }
    setCursor(offset) {
        this._input.focus();
        this._input.setSelectionRange(offset, offset);
        this._syncScroll();
    }
    insertText(text, start, end) {
        this._insertText(text, start ?? this._input.selectionStart, end ?? this._input.selectionEnd);
    }
    focus() {
        this._input.focus();
    }
    destroy() {
        if (this._disposed)
            return;
        this._disposed = true;
        clearTimeout(this._analysisTimer);
        clearTimeout(this._completionTimer);
        clearTimeout(this._hoverTimer);
        document.removeEventListener("selectionchange", this._onSelectionChange);
        this._client.dispose();
        this._root.remove();
    }
}
export function createEditor(options) {
    return new Editor(options);
}
