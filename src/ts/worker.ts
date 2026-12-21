/// <reference lib="webworker" />
import ts from "typescript-ls";
import tsLibs from "ts-libs";
import type { RpcMethod, RpcRequest, RpcResponse } from "../rpc";
import type {
	CompletionItem,
	Diagnostic,
	DiagnosticCategory,
	HoverInfo,
} from "../types";

interface FileEntry {
	content: string;
	version: number;
}

const defaultOptions: ts.CompilerOptions = {
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	allowNonTsExtensions: true,
	allowJs: true,
	noEmit: true,
	skipLibCheck: true,
	strict: false,
};

const defaultLib = "file:///lib.es2022.full.d.ts";
const extraFiles = new Map<string, FileEntry>();
const fileName = "file:///query.ts";
let code = "";
let codeVersion = 0;
let options: ts.CompilerOptions = {
	...defaultOptions,
};

function libContent(path: string) {
	return tsLibs[path] ?? tsLibs[path.split("/").pop() ?? ""];
}

function read(path: string) {
	return path === fileName
		? code
		: (extraFiles.get(path)?.content ?? libContent(path));
}

const host: ts.LanguageServiceHost = {
	getScriptFileNames: () => [
		fileName,
		...extraFiles.keys(),
	],
	getScriptVersion: path =>
		path === fileName
			? String(codeVersion)
			: String(extraFiles.get(path)?.version ?? 0),
	getScriptSnapshot: path => {
		const content = read(path);
		return content === undefined
			? undefined
			: ts.ScriptSnapshot.fromString(content);
	},
	getCurrentDirectory: () => "file:///",
	getCompilationSettings: () => options,
	getDefaultLibFileName: () => defaultLib,
	fileExists: path =>
		path === fileName || extraFiles.has(path) || libContent(path) !== undefined,
	readFile: read,
	useCaseSensitiveFileNames: () => true,
	getNewLine: () => "\n",
	directoryExists: () => true,
	getDirectories: () => [],
};

let service = ts.createLanguageService(host, ts.createDocumentRegistry());

function flatten(value: any): string {
	if (value === undefined || value === null) return "";
	return typeof value === "string"
		? value
		: ts.displayPartsToString(value as ts.SymbolDisplayPart[]);
}

function completions(offset: number): CompletionItem[] {
	const info = service.getCompletionsAtPosition(fileName, offset, {
		includeExternalModuleExports: true,
		includeInsertTextCompletions: true,
	});
	if (!info) return [];
	return info.entries.slice(0, 200).map(entry => ({
		name: entry.name,
		kind: entry.kind,
		insertText: entry.insertText ?? entry.name,
		start: entry.replacementSpan?.start,
		length: entry.replacementSpan?.length,
		sortText: entry.sortText,
		detail: entry.source,
	}));
}

function completionDetails(offset: number, name: string): string {
	const details = (service.getCompletionEntryDetails as any)(
		fileName,
		offset,
		name,
		undefined,
		undefined,
		undefined,
		undefined,
	);
	if (!details) return "";
	return flatten(details.documentation) || flatten(details.displayParts);
}

function hover(offset: number): HoverInfo | null {
	const info = service.getQuickInfoAtPosition(fileName, offset);
	if (!info) return null;
	return {
		display: flatten(info.displayParts),
		documentation: flatten(info.documentation) || undefined,
	};
}

function diagnostics(): Diagnostic[] {
	const categories: DiagnosticCategory[] = [
		"error",
		"warning",
		"suggestion",
		"message",
	];
	const list = [
		...service.getSyntacticDiagnostics(fileName),
		...service.getSemanticDiagnostics(fileName),
	];
	return list.slice(0, 200).map(item => ({
		start: item.start ?? 0,
		length: item.length ?? 0,
		message: ts.flattenDiagnosticMessageText(item.messageText, "\n"),
		category: categories[item.category as number] ?? "message",
		code: item.code,
	}));
}

function handle(method: RpcMethod, params: any = {}): any {
	switch (method) {
		case "setCompilerOptions":
			options = {
				...defaultOptions,
				...(params.options ?? {}),
			};
			service = ts.createLanguageService(host, ts.createDocumentRegistry());
			return;
		case "setCode":
			code = String(params.code ?? "");
			codeVersion++;
			return;
		case "addLib": {
			const path = String(params.path);
			extraFiles.set(path, {
				content: String(params.content ?? ""),
				version: (extraFiles.get(path)?.version ?? 0) + 1,
			});
			return;
		}
		case "removeLib":
			extraFiles.delete(String(params.path));
			return;
		case "completions":
			return completions(Number(params.offset) || 0);
		case "completionDetails":
			return completionDetails(
				Number(params.offset) || 0,
				String(params.name ?? ""),
			);
		case "hover":
			return hover(Number(params.offset) || 0);
		case "diagnostics":
			return diagnostics();
	}
}

const scope = self as unknown as {
	addEventListener(
		type: string,
		listener: (event: MessageEvent<RpcRequest>) => void,
	): void;
	postMessage(message: RpcResponse): void;
};

scope.addEventListener("message", event => {
	const { id, method, params } = event.data;
	try {
		scope.postMessage({
			id,
			result: handle(method, params),
		});
	} catch (error) {
		scope.postMessage({
			id,
			error: error instanceof Error ? error.message : String(error),
		});
	}
});
