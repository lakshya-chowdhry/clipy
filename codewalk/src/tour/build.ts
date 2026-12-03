import { posix, relative, sep } from "node:path";
import { linkText, type TextPass } from "../linker/match.js";
import type { RepoIndex } from "../linker/indexRepo.js";
import { clock, type ArecDocument, type Chapter, type FileLink, type Tour } from "../types.js";
import { buildChapterDrafts } from "./chapters.js";

const FILLER = /^(?:okay|ok|so|now|alright|all right|right|um|uh|well|and|then|yeah|hi|hey|hello)\b[,.\s]*/i;

function words(text: string, max: number): string {
  const parts = text.trim().split(/\s+/);
  return parts.length > max ? `${parts.slice(0, max).join(" ")}…` : parts.join(" ");
}

function phrase(spoken: string): string {
  let first = spoken.split(/(?<=[.!?])\s+/)[0] ?? "";
  for (let i = 0; i < 3 && FILLER.test(first); i++) first = first.replace(FILLER, "");
  first = first.replace(/[.!?]+$/, "").trim();
  return first ? words(first.charAt(0).toUpperCase() + first.slice(1), 8) : "";
}

function baseName(path: string): string {
  return posix.basename(path.replace(/\/$/, ""));
}

/** A chapter title without a model: what it is about (best linked file or symbol) plus what was said. */
export function deterministicTitle(index: number, spoken: string, links: FileLink[], hasMoment: boolean): string {
  const said = phrase(spoken);
  const top = links[0];
  if (index === 0 && !hasMoment) return said ? `Introduction: ${said}` : "Introduction";
  if (top) {
    const anchor = top.symbols[0] ? `${top.symbols[0].name} (${baseName(top.path)})` : top.path.endsWith("/") ? top.path : baseName(top.path);
    return said ? `${anchor}: ${said}` : anchor;
  }
  return said || `Part ${index + 1}`;
}

/** Folders touched most, for the summary: `packages/capture` rather than a file list. */
export function topAreas(chapters: Chapter[], limit = 5): string[] {
  const totals = new Map<string, number>();
  for (const chapter of chapters) {
    for (const link of chapter.links) {
      const parts = link.path.replace(/\/$/, "").split("/");
      const dirs = link.path.endsWith("/") ? parts : parts.slice(0, -1);
      if (!dirs.length) continue; // files in the repository root say nothing about which part of the code was covered
      const area = dirs.slice(0, 2).join("/");
      totals.set(area, (totals.get(area) ?? 0) + link.score);
    }
  }
  return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([area]) => area);
}

function summarize(doc: ArecDocument, chapters: Chapter[]): string {
  const parts: string[] = [];
  parts.push(`A ${clock(doc.durationMs)} walkthrough in ${chapters.length} chapter${chapters.length === 1 ? "" : "s"}.`);
  if (doc.description) parts.push(doc.description.replace(/[.!?]*$/, ".") );
  const opening = doc.segments.slice(0, 2).map((s) => s.text).join(" ");
  if (opening) parts.push(`It opens: “${words(opening, 40)}”`);
  const areas = topAreas(chapters);
  if (areas.length) parts.push(`Most of the time is spent in ${areas.map((a) => `\`${a}\``).join(", ")}.`);
  return parts.join(" ");
}

export interface BuildOptions {
  /** Folder the outputs will be written to; paths in the tour are stored relative to it. */
  outDir: string;
  /** Path of the AREC file that was parsed. */
  arecFile: string;
  maxLinks?: number;
  snippets?: boolean;
}

const posixRel = (from: string, to: string) => relative(from, to).split(sep).join("/") || ".";

/** Link a parsed AREC to a repository index and produce the unified tour. */
export function buildTour(doc: ArecDocument, index: RepoIndex, options: BuildOptions): Tour {
  const drafts = buildChapterDrafts(doc);

  const chapters: Chapter[] = drafts.map((draft, i) => {
    const spoken = draft.segments.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
    const passes: TextPass[] = [{ text: spoken, weight: 1, label: "said" }];
    if (draft.moment?.reason) passes.push({ text: draft.moment.reason, weight: 1.5, label: "caption" });
    const labels = doc.clickLabels.filter((c) => c.timeMs >= draft.startMs && c.timeMs < draft.endMs).map((c) => c.label);
    if (labels.length) passes.push({ text: labels.join(". "), weight: 1.5, label: "visible" });

    const links = linkText(index, passes, { maxLinks: options.maxLinks ?? 4, snippets: options.snippets ?? true });
    return {
      id: `c${String(i + 1).padStart(2, "0")}`,
      index: i,
      title: deterministicTitle(i, spoken, links, !!draft.moment),
      startMs: draft.startMs,
      endMs: draft.endMs,
      timestamp: clock(draft.startMs),
      spoken,
      moment: draft.moment,
      screenshot: draft.moment?.frame ?? null,
      blurb: null,
      links,
    };
  });

  return {
    version: 1,
    title: doc.title,
    mode: "deterministic",
    source: {
      arec: posixRel(options.outDir, options.arecFile),
      durationMs: doc.durationMs,
      recordingId: doc.recordingId,
      description: doc.description,
    },
    repo: { root: posixRel(options.outDir, index.root), fileCount: index.files.length },
    summary: summarize(doc, chapters),
    chapters,
    transcript: doc.segments,
    warnings: [...doc.warnings, ...doc.gaps.map((g) => `AREC capture gap: ${g}`)],
  };
}
