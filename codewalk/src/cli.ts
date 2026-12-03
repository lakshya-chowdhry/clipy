import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ArecError } from "./parser/arec.js";
import { generate, UsageError, type GenerateResult } from "./pipeline.js";

const HELP = `codewalk: turn a screen walkthrough of a codebase into an onboarding guide

Usage:
  codewalk demo [--out <dir>] [--llm]
      Run the whole pipeline on a bundled sample recording of this repository.
      No microphone, no network, no API key.

  codewalk generate --arec <recording.arec | folder> [--repo <dir>] [--out <dir>] [--llm] [--max-links <n>]
      Build ARCHITECTURE_TOUR.md and .codewalk/tour.json from an AREC.
      --repo   repository the walkthrough is about (default: current folder)
      --out    where to write the outputs (default: the repository)
      --llm    write the summary and chapter titles with a model (set CLIPY_MODEL_PROVIDER and CLIPY_MODEL)

  codewalk --help
`;

/** The repository that holds this package: codewalk/dist/cli.js -> codewalk/ -> repo root. */
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const demoFixture = fileURLToPath(new URL("../fixtures/clipy-tour", import.meta.url));

function report(result: GenerateResult, label: string): void {
  const rel = (p: string) => relative(process.cwd(), p) || ".";
  const { tour } = result;
  const linked = tour.chapters.filter((c) => c.links.length > 0).length;
  console.log(`${label}: ${tour.chapters.length} chapters (${linked} linked to repository files), ${result.copiedFrames} screenshots, ${result.index.files.length} files indexed via ${result.index.source}.`);
  console.log("");
  for (const chapter of tour.chapters) {
    const top = chapter.links[0];
    console.log(`  ${chapter.timestamp.padStart(5)}  ${chapter.title.slice(0, 64).padEnd(64)}  ${top ? top.path : "(no file matched)"}`);
  }
  console.log("");
  console.log(`  ${rel(result.markdownPath)}`);
  console.log(`  ${rel(result.tourJsonPath)}`);
  for (const warning of tour.warnings) console.log(`  note: ${warning}`);
  console.log(`\nDone in ${(result.elapsedMs / 1000).toFixed(1)}s (${tour.mode === "llm" ? "language model" : "no model"}).`);
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return command ? 0 : 2;
  }

  try {
    switch (command) {
      case "demo": {
        const { values } = parseArgs({ args: rest, options: { out: { type: "string" }, llm: { type: "boolean" } } });
        const out = resolve(values.out ?? fileURLToPath(new URL("../examples/clipy-demo", import.meta.url)));
        const result = await generate({ arec: demoFixture, repo: repoRoot, out, llm: values.llm, exclude: ["codewalk"] });
        report(result, "Demo");
        return 0;
      }
      case "generate": {
        const { values } = parseArgs({
          args: rest,
          options: { arec: { type: "string" }, repo: { type: "string" }, out: { type: "string" }, llm: { type: "boolean" }, "max-links": { type: "string" } },
        });
        if (!values.arec) throw new UsageError("generate needs --arec <recording.arec or its folder>.");
        const repo = resolve(values.repo ?? ".");
        const maxLinks = values["max-links"] ? Number(values["max-links"]) : undefined;
        if (maxLinks !== undefined && (!Number.isInteger(maxLinks) || maxLinks < 1)) throw new UsageError("--max-links must be a whole number of at least 1.");
        const result = await generate({ arec: values.arec, repo, out: values.out ?? repo, llm: values.llm, maxLinks });
        report(result, "Tour");
        return 0;
      }
      default:
        console.error(`Unknown command "${command}".\n`);
        console.error(HELP);
        return 2;
    }
  } catch (error) {
    if (error instanceof UsageError || error instanceof ArecError) {
      console.error(error.message);
      return 2;
    }
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    throw error;
  }
}
