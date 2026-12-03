import type { Segment } from "../types.js";

/** Same thresholds as desktop/src/lib/transcriptLines.ts, so a "sentence" means the same thing in both places. */
const PAUSE_MS = 700;
const MAX_LINE_MS = 14_000;
const MAX_LINE_CHARS = 220;

const CLINGS_LEFT = /^[,.!?;:…%)\]}'’”]/;
const SENTENCE_END = /[.!?…。！？]["'’”)\]}」』）]?$/;
const NO_SPACE_SCRIPT = /[฀-๿຀-໿က-႟ក-៿　-〿぀-ヿ㐀-䶿一-鿿豈-﫿＀-･]/;

function join(line: string, token: string): string {
  if (CLINGS_LEFT.test(token)) return `${line}${token}`;
  if (NO_SPACE_SCRIPT.test(line.slice(-1)) || NO_SPACE_SCRIPT.test(token[0] ?? "")) return `${line}${token}`;
  return `${line} ${token}`;
}

/**
 * Fold word-sized transcript tokens back into sentences. A line ends at the
 * end of a sentence, at a pause, or when it gets too long. Input order is kept.
 */
export function groupSegments(segments: readonly Segment[]): Segment[] {
  const lines: Segment[] = [];
  let line: Segment | null = null;

  for (const segment of segments) {
    const text = segment.text.trim();
    if (!text) continue;

    if (line) {
      const breaks =
        SENTENCE_END.test(line.text) ||
        segment.startMs - line.endMs >= PAUSE_MS ||
        segment.endMs - line.startMs >= MAX_LINE_MS ||
        join(line.text, text).length > MAX_LINE_CHARS;
      if (!breaks) {
        line = { startMs: line.startMs, endMs: Math.max(line.endMs, segment.endMs), text: join(line.text, text) };
        continue;
      }
      lines.push(line);
    }
    line = { startMs: segment.startMs, endMs: segment.endMs, text };
  }
  if (line) lines.push(line);
  return lines;
}
