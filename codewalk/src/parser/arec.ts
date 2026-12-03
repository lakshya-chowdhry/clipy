import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { ArecDocument, Moment, MomentSource, Segment } from "../types.js";
import { groupSegments } from "./segments.js";
import { readClickLabels, readFramesSidecar, readMetadataSidecar, readTranscriptSidecar } from "./sidecars.js";

/** Evidence labels the desktop app writes, mapped back to their moment source. */
const EVIDENCE_SOURCES: Array<[RegExp, MomentSource]> = [
  [/^Flare highlight/i, "flare"],
  [/^Pen drawing/i, "draw"],
  [/^Spoken reference fused/i, "fused"],
  [/^Click/i, "click"],
  [/^Pointer rest/i, "hover"],
  [/^Spoken reference/i, "spoken"],
  [/^Narration mark/i, "narration"],
];

export class ArecError extends Error {}

/** Accepts the path of recording.arec or of the folder that holds it. */
export function resolveArecPath(input: string): string {
  const path = resolve(input);
  if (!existsSync(path)) throw new ArecError(`Not found: ${input}`);
  if (statSync(path).isDirectory()) {
    const file = join(path, "recording.arec");
    if (!existsSync(file)) throw new ArecError(`No recording.arec in ${input}`);
    return file;
  }
  return path;
}

/** Splits the document into `## ` sections. Text before the first one is returned under the empty key. */
function sections(text: string): Map<string, string> {
  const map = new Map<string, string>();
  let name = "";
  let buffer: string[] = [];
  let inFence = false;
  const flush = () => map.set(name, (map.get(name) ?? "") + buffer.join("\n"));
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) inFence = !inFence;
    const heading = !inFence ? /^## (.+?)\s*$/.exec(line) : null;
    if (heading) {
      flush();
      name = heading[1];
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  flush();
  return map;
}

function field(metadata: string, label: string): string | null {
  const match = new RegExp(`^- ${label}:\\s*(.+)$`, "m").exec(metadata);
  return match ? match[1].trim() : null;
}

