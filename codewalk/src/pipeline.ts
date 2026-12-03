import { resolve } from "node:path";
import { enhanceTour, resolveProvider, type ModelProvider } from "./generator/llm.js";
import { writeTourOutputs, type WriteResult } from "./generator/assets.js";
import { indexRepo, type RepoIndex } from "./linker/indexRepo.js";
import { parseArec, resolveArecPath } from "./parser/arec.js";
import { buildTour } from "./tour/build.js";
import type { ArecDocument, Tour } from "./types.js";

export interface GenerateOptions {
  /** recording.arec, or the folder that holds it. */
  arec: string;
  /** The repository the walkthrough is about. */
  repo: string;
  /** Where ARCHITECTURE_TOUR.md and .codewalk/ go. */
  out: string;
  /** Use a language model for the summary and titles. Needs a configured provider. */
  llm?: boolean;
  maxLinks?: number;
  /** Folders of the repository to leave out of the index, e.g. the tool's own folder. */
  exclude?: string[];
  /** For tests: skip config lookup and use this provider. */
  provider?: ModelProvider | null;
  fetchImpl?: typeof fetch;
}

export interface GenerateResult extends WriteResult {
  doc: ArecDocument;
  index: RepoIndex;
  elapsedMs: number;
}

export class UsageError extends Error {}

/** AREC + repository in; ARCHITECTURE_TOUR.md, tour.json and screenshots out. */
export async function generate(options: GenerateOptions): Promise<GenerateResult> {
  const started = Date.now();
  const arecFile = resolveArecPath(options.arec);
  const doc = parseArec(arecFile);
  const index = indexRepo(options.repo, { exclude: options.exclude });
  const outDir = resolve(options.out);

  let tour: Tour = buildTour(doc, index, { outDir, arecFile, maxLinks: options.maxLinks });

  if (options.llm) {
    let provider = options.provider;
    if (provider === undefined) {
      const resolved = await resolveProvider();
      provider = resolved.provider;
      if (!provider) {
        throw new UsageError(
          `${resolved.error ?? "No language model is configured."}\n` +
            "Pick one you run yourself, for example:\n" +
            "  export CLIPY_MODEL_PROVIDER=ollama\n  export CLIPY_MODEL=<a model you have pulled>\n" +
            "or leave out --llm to build the tour without a model.",
        );
      }
    }
    if (provider) {
      const enhanced = await enhanceTour(tour, provider, { fetchImpl: options.fetchImpl });
      tour = enhanced.warning ? { ...enhanced.tour, warnings: [...enhanced.tour.warnings, enhanced.warning] } : enhanced.tour;
    }
  }

  const written = writeTourOutputs(tour, doc, { outDir, repoRoot: index.root });
  return { ...written, doc, index, elapsedMs: Date.now() - started };
}
