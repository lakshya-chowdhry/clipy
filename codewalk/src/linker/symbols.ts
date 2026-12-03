import type { SymbolRef } from "../types.js";

export const LANGUAGES: Record<string, string> = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  py: "python", go: "go", rs: "rust", java: "java", kt: "kotlin", rb: "ruby",
  swift: "swift", cs: "csharp", php: "php", c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp",
  vue: "javascript", svelte: "javascript", sh: "shell",
};

type Rule = { re: RegExp; kind: string; group?: number };

const TS_JS: Rule[] = [
  { re: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, kind: "function" },
  { re: /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, kind: "class" },
  { re: /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/, kind: "interface" },
  { re: /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*[=<]/, kind: "type" },
  { re: /^\s*(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/, kind: "enum" },
  { re: /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/, kind: "const" },
];

const RULES: Record<string, Rule[]> = {
  typescript: TS_JS,
  javascript: TS_JS,
  python: [
    { re: /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, kind: "function" },
    { re: /^\s*class\s+([A-Za-z_]\w*)/, kind: "class" },
  ],
  go: [
    { re: /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, kind: "function" },
    { re: /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)/, kind: "type" },
  ],
  rust: [
    { re: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/, kind: "function" },
    { re: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)/, kind: "type" },
  ],
  java: [
    { re: /^\s*(?:public|protected|private)?\s*(?:abstract\s+|final\s+|static\s+)*(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/, kind: "class" },
    { re: /^\s*(?:public|protected|private)\s+(?:static\s+)?[\w<>\[\],\s]+\s+([a-z_]\w*)\s*\([^;]*$/, kind: "method" },
  ],
  kotlin: [
    { re: /^\s*(?:(?:public|private|internal|suspend|override)\s+)*fun\s+(?:<[^>]*>\s*)?([A-Za-z_]\w*)/, kind: "function" },
    { re: /^\s*(?:data\s+|sealed\s+|abstract\s+)?(?:class|object|interface)\s+([A-Za-z_]\w*)/, kind: "class" },
  ],
  ruby: [
    { re: /^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/, kind: "function" },
    { re: /^\s*(?:class|module)\s+([A-Z]\w*)/, kind: "class" },
  ],
  swift: [
    { re: /^\s*(?:public\s+|private\s+|internal\s+|open\s+)?func\s+([A-Za-z_]\w*)/, kind: "function" },
    { re: /^\s*(?:public\s+|private\s+|final\s+)?(?:class|struct|enum|protocol)\s+([A-Za-z_]\w*)/, kind: "type" },
  ],
};

/** Names that appear everywhere and tell the linker nothing. */
const NOISE = new Set(["main", "test", "init", "new", "default", "get", "set", "run", "setup", "index", "constructor", "render"]);

/** Extract top-level-ish symbol definitions with regexes: no parser, no native dependency. */
export function extractSymbols(text: string, language: string): SymbolRef[] {
  const rules = RULES[language];
  if (!rules) return [];
  const symbols: SymbolRef[] = [];
  const seen = new Set<string>();
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 400) continue;
    for (const rule of rules) {
      const match = rule.re.exec(line);
      const name = match?.[rule.group ?? 1];
      if (!name || name.length < 3 || NOISE.has(name.toLowerCase())) continue;
      const key = `${name}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      symbols.push({ name, kind: rule.kind, line: i + 1 });
      break;
    }
  }
  return symbols;
}