function parseMoments(section: string): Moment[] {
  const moments: Moment[] = [];
  // Each moment is a `### <time>` block.
  const blocks = section.split(/^### .+$/m).slice(1);
  for (const block of blocks) {
    const when = /^- Moment:\s*(\d+) ms;(?: frame requested at (\d+) ms;)?(?: extracted frame: [\d:.]+ \((\d+) ms\))?/m.exec(block);
    if (!when) continue;
    const timestampMs = Number(when[1]);
    const evidence = /^- Evidence:\s*(.+)$/m.exec(block)?.[1]?.trim() ?? "";
    const source = EVIDENCE_SOURCES.find(([pattern]) => pattern.test(evidence))?.[1] ?? "unknown";
    const reason = /^- Reason \(recording evidence\):\s*(.*)$/m.exec(block)?.[1]?.trim() ?? "";
    const pointer = /^- Pointer at frame[^:]*:\s*x=([\d.-]+),\s*y=([\d.-]+)/m.exec(block);
    const frame = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(block)?.[1] ?? null;
    moments.push({
      timestampMs,
      frameTimeMs: when[3] ? Number(when[3]) : when[2] ? Number(when[2]) : timestampMs,
      source,
      reason,
      frame,
      pointer: pointer ? { x: Number(pointer[1]), y: Number(pointer[2]) } : null,
    });
  }
  return moments;
}

/** Transcript lines look like `> 9270–9515 ms: Okay`. Accepts a hyphen for the dash too. */
function parseTranscript(section: string): Segment[] {
  const out: Segment[] = [];
  for (const line of section.split("\n")) {
    const match = /^>\s*(\d+)\s*[–-]\s*(\d+)\s*ms:\s?(.*)$/.exec(line);
    if (match) out.push({ startMs: Number(match[1]), endMs: Number(match[2]), text: match[3] });
  }
  return out;
}

function parseGaps(section: string): string[] {
  return section
    .split("\n")
    .map((l) => /^- (.+)$/.exec(l)?.[1]?.trim())
    .filter((l): l is string => !!l && !/^No general visual analysis/i.test(l));
}

/**
 * Parse a Clipy `recording.arec` (spec 1.4) into structured data.
 *
 * The JSON sidecars next to it (`transcript.json`, `frames.json`,
 * `metadata.json`) are preferred when present because they carry exact
 * numbers; the Markdown is the fallback, so a lone `.arec` file still works.
 */
export function parseArec(input: string): ArecDocument {
  const file = resolveArecPath(input);
  const dir = dirname(file);
  const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const warnings: string[] = [];

  if (!/^<!--\s*arec\b/.test(text)) warnings.push(`${basename(file)} has no AREC identity comment; parsing it as best as possible.`);

  const parts = sections(text);
  const title = /^# (.+)$/m.exec(parts.get("") ?? "")?.[1]?.trim() ?? "Untitled walkthrough";
  const metadata = parts.get("Metadata") ?? "";

  const meta = readMetadataSidecar(dir);
  const durationText = field(metadata, "Duration");
  const durationFromText = durationText ? Number(/(\d+)/.exec(durationText)?.[1]) : null;
  let durationMs = meta?.durationMs ?? (durationFromText && Number.isFinite(durationFromText) ? durationFromText : 0);

  const sidecarTranscript = readTranscriptSidecar(dir);
  const markdownTranscript = parseTranscript(parts.get("Transcript") ?? "");
  const rawSegments = sidecarTranscript?.segments.length ? sidecarTranscript.segments : markdownTranscript;
  const sidecarGaps = sidecarTranscript?.gaps ?? [];

  const sidecarMoments = readFramesSidecar(dir);
  const markdownMoments = parseMoments(parts.get("Important moments and screenshots") ?? "");
  let moments = markdownMoments.length ? markdownMoments : (sidecarMoments ?? []);
  // The Markdown knows the evidence source; the sidecar is authoritative for numbers. Merge by timestamp.
  if (markdownMoments.length && sidecarMoments?.length) {
    const byTime = new Map(sidecarMoments.map((m) => [m.timestampMs, m]));
    moments = markdownMoments.map((m) => {
      const s = byTime.get(m.timestampMs);
      return s ? { ...m, frameTimeMs: s.frameTimeMs, frame: s.frame ?? m.frame, pointer: s.pointer ?? m.pointer } : m;
    });
  }
  moments = [...moments].sort((a, b) => a.timestampMs - b.timestampMs);

  for (const moment of moments) {
    if (moment.frame && !existsSync(join(dir, moment.frame))) {
      warnings.push(`Screenshot listed but missing on disk: ${moment.frame}`);
      moment.frame = null;
    }
  }

  if (!durationMs) {
    durationMs = Math.max(0, ...rawSegments.map((s) => s.endMs), ...moments.map((m) => m.timestampMs));
    warnings.push("The AREC has no duration; using the last timestamp it contains.");
  }
  if (!rawSegments.length) warnings.push("No transcript found: chapters will be built from moments only.");
  if (!moments.length) warnings.push("No key moments found: chapters will be built from the transcript only.");

  const gaps = [...parseGaps(parts.get("Capture gaps") ?? ""), ...sidecarGaps.filter((g) => !parseGaps(parts.get("Capture gaps") ?? "").includes(g))];
  const description = /^- Description \(stated by the recorder\):\s*(.+)$/m.exec(metadata)?.[1]?.trim() ?? null;

  return {
    dir,
    title,
    description,
    recordingId: meta?.recordingId ?? field(metadata, "Recording id"),
    status: field(metadata, "Status"),
    durationMs,
    moments,
    rawSegments,
    segments: groupSegments(rawSegments),
    clickLabels: readClickLabels(dir),
    gaps,
    warnings,
  };
}
