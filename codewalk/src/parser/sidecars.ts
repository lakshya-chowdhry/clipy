import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Moment, MomentSource, Segment } from "../types.js";
import { MOMENT_SOURCES } from "../types.js";

function readJson(path: string): unknown {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** `transcript.json`: `{ through_ms, segments: [{ startMs, endMs, text }], gaps }`. */
export function readTranscriptSidecar(dir: string): { segments: Segment[]; gaps: string[] } | null {
  const json = readJson(join(dir, "transcript.json")) as { segments?: unknown; gaps?: unknown } | null;
  if (!json || !Array.isArray(json.segments)) return null;
  const segments: Segment[] = [];
  for (const raw of json.segments as Array<Record<string, unknown>>) {
    const startMs = num(raw?.startMs);
    const endMs = num(raw?.endMs);
    if (startMs === null || endMs === null || typeof raw?.text !== "string") continue;
    segments.push({ startMs, endMs, text: raw.text });
  }
  const gaps = Array.isArray(json.gaps) ? json.gaps.filter((g): g is string => typeof g === "string") : [];
  return { segments, gaps };
}

function asSource(value: unknown): MomentSource {
  return (MOMENT_SOURCES as readonly string[]).includes(value as string) ? (value as MomentSource) : "unknown";
}

/**
 * `frames.json`: an array of `{ timestampMs, frameAtMs, frameTimeMs, frame, reason, source, x, y }`.
 * The shape is inferred from how the desktop app writes it, so every field is optional here.
 */
export function readFramesSidecar(dir: string): Moment[] | null {
  const json = readJson(join(dir, "frames.json"));
  const list = Array.isArray(json) ? json : Array.isArray((json as { frames?: unknown })?.frames) ? (json as { frames: unknown[] }).frames : null;
  if (!list) return null;
  const moments: Moment[] = [];
  for (const raw of list as Array<Record<string, unknown>>) {
    const timestampMs = num(raw?.timestampMs);
    if (timestampMs === null) continue;
    const x = num(raw.x);
    const y = num(raw.y);
    moments.push({
      timestampMs,
      frameTimeMs: num(raw.frameTimeMs) ?? num(raw.frameAtMs) ?? timestampMs,
      source: asSource(raw.source),
      reason: typeof raw.reason === "string" ? raw.reason : "",
      frame: typeof raw.frame === "string" ? raw.frame : null,
      pointer: x !== null && y !== null ? { x, y } : null,
    });
  }
  return moments;
}

/** `metadata.json`: only the fields CodeWalk uses. */
export function readMetadataSidecar(dir: string): { recordingId: string | null; durationMs: number | null } | null {
  const json = readJson(join(dir, "metadata.json")) as Record<string, unknown> | null;
  if (!json) return null;
  return {
    recordingId: typeof json.recording_id === "string" ? json.recording_id : null,
    durationMs: num(json.duration_ms),
  };
}

/** `recording.cursor.json`: clicks with the label of the element under them, when Clipy had one. */
export function readClickLabels(dir: string): Array<{ timeMs: number; label: string }> {
  const json = readJson(join(dir, "recording.cursor.json")) as { click_elements?: unknown } | null;
  if (!json || !Array.isArray(json.click_elements)) return [];
  const labels: Array<{ timeMs: number; label: string }> = [];
  for (const raw of json.click_elements as Array<Record<string, unknown>>) {
    const timeMs = num(raw?.time_ms);
    if (timeMs !== null && typeof raw.label === "string" && raw.label.trim()) labels.push({ timeMs, label: raw.label.trim() });
  }
  return labels;
}
