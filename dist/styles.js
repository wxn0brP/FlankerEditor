export const editorCss = `
.flanker-editor {
	--ed-bg: #1e1e1e;
	--ed-fg: #d4d4d4;
	--ed-muted: #858585;
	--ed-accent: #569cd6;
	--ed-border: #3c3c3c;
	--ed-caret: #aeafad;
	--ed-selection: #264f78;
	--ed-error: #f14c4c;
	position: relative;
	display: flex;
	flex-direction: column;
	width: 100%;
	height: 100%;
	min-width: 0;
	min-height: 0;
	overflow: hidden;
	background: var(--ed-bg);
	color: var(--ed-fg);
	font: 14px/1.5 "JetBrains Mono", "Fira Code", Consolas, "Liberation Mono", monospace;
}

.flanker-editor-body {
	display: flex;
	flex: 1;
	min-height: 0;
}

.flanker-editor-gutter {
	flex: 0 0 auto;
	width: 4ch;
	padding: 8px 6px 8px 0;
	overflow: hidden;
	text-align: right;
	color: var(--ed-muted);
	user-select: none;
}

.flanker-editor-line {
	position: relative;
	height: 1.5em;
}

.flanker-editor-line.has-warning::before {
	position: absolute;
	right: -10px;
	width: 3px;
	height: 100%;
	background: #cca700;
	content: "";
}

.flanker-editor-line.has-error::before {
	position: absolute;
	right: -10px;
	width: 3px;
	height: 100%;
	background: var(--ed-error);
	content: "";
}

.flanker-editor-code {
	position: relative;
	flex: 1;
	min-width: 0;
	overflow: hidden;
}

.flanker-editor-highlight,
.flanker-editor-input {
	position: absolute;
	inset: 0;
	margin: 0;
	padding: 8px 12px;
	border: 0;
	font: inherit;
	line-height: inherit;
	letter-spacing: normal;
	tab-size: 4;
	white-space: pre;
	word-wrap: normal;
	overflow: auto;
}

.flanker-editor-highlight {
	z-index: 1;
	pointer-events: none;
	overflow: hidden;
}

.flanker-editor-input {
	z-index: 2;
	resize: none;
	background: transparent;
	color: transparent;
	caret-color: var(--ed-caret);
	outline: none;
	overflow-wrap: normal;
}

.flanker-editor-input::selection {
	background: transparent;
}

.flanker-editor-selection {
	background: var(--ed-selection);
	border-radius: 2px;
}

.flanker-editor-popup {
	position: absolute;
	z-index: 10;
	max-width: 340px;
	max-height: 240px;
	overflow: auto;
	border: 1px solid var(--ed-border);
	background: var(--ed-bg);
	box-shadow: 0 6px 18px rgb(0 0 0 / 45%);
}

.flanker-editor-popup-item {
	padding: 3px 10px;
	cursor: pointer;
	white-space: nowrap;
}

.flanker-editor-popup-item.active {
	background: var(--ed-selection);
}

.flanker-editor-popup-item .flanker-editor-kind {
	margin-left: 10px;
	color: var(--ed-muted);
	font-size: 0.85em;
}

.flanker-editor-tooltip {
	position: absolute;
	z-index: 11;
	max-width: 420px;
	padding: 8px 10px;
	border: 1px solid var(--ed-border);
	background: var(--ed-bg);
	box-shadow: 0 6px 18px rgb(0 0 0 / 45%);
	white-space: pre-wrap;
	font-size: 0.92em;
}

.flanker-editor-status {
	flex: 0 0 auto;
	max-height: 200px;
	overflow: auto;
	padding: 4px 8px;
	border-top: 1px solid var(--ed-border);
	background: var(--ed-bg);
	font-size: 12px;
}

.flanker-editor-status-item {
	padding: 1px 0;
	cursor: pointer;
	white-space: pre-wrap;
}

.flanker-editor-status-item:hover {
	background: var(--ed-selection);
}

.flanker-editor-status-item.error {
	color: var(--ed-error);
}

.flanker-editor-status-item.warning {
	color: #cca700;
}

.flanker-editor-status-line {
	display: inline-block;
	min-width: 2ch;
	margin-right: 6px;
	color: var(--ed-muted);
	text-align: right;
	user-select: none;
}

.wxn-t-comment { color: #6a9955; font-style: italic; }
.wxn-t-string { color: #ce9178; }
.wxn-t-number { color: #b5cea8; }
.wxn-t-keyword { color: #569cd6; }
.wxn-t-type { color: #4ec9b0; }
.wxn-t-identifier { color: #9cdcfe; }
.wxn-t-property { color: #9cdcfe; }
.wxn-t-punctuation { color: #d4d4d4; }

.wxn-t-error {
	color: var(--ed-error);
	text-decoration: underline wavy var(--ed-error) 1px;
	text-underline-offset: 3px;
}

.wxn-t-warning {
	color: #cca700;
	text-decoration: underline wavy #cca700 1px;
	text-underline-offset: 3px;
}
`;
let injected = false;
export function injectEditorStyles() {
    if (injected || typeof document === "undefined")
        return;
    injected = true;
    const style = document.createElement("style");
    style.id = "flanker-editor-styles";
    style.textContent = editorCss;
    document.head.appendChild(style);
}
