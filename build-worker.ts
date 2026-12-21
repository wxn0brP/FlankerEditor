import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import esbuild from "esbuild";

const libDir = resolve("node_modules/typescript-ls/lib");
const available = new Map<string, string>();
for (const name of readdirSync(libDir)) {
	if (name.startsWith("lib.") && name.endsWith(".d.ts"))
		available.set(name, readFileSync(resolve(libDir, name), "utf8"));
}

const needed = new Set<string>();
function collect(name: string) {
	if (needed.has(name)) return;
	const content = available.get(name);
	if (content === undefined) return;
	needed.add(name);
	for (const match of content.matchAll(/\/\/\/ <reference lib="([^"]+)"\s*\/>/g))
		collect(`lib.${match[1]}.d.ts`);
}
collect("lib.es2022.full.d.ts");

const libs = Object.fromEntries(
	[ ...needed ].map(name => [ name, available.get(name)! ]),
);
const virtualModule = `export default ${JSON.stringify(libs)};`;

await esbuild.build({
	entryPoints: [ "src/ts/worker.ts" ],
	outfile: "dist/ts.worker.js",
	bundle: true,
	format: "iife",
	platform: "browser",
	target: "es2022",
	minify: true,
	define: { process: "undefined" },
	plugins: [
		{
			name: "ts-libs",
			setup(build) {
				build.onResolve({ filter: /^ts-libs$/ }, () => ({
					path: "ts-libs",
					namespace: "ts-libs",
				}));
				build.onLoad({ filter: /.*/, namespace: "ts-libs" }, () => ({
					contents: virtualModule,
					loader: "js",
				}));
			},
		},
	],
});
