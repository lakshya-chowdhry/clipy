import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, posix, resolve, sep } from "node:path";
import type { SymbolRef } from "../types.js";
import { extractSymbols, LANGUAGES } from "./symbols.js";

export interface IndexedFile {
  /** POSIX path relative to the repo root. */
  path: string;
  /** File name without extension. */
  stem: string;
  base: string;
  dirs: string[];
  language: string | null;
  symbols: SymbolRef[];
}

export interface RepoIndex {
  root: string;
  files: IndexedFile[];
  /** How the file list was produced. */
  source: "git" | "walk";
}

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", "target", "out", ".next", ".turbo", ".venv", "venv", "__pycache__", "coverage", ".codewalk", "vendor"]);
const SKIP_FILES = /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock|Cargo\.lock|poetry\.lock|go\.sum)$|\.(?:png|jpe?g|gif|webp|ico|icns|svg|pdf|woff2?|ttf|otf|mp4|webm|mov|zip|gz|tar|wasm|onnx|bin)$|\.min\.(?:js|css)$/i;
const MAX_FILES = 20_000;
const MAX_SYMBOL_BYTES = 400_000;

function gitFiles(root: string): string[] | null {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

function walk(root: string): string[] {
  const out: string[] = [];
  const visit = (dir: string, prefix: string) => {
    if (out.length >= MAX_FILES) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") && entry.isDirectory() && entry.name !== ".github") continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) visit(join(dir, entry.name), prefix ? `${prefix}/${entry.name}` : entry.name);
      } else if (entry.isFile()) {
        out.push(prefix ? `${prefix}/${entry.name}` : entry.name);
      }
    }
  };
  visit(root, "");
  return out;
}

/**
 * Index a repository: `git ls-files` (tracked and untracked-but-not-ignored),
 * or a directory walk when the folder is not a Git repo or git is missing.
 * `exclude` drops folders (paths relative to the root) from the index.
 */
export function indexRepo(rootInput: string, options: { exclude?: string[] } = {}): RepoIndex {
  const root = resolve(rootInput);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`Not a directory: ${rootInput}`);

  const fromGit = gitFiles(root);
  const source: RepoIndex["source"] = fromGit ? "git" : "walk";
  const exclude = (options.exclude ?? []).map((e) => (e.endsWith("/") ? e : `${e}/`));
  const listed = (fromGit ?? walk(root)).map((p) => p.split(sep).join("/")).filter((p) => !exclude.some((e) => p.startsWith(e)));

  const files: IndexedFile[] = [];
  for (const path of listed.slice(0, MAX_FILES)) {
    if (SKIP_FILES.test(path) || path.split("/").some((part) => SKIP_DIRS.has(part))) continue;
    const full = join(root, path);
    let size = 0;
    try {
      const stat = statSync(full);
      if (!stat.isFile()) continue;
      size = stat.size;
    } catch {
      continue;
    }
    const base = posix.basename(path);
    const ext = extname(base).slice(1).toLowerCase();
    const language = LANGUAGES[ext] ?? null;
    let symbols: SymbolRef[] = [];
    if (language && size > 0 && size <= MAX_SYMBOL_BYTES) {
      try {
        symbols = extractSymbols(readFileSync(full, "utf8"), language);
      } catch {
        symbols = [];
      }
    }
    files.push({ path, stem: ext ? base.slice(0, -(ext.length + 1)) : base, base, dirs: path.split("/").slice(0, -1), language, symbols });
  }
  return { root, files, source };
}
