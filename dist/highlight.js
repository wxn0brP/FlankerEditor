export function escapeHtml(value) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}
const TOKEN_PATTERN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\.)*`?|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*|[{}()[\].,;:=+\-*/%<>!?&|~^]/g;
const KEYWORDS = new Set([
    "const",
    "let",
    "var",
    "function",
    "return",
    "if",
    "else",
    "for",
    "while",
    "new",
    "await",
    "async",
    "type",
    "interface",
    "class",
    "declare",
    "export",
    "import",
    "from",
    "as",
    "of",
    "in",
    "typeof",
    "instanceof",
    "null",
    "undefined",
    "true",
    "false",
    "void",
    "this",
    "switch",
    "case",
    "break",
    "continue",
    "try",
    "catch",
    "finally",
    "throw",
    "delete",
]);
const BUILTINS = new Set([
    "string",
    "number",
    "boolean",
    "object",
    "any",
    "unknown",
    "never",
    "Promise",
    "Array",
    "Record",
    "Date",
    "Map",
    "Set",
    "Math",
    "JSON",
    "console",
    "VQLUQ",
    "VQL_Query",
]);
function tokenClass(value, index, token) {
    if (token.startsWith("//") || token.startsWith("/*"))
        return "wxn-t-comment";
    if (/^["'`]/.test(token))
        return "wxn-t-string";
    if (/^\d/.test(token))
        return "wxn-t-number";
    if (KEYWORDS.has(token))
        return "wxn-t-keyword";
    if (BUILTINS.has(token) || /^[A-Z]/.test(token))
        return "wxn-t-type";
    const previous = value.slice(0, index).trimEnd().slice(-1);
    const next = value
        .slice(index + token.length)
        .trimStart()
        .slice(0, 1);
    if (previous === "." || next === ":")
        return "wxn-t-property";
    if (/^[A-Za-z_$]/.test(token))
        return "wxn-t-identifier";
    return "wxn-t-punctuation";
}
export function identifierAt(value, offset) {
    for (const match of value.matchAll(TOKEN_PATTERN)) {
        const start = match.index ?? 0;
        const end = start + match[0].length;
        if (offset < start || offset >= end)
            continue;
        const cls = tokenClass(value, start, match[0]);
        return cls === "wxn-t-identifier" ||
            cls === "wxn-t-property" ||
            cls === "wxn-t-type"
            ? {
                start,
                text: match[0],
            }
            : null;
    }
    return null;
}
export function highlight(value, selectionStart, selectionEnd, diagnostics = []) {
    const marks = [];
    if (selectionStart < selectionEnd)
        marks.push({
            start: selectionStart,
            end: selectionEnd,
            cls: "flanker-editor-selection",
        });
    for (const item of diagnostics) {
        const start = Math.max(0, Math.min(item.start, value.length));
        const end = Math.min(value.length, start + Math.max(1, item.length));
        if (end <= start)
            continue;
        marks.push({
            start,
            end,
            cls: item.category === "error" ? "wxn-t-error" : "wxn-t-warning",
        });
    }
    let html = "";
    let cursor = 0;
    const emit = (text, cls, start) => {
        if (!text)
            return;
        const end = start + text.length;
        const boundaries = new Set([
            start,
            end,
        ]);
        for (const mark of marks) {
            if (mark.start > start && mark.start < end)
                boundaries.add(mark.start);
            if (mark.end > start && mark.end < end)
                boundaries.add(mark.end);
        }
        const points = [
            ...boundaries,
        ].sort((a, b) => a - b);
        for (let i = 0; i < points.length - 1; i++) {
            const from = points[i];
            const to = points[i + 1];
            const covering = marks.filter(mark => mark.start <= from && mark.end >= to);
            const piece = escapeHtml(text.slice(from - start, to - start));
            if (cls)
                html += `<span class="${cls}">`;
            for (const mark of covering)
                html += `<span class="${mark.cls}">`;
            html += piece;
            for (const mark of covering)
                html += "</span>";
            if (cls)
                html += "</span>";
        }
    };
    for (const match of value.matchAll(TOKEN_PATTERN)) {
        const start = match.index ?? 0;
        if (start > cursor)
            emit(value.slice(cursor, start), null, cursor);
        const token = match[0];
        emit(token, tokenClass(value, start, token), start);
        cursor = start + token.length;
    }
    if (cursor < value.length)
        emit(value.slice(cursor), null, cursor);
    if (value.endsWith("\n"))
        html += " ";
    return html;
}
