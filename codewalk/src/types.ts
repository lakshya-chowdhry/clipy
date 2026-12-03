import { z } from "zod";

/** One piece of the transcript, in recording time. */
export const segmentSchema = z.object({
  startMs: z.number(),
  endMs: z.number(),
  text: z.string(),
});
export type Segment = z.infer<typeof segmentSchema>;

export const MOMENT_SOURCES = ["flare", "draw", "fused", "click", "hover", "spoken", "narration", "unknown"] as const;
export type MomentSource = (typeof MOMENT_SOURCES)[number];

/** A key moment from the AREC: a point worth a screenshot. */
export const momentSchema = z.object({
  timestampMs: z.number(),
  frameTimeMs: z.number(),
  source: z.enum(MOMENT_SOURCES),
  reason: z.string(),
  /** Frame path relative to the AREC's folder, e.g. `frames/000000020223.jpg`. */
  frame: z.string().nullable(),
  pointer: z.object({ x: z.number(), y: z.number() }).nullable(),
});
export type Moment = z.infer<typeof momentSchema>;

/** A click, with the accessibility label of what was clicked when Clipy had one. */
export interface ClickLabel {
  timeMs: number;
  label: string;
}

export interface ArecDocument {
  /** Folder that holds recording.arec and frames/. */
  dir: string;
  title: string;
  description: string | null;
  recordingId: string | null;
  status: string | null;
  durationMs: number;
  moments: Moment[];
  /** Transcript segments as recorded (word-sized on macOS). */
  rawSegments: Segment[];
  /** The same speech regrouped into sentences. */
  segments: Segment[];
  clickLabels: ClickLabel[];
  /** Capture gaps the AREC reported (missing transcript, no frames, and so on). */
  gaps: string[];
  warnings: string[];
}

export const symbolSchema = z.object({ name: z.string(), kind: z.string(), line: z.number() });
export type SymbolRef = z.infer<typeof symbolSchema>;

export const fileLinkSchema = z.object({
  path: z.string(),
  score: z.number(),
  /** Why this file matched, in plain words. */
  evidence: z.array(z.string()),
  symbols: z.array(symbolSchema),
  snippet: z.object({ startLine: z.number(), endLine: z.number(), text: z.string() }).nullable(),
});
export type FileLink = z.infer<typeof fileLinkSchema>;

export const chapterSchema = z.object({
  id: z.string(),
  index: z.number(),
  title: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  /** `MM:SS`, or `H:MM:SS` for long recordings. */
  timestamp: z.string(),
  spoken: z.string(),
  moment: momentSchema.nullable(),
  /** Screenshot path: relative to the AREC folder before assets are copied, relative to `.codewalk/` after. */
  screenshot: z.string().nullable(),
  /** One or two sentences of context. Only LLM mode writes it. */
  blurb: z.string().nullable().default(null),
  links: z.array(fileLinkSchema),
});
export type Chapter = z.infer<typeof chapterSchema>;

export const tourSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  mode: z.enum(["deterministic", "llm"]),
  source: z.object({
    arec: z.string(),
    durationMs: z.number(),
    recordingId: z.string().nullable(),
    description: z.string().nullable(),
  }),
  repo: z.object({ root: z.string(), fileCount: z.number() }),
  summary: z.string(),
  chapters: z.array(chapterSchema),
  transcript: z.array(segmentSchema),
  warnings: z.array(z.string()),
});
export type Tour = z.infer<typeof tourSchema>;

/** `MM:SS` (or `H:MM:SS`) for a recording time in milliseconds. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
