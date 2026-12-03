import type { ArecDocument, Moment, MomentSource, Segment } from "../types.js";

export interface ChapterDraft {
  startMs: number;
  endMs: number;
  moment: Moment | null;
  segments: Segment[];
}

/** How deliberate the evidence behind a moment is: a drawn circle beats a click, which beats a pointer rest. */
const PRIORITY: Record<MomentSource, number> = { flare: 6, draw: 6, narration: 5, fused: 5, spoken: 4, click: 2, hover: 1, unknown: 0 };

/** Speech about something usually starts a moment or two before the pointer gets there. */
const LEAD_MS = 3000;
const MAX_CHAPTERS = 20;

function cluster(moments: Moment[], windowMs: number): Moment[] {
  const out: Moment[] = [];
  let group: Moment[] = [];
  const flush = () => {
    if (!group.length) return;
    out.push(group.reduce((best, m) => (PRIORITY[m.source] > PRIORITY[best.source] || (PRIORITY[m.source] === PRIORITY[best.source] && m.timestampMs > best.timestampMs) ? m : best)));
    group = [];
  };
  for (const moment of moments) {
    if (group.length && moment.timestampMs - group[group.length - 1].timestampMs >= windowMs) flush();
    group.push(moment);
  }
  flush();
  return out;
}

/** Without moments, cut the speech at long pauses so there is still a tour to read. */
function chaptersFromSpeech(segments: Segment[], durationMs: number): ChapterDraft[] {
  const drafts: ChapterDraft[] = [];
  let current: Segment[] = [];
  const flush = () => {
    if (!current.length) return;
    drafts.push({ startMs: current[0].startMs, endMs: current[current.length - 1].endMs, moment: null, segments: current });
    current = [];
  };
  for (const segment of segments) {
    const last = current[current.length - 1];
    if (last && (segment.startMs - last.endMs >= 2500 || segment.endMs - current[0].startMs >= 30_000) && last.endMs - current[0].startMs >= 12_000) flush();
    current.push(segment);
  }
  flush();
  if (drafts.length) {
    drafts[0].startMs = 0;
    drafts.forEach((d, i) => (d.endMs = i + 1 < drafts.length ? drafts[i + 1].startMs : Math.max(d.endMs, durationMs)));
  }
  return drafts;
}

/** Cut a recording into chapters: one per key moment, plus an introduction if there is speech before the first one. */
export function buildChapterDrafts(doc: ArecDocument): ChapterDraft[] {
  if (!doc.moments.length) return chaptersFromSpeech(doc.segments, doc.durationMs);

  let reps = cluster(doc.moments, 4000);
  for (let window = 8000; reps.length > MAX_CHAPTERS; window += 4000) reps = cluster(doc.moments, window);

  const starts: number[] = [];
  reps.forEach((moment, i) => {
    const lead = Math.max(0, moment.timestampMs - LEAD_MS);
    starts.push(i === 0 ? lead : Math.max(lead, starts[i - 1] + 1000));
  });

  const bounds: Array<{ startMs: number; moment: Moment | null }> = reps.map((moment, i) => ({ startMs: starts[i], moment }));
  const speechBefore = doc.segments.some((s) => s.startMs < bounds[0].startMs);
  if (speechBefore || bounds[0].startMs > 8000) bounds.unshift({ startMs: 0, moment: null });
  else bounds[0].startMs = 0;

  const drafts: ChapterDraft[] = bounds.map((b, i) => ({
    startMs: b.startMs,
    endMs: i + 1 < bounds.length ? bounds[i + 1].startMs : Math.max(doc.durationMs, b.startMs + 1),
    moment: b.moment,
    segments: [],
  }));
  for (const segment of doc.segments) {
    const home = [...drafts].reverse().find((d) => segment.startMs >= d.startMs) ?? drafts[0];
    home.segments.push(segment);
  }
  return drafts.filter((d) => d.moment || d.segments.length);
}
