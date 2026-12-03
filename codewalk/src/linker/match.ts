import type { FileLink, SymbolRef } from "../types.js";
import type { IndexedFile, RepoIndex } from "./indexRepo.js";
import { readSnippet } from "./snippets.js";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** File stems that exist in almost every project: they only count when spoken as a path or tied to a symbol. */
const GENERIC_STEMS = new Set(["index", "main", "mod", "lib", "types", "type", "utils", "util", "test", "tests", "readme", "package", "license", "app", "cli", "setup", "common", "helpers"]);
/** Folder names that say nothing about where in the project we are. */
const GENERIC_DIRS = new Set(["src", "test", "tests", "packages", "lib", "github", "app", "dist", "build", "scripts"]);

/** Function words: a run of words that starts or ends with one is a sentence fragment, not an identifier. */
const STOPWORDS = new Set(["a", "an", "the", "and", "or", "but", "for", "of", "in", "on", "at", "to", "by", "with", "from", "is", "are", "it", "its", "as", "so", "then", "this", "that", "we", "i"]);

const FILE_EXT = "ts|tsx|js|mjs|cjs|jsx|json|md|yml|yaml|rs|py|go|java|kt|toml|sh|html|css|swift|rb|c|h|cpp";

export interface Lookup {
  stems: Map<string, IndexedFile[]>;
  bases: Map<string, IndexedFile[]>;
  symbols: Map<string, Array<{ file: IndexedFile; symbol: SymbolRef }>>;
  /** squashed folder name -> distinct folder paths with that name */
  dirs: Map<string, Set<string>>;
  /** folder path -> number of indexed files below it */
  dirSizes: Map<string, number>;
}

const cache = new WeakMap<RepoIndex, Lookup>();

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildLookup(index: RepoIndex): Lookup {
  const hit = cache.get(index);
  if (hit) return hit;
  const lookup: Lookup = { stems: new Map(), bases: new Map(), symbols: new Map(), dirs: new Map(), dirSizes: new Map() };
  for (const file of index.files) {
    const stem = squash(file.stem);
    if (stem.length >= 3 && !GENERIC_STEMS.has(stem)) push(lookup.stems, stem, file);
    push(lookup.bases, file.base.toLowerCase(), file);
    for (const symbol of file.symbols) {
      const key = squash(symbol.name);
      if (key.length >= 5) push(lookup.symbols, key, { file, symbol });
    }
    file.dirs.forEach((dir, i) => {
      const dirPath = file.dirs.slice(0, i + 1).join("/");
      lookup.dirSizes.set(dirPath, (lookup.dirSizes.get(dirPath) ?? 0) + 1);
      const key = squash(dir);
      if (key.length < 4 || GENERIC_DIRS.has(key)) return;
      const set = lookup.dirs.get(key) ?? new Set<string>();
      set.add(file.dirs.slice(0, i + 1).join("/"));
      lookup.dirs.set(key, set);
    });
  }
  cache.set(index, lookup);
  return lookup;
}

/** Undo the way speech-to-text writes file names: "ci dot yml", "packages slash capture". */
export function normalizeSpoken(text: string): string {
  return text
    .replace(new RegExp(`\\b([\\w-]+)\\s+dot\\s+(${FILE_EXT})\\b`, "gi"), "$1.$2")
    .replace(/(\w)\s+slash\s+(\w)/gi, "$1/$2");
}

export interface TextPass {
  text: string;
  /** How much to trust this text: captions and on-screen labels are stronger evidence than speech. */
  weight: number;
  /** How the evidence is described to the reader. */
  label: "said" | "caption" | "visible";
}

export interface LinkOptions {
  maxLinks?: number;
  minScore?: number;
  /** Read snippets from disk. Turn off in tests that only care about scores. */
  snippets?: boolean;
}

interface Hit {
  weight: number;
  count: number;
  label: string;
}

interface Candidate {
  file: IndexedFile;
  hits: Map<string, Hit>;
  /** Symbols that were mentioned, with how strongly and in what order. */
  symbols: Map<string, { symbol: SymbolRef; weight: number; order: number }>;
}

