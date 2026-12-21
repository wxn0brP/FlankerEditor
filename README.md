# @wxn0brp/flanker-editor

Code editor with TypeScript support that works out of the box. One `createEditor` call gives you syntax coloring, completions, hover information and diagnostics. The editing layer is plain DOM and the language service runs in a bundled Web Worker, so there is no frontend framework or editor framework to configure.

## Features

- Syntax coloring with a built-in tokenizer, with no highlighting dependency.
- TypeScript completions, quick info and diagnostics from a language service in a worker.
- Registering arbitrary `.d.ts` files at runtime, so uploaded or generated types are immediately available.
- Line numbers, tab handling, auto-closing quotes and brackets, and scroll synchronization.
- Undo with `Ctrl/Cmd+Z`, redo with `Ctrl/Cmd+U` (also `Ctrl+Y` and `Ctrl/Cmd+Shift+Z`), and cut selection with `Ctrl/Cmd+X`.
- On-demand formatting with `Ctrl+Shift+F` or `Ctrl+K`; pressing Tab on an unindented line aligns it with the surrounding block.
- No frontend framework dependency. The default stylesheet is injected automatically.

## Installation

```bash
bun add @wxn0brp/flanker-editor
```

Copy `node_modules/@wxn0brp/flanker-editor/dist/ts.worker.js` next to the bundle that creates the editor. By default the worker is resolved relative to the module that calls `createEditor`, so a bundle in `/dist/` expects the worker at `/dist/ts.worker.js`.

## Usage

```ts
import { createEditor } from "@wxn0brp/flanker-editor";

const editor = createEditor({
	element: "#editor",
	value: "q = { lim };;",
	onChange: value => localStorage.setItem("query", value),
});

await editor.addLib(
	"file:///types.d.ts",
	"interface Query { limit?: number; }\ndeclare var q: Query;",
);

editor.addCommand("ctrl+enter", () => runQuery(editor.getValue()));
```

The `element` option accepts a selector or an `HTMLElement`. The editor fills its container, so the container needs an explicit height.

## API

| Method | Purpose |
|---|---|
| `createEditor(options)` | Creates an editor with its own TypeScript worker. |
| `getValue()` / `setValue(value)` | Reads and replaces the text. |
| `addLib(path, content)` | Registers a declaration file. Use a stable virtual path so updates replace the previous version. |
| `removeLib(path)` | Removes a previously registered declaration file. |
| `addCommand(binding, handler)` | Binds a shortcut such as `ctrl+enter`. |
| `getCursor()` / `setCursor(offset)` | Reads and moves the caret. |
| `insertText(text, start?, end?)` | Inserts text at a position. |
| `format()` | Reformats indentation and spacing of the whole text. |
| `focus()` / `destroy()` | Focuses or disposes the editor. |

Options: `element`, `value`, `onChange`, `workerUrl`, `transformCode`, `placeholder` and `readOnly`. `workerUrl` is only needed when the worker is served from a different path than the default. `transformCode` can exclude generated blocks from TypeScript analysis, for example appended query results.

## Building

```bash
bun install
bun run build
```

The build compiles the library with `tsc`, resolves path aliases with `tsc-alias`, then bundles the worker with esbuild. `typescript@5.9` is used only to build the worker; the library itself is compiled with `typescript@7`.
