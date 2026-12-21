function maskStrings(line: string) {
	return line.replace(
		/"(?:[^"\\]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|\/\/.*$/g,
		match => " ".repeat(match.length),
	);
}

function normalize(line: string) {
	const parts: string[] = [];
	for (const match of line.matchAll(
		/"(?:[^"\\]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|\/\/.*$|[^\s]+/g,
	)) {
		parts.push(match[0]);
	}
	return parts
		.join(" ")
		.replace(/\s*:\s*/g, ": ")
		.replace(/\s*,\s*/g, ", ")
		.replace(/\s+}/g, " }")
		.trim();
}

export function formatCode(code: string, unit = "\t") {
	let depth = 0;
	const lines: string[] = [];
	for (const raw of code.split("\n")) {
		const trimmed = raw.trim();
		if (!trimmed) {
			lines.push("");
			continue;
		}
		const masked = maskStrings(trimmed);
		const leading = masked.match(/^[}\])]+/)?.[0].length ?? 0;
		lines.push(unit.repeat(Math.max(0, depth - leading)) + normalize(trimmed));
		const open = masked.match(/[{[(]/g)?.length ?? 0;
		const close = masked.match(/[}\])]/g)?.length ?? 0;
		depth = Math.max(0, depth + open - close);
	}
	return lines.join("\n");
}