const WEIGHTS = { fullPath: 12, baseWithExt: 9, symbol: 6, symbolPlainWord: 2.5, stemMulti: 7, stemSingle: 2.5 };

/** `planMoments`, `write_arec` and `H264Encoder` are distinctive; `Transcript` is just an English word. */
const isCompound = (name: string) => /[a-z][A-Z]|_|[0-9]/.test(name);
const MAX_AMBIGUITY = 12;
const RELATIVE_CUTOFF = 0.5;

const kindRank = (kind: string) => (kind === "function" || kind === "class" ? 0 : 1);

/** Link one stretch of narration (plus optional captions and labels) to files in the repository. */
export function linkText(index: RepoIndex, passes: TextPass[], options: LinkOptions = {}): FileLink[] {
  const { maxLinks = 4, minScore = 3.5, snippets = true } = options;
  const lookup = buildLookup(index);
  const candidates = new Map<string, Candidate>();
  const mentionedDirs = new Map<string, string>();

  let order = 0;
  const credit = (file: IndexedFile, key: string, weight: number, label: string, symbol?: SymbolRef) => {
    let candidate = candidates.get(file.path);
    if (!candidate) {
      candidate = { file, hits: new Map(), symbols: new Map() };
      candidates.set(file.path, candidate);
    }
    const hit = candidate.hits.get(key);
    if (hit) {
      hit.count += 1;
      hit.weight = Math.max(hit.weight, weight);
    } else {
      candidate.hits.set(key, { weight, count: 1, label });
    }
    if (symbol) {
      const known = candidate.symbols.get(symbol.name);
      if (known) known.weight = Math.max(known.weight, weight);
      else candidate.symbols.set(symbol.name, { symbol, weight, order: order++ });
    }
  };

  for (const pass of passes) {
    const text = normalizeSpoken(pass.text);
    const verb = pass.label;

    // 1. Things that are written like paths: packages/capture/src/ffmpegArgs.ts, mod.rs, ci.yml
    const pathLike = text.match(new RegExp(`[\\w.@-]+(?:/[\\w.@-]+)+/?|[\\w-]+\\.(?:${FILE_EXT})\\b`, "gi")) ?? [];
    for (const raw of pathLike) {
      const token = raw.replace(/^\.\//, "").replace(/\/$/, "").toLowerCase();
      if (token.includes("/")) {
        const matches = index.files.filter((f) => f.path.toLowerCase() === token || f.path.toLowerCase().endsWith(`/${token}`));
        for (const file of matches) credit(file, `path:${file.path}`, WEIGHTS.fullPath * pass.weight, `${verb} the path ${raw}`);
        if (!matches.length) {
          const dir = index.files.find((f) => f.path.toLowerCase().startsWith(`${token}/`));
          if (dir) mentionedDirs.set(token, `${verb} the folder ${raw}`);
        }
      } else {
        const matches = lookup.bases.get(token) ?? [];
        if (matches.length && matches.length <= MAX_AMBIGUITY) {
          for (const file of matches) credit(file, `base:${file.path}`, (WEIGHTS.baseWithExt * pass.weight) / matches.length, `${verb} ${raw}`);
        }
      }
    }

    // 2. Plain words and short runs of words: "plan moments" -> planMoments, "ffmpeg args" -> ffmpegArgs.ts
    const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= 3 && i + n <= words.length; n++) {
        const run = words.slice(i, i + n);
        if (n > 1 && (STOPWORDS.has(run[0]) || STOPWORDS.has(run[n - 1]))) continue;
        const phrase = run.join(" ");
        const keys = new Set([squash(phrase)]);
        if (n === 1 && words[i].endsWith("s")) keys.add(squash(words[i].slice(0, -1)));
        for (const key of keys) {
          if (key.length < (n === 1 ? 5 : 6)) continue;

          const symbols = lookup.symbols.get(key);
          if (symbols && symbols.length <= MAX_AMBIGUITY) {
            for (const { file, symbol } of symbols) {
              const base = isCompound(symbol.name) ? WEIGHTS.symbol : WEIGHTS.symbolPlainWord;
              credit(file, `sym:${symbol.name}`, (base * pass.weight) / Math.sqrt(symbols.length), `${verb} "${phrase}" (${symbol.kind} ${symbol.name})`, symbol);
            }
          }
          const stems = lookup.stems.get(key);
          if (stems && stems.length <= MAX_AMBIGUITY && (n > 1 || stems.length === 1)) {
            const base = n > 1 ? WEIGHTS.stemMulti : WEIGHTS.stemSingle;
            for (const file of stems) credit(file, `stem:${file.path}`, (base * pass.weight) / stems.length, `${verb} "${phrase}" (${file.base})`);
          }
          const dirs = lookup.dirs.get(key);
          if (dirs && dirs.size <= 3 && !mentionedDirs.has(key)) mentionedDirs.set(key, `${verb} the "${phrase}" folder`);
        }
      }
    }
  }

  const dirKeys = new Set([...mentionedDirs.keys()].map((d) => squash(d.split("/").pop() ?? d)));

  /** Mentioned folders a file lives in, each with how much that says: a folder of 20 files is specific, one of 400 is not. */
  const folderContext = (file: IndexedFile): Array<{ dir: string; bonus: number }> =>
    file.dirs
      .map((name, i) => ({ name, path: file.dirs.slice(0, i + 1).join("/") }))
      .filter(({ name }) => dirKeys.has(squash(name)))
      .map(({ path }) => {
        const size = lookup.dirSizes.get(path) ?? 0;
        return { dir: path, bonus: size <= 40 ? 1.5 : size <= 150 ? 0.75 : 0 };
      });

  const evidenceFor = (candidate: Candidate): string[] => {
    const lines = [...candidate.hits.values()].sort((a, b) => b.weight - a.weight).map((h) => h.label);
    const context = folderContext(candidate.file).filter((c) => c.bonus >= 0.75);
    if (context.length) lines.push(`it lives in ${context.map((c) => c.dir).join(" and ")}, which you talked about`);
    return lines;
  };

  const scored = [...candidates.values()].map((candidate) => {
    let score = 0;
    for (const hit of candidate.hits.values()) score += hit.weight * Math.min(1 + 0.25 * (hit.count - 1), 2);
    score += Math.min(3, folderContext(candidate.file).reduce((sum, c) => sum + c.bonus, 0));
    return { candidate, score };
  });

  scored.sort((a, b) => b.score - a.score || a.candidate.file.dirs.length - b.candidate.file.dirs.length || a.candidate.file.path.localeCompare(b.candidate.file.path));

  // A link has to be a real contender: at least half as convincing as the best one.
  const cutoff = Math.max(minScore, (scored[0]?.score ?? 0) * RELATIVE_CUTOFF);
  const links: FileLink[] = [];
  for (const { candidate, score } of scored) {
    if (score < cutoff || links.length >= maxLinks) continue;
    const symbols = [...candidate.symbols.values()]
      .sort((a, b) => b.weight - a.weight || kindRank(a.symbol.kind) - kindRank(b.symbol.kind) || a.order - b.order)
      .map((s) => s.symbol);
    const snippet = snippets && symbols[0] ? readSnippet(index.root, candidate.file.path, symbols[0].line) : null;
    links.push({ path: candidate.file.path, score: Math.round(score * 100) / 100, evidence: evidenceFor(candidate).slice(0, 4), symbols, snippet });
  }

  // With little to show for the files, fall back to the folders that were talked about.
  if (links.length < 2) {
    for (const [name, why] of mentionedDirs) {
      if (links.length >= 2) break;
      const dir = name.includes("/") ? name : [...(lookup.dirs.get(squash(name)) ?? [])].sort((a, b) => a.length - b.length)[0];
      if (!dir || links.some((l) => l.path.startsWith(`${dir}/`))) continue;
      links.push({ path: `${dir}/`, score: 2.5, evidence: [why], symbols: [], snippet: null });
    }
  }
  return links;
}
