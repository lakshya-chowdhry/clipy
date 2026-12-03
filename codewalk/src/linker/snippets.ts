import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A few lines around `line` (1-based), for showing what a symbol looks like. */
export function readSnippet(root: string, path: string, line: number, before = 0, after = 8): { startLine: number; endLine: number; text: string } | null {
  try {
    const lines = readFileSync(join(root, path), "utf8").split("\n");
    const startLine = Math.max(1, line - before);
    const endLine = Math.min(lines.length, line + after);
    const text = lines
      .slice(startLine - 1, endLine)
      .map((l) => (l.length > 160 ? `${l.slice(0, 157)}...` : l))
      .join("\n");
    return { startLine, endLine, text };
  } catch {
    return null;
  }
}
