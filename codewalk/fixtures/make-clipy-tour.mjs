// Writes the demo AREC for `codewalk demo`: a hand-authored walkthrough of this
// repository, in the same layout as the AREC the Clipy desktop app writes
// (spec 1.4). The recording is SYNTHETIC: nobody recorded it, and its
// screenshots are rendered from the repo's real source files by
// render-clipy-tour-frames.py. It exists so the whole pipeline can be shown
// with no microphone, no screen recording and no network.
//
//   node codewalk/fixtures/make-clipy-tour.mjs
//   python3 codewalk/fixtures/render-clipy-tour-frames.py

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "clipy-tour");
mkdirSync(join(out, "frames"), { recursive: true });

const RECORDING_ID = "codewalk-demo-clipy-tour";

// Each part: what the speaker says, and the moment (if any) that the speech leads to.
// Parts are scheduled one after another from how long the speech takes; a moment lands 3 s into its part.
const parts = [
  {
    text: "Hi, this is a quick tour of the Clipy local repository. It is a pnpm workspace with four TypeScript packages and a Tauri desktop app. I will walk through how a screen recording becomes an AREC file.",
  },
  {
    text: "First, pnpm-workspace.yaml lists the packages folder, and the root package.json has the build and test scripts.",
    moment: { source: "click", reason: 'Clicked "pnpm-workspace.yaml"', frame: { x: 0.0712, y: 0.1304 } },
  },
  {
    text: "Recording starts in the capture package. Build ffmpeg args in ffmpegArgs.ts builds the ffmpeg command for macOS, Windows and Linux, and pick H264 encoder chooses which encoder to use.",
    moment: { source: "flare", reason: "Highlights this spot", frame: { x: 0.3318, y: 0.4521 } },
  },
  {
    text: "Next the audio goes to the transcribe package. Transcribe local runs an on-device speech model, and the providers folder handles hosted services like Deepgram and OpenAI.",
    moment: { source: "draw", reason: "Circles this function", frame: { x: 0.3902, y: 0.4107 } },
  },
  {
    text: "The moments package decides which frames deserve a screenshot. Plan moments in index.ts combines highlights, drawings, clicks and pointer rests.",
    moment: { source: "flare", reason: "Highlights this spot", frame: { x: 0.2744, y: 0.4388 } },
  },
  {
    text: "Settings live in the config package. Load config reads the JSON file, and environment variables like the model provider override it, so a local model can pick spoken moments.",
    moment: { source: "click", reason: 'Clicked "index.ts"', frame: { x: 0.1138, y: 0.2976 } },
  },
  {
    text: "Finally the desktop app. In mod.rs under local, write arec builds recording.arec: the moments section, the interactions and the transcript.",
    moment: { source: "flare", reason: "Highlights this spot", frame: { x: 0.2126, y: 0.4752 } },
  },
  {
    text: "And CI in ci.yml builds, type checks and tests the packages on Linux.",
    moment: { source: "click", reason: 'Clicked "ci.yml"', frame: { x: 0.0987, y: 0.1612 } },
  },
  {
    text: "That is the tour: record, transcribe, pick moments, write the AREC.",
  },
];

// Word-sized tokens, the way Apple's on-device recognizer returns them.
const tokens = [];
let cursor = 800;
parts.forEach((part, i) => {
  part.start = cursor;
  let t = cursor;
  for (const word of part.text.split(/\s+/)) {
    const length = 250 + ((word.length * 37 + i * 11) % 120);
    tokens.push({ startMs: t, endMs: t + length, text: word });
    t += length + 25 + ((word.length * 13) % 40);
    if (/[.,]$/.test(word)) t += word.endsWith(".") ? 650 : 120;
  }
  if (part.moment) part.moment.at = part.start + 3000;
  cursor = t + 1200;
});
const DURATION_MS = cursor + 2500;

const moments = parts.filter((p) => p.moment).map((p) => {
  const frameTimeMs = p.moment.at + 20;
  return {
    timestampMs: p.moment.at,
    frameAtMs: p.moment.at,
    frameTimeMs,
    frame: `frames/${String(p.moment.at).padStart(12, "0")}.jpg`,
    reason: p.moment.reason,
    source: p.moment.source,
    x: p.moment.frame.x,
    y: p.moment.frame.y,
  };
});

const hms = (ms) =>
  `${String(Math.floor(ms / 3_600_000)).padStart(2, "0")}:${String(Math.floor(ms / 60_000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;

const EVIDENCE = {
  flare: "Flare highlight (hold-Control gesture); frame taken at the end of the sweep",
  draw: "Pen drawing; frame taken when the drawing was complete",
  click: "Click; frame taken at the click",
};

const clicks = moments.filter((m) => m.source === "click").map((m) => ({ kind: "down", time_ms: m.timestampMs, x: m.x, y: m.y, button: "left" }));

let arec = `<!-- arec
spec_version: 1.4
profile: recording
-->

# Tour of the Clipy local repository

## Metadata

- Format: AREC (Agent Recording), recording profile, saved on this device
- Spec version: 1.4
- Status: Complete
- Recording id: ${RECORDING_ID}
- Description (stated by the recorder): Synthetic walkthrough of the Clipy local repository, written for CodeWalk's offline demo. Nobody recorded it.
- Duration: ${DURATION_MS} ms
- Video: [recording.mp4](recording.mp4)
- Audio: not retained
- Full transcript: [transcript.json](transcript.json)
- Recording metadata: [metadata.json](metadata.json)

## Evidence boundaries

Resolve relative paths against this document's directory. Moments combine deterministic interaction evidence (Flare highlights, pen drawings, clicks, pointer rests) with transcript-grounded picks; reasons use text and interactions only, not visual analysis. This recording is a fixture: no video exists.

## Capture gaps

- Video file is not included in this fixture.
- No general visual analysis or browser diagnostics.

## Important moments and screenshots

Machine-readable frame index: [frames.json](frames.json).

`;
for (const m of moments) {
  arec += `### ${hms(m.timestampMs)}

- Moment: ${m.timestampMs} ms; frame requested at ${m.frameAtMs} ms; extracted frame: ${hms(m.frameTimeMs)} (${m.frameTimeMs} ms).
- Evidence: ${EVIDENCE[m.source]}
- Pointer at frame (normalized capture space): x=${m.x.toFixed(4)}, y=${m.y.toFixed(4)}
- Reason (recording evidence): ${m.reason.replace(/[<>\[\]]/g, "")}

![Screenshot at ${hms(m.frameTimeMs)}](${m.frame})

`;
}
arec += `## Interactions

Full pointer, click, scroll and keyboard evidence: [recording.cursor.json](recording.cursor.json).

First ${clicks.length} clicks (full stream in sidecar):

\`\`\`json
${JSON.stringify(clicks, null, 2)}
\`\`\`

## Transcript

`;
for (const t of tokens) arec += `> ${t.startMs}–${t.endMs} ms: ${t.text}\n\n`;

const write = (name, value) => writeFileSync(join(out, name), typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
write("recording.arec", arec);
write("transcript.json", { through_ms: DURATION_MS, segments: tokens, gaps: [] });
write("frames.json", moments);
write("metadata.json", { recording_id: RECORDING_ID, duration_ms: DURATION_MS });
write("recording.cursor.json", {
  events: clicks,
  click_elements: moments
    .filter((m) => m.source === "click")
    .map((m) => ({ time_ms: m.timestampMs - 40, role: "AXStaticText", label: m.reason.replace(/^Clicked "|"$/g, "") })),
});
console.log(`Wrote ${tokens.length} transcript tokens and ${moments.length} moments to ${out}`);
