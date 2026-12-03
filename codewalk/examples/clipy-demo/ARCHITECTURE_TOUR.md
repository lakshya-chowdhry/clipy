# Tour of the Clipy local repository

*01:37 walkthrough · 8 chapters · linked against 396 files · built without a language model*

## Overview

A 01:37 walkthrough in 8 chapters. Synthetic walkthrough of the Clipy local repository, written for CodeWalk's offline demo. Nobody recorded it. It opens: “Hi, this is a quick tour of the Clipy local repository. It is a pnpm workspace with four TypeScript packages and a Tauri desktop app.” Most of the time is spent in packages/capture, desktop/src-tauri, (repo root), desktop, .github/workflows.

### Key files

| File | Discussed at | Symbols |
| --- | --- | --- |
| [`packages/capture/src/ffmpegArgs.ts`](../../../packages/capture/src/ffmpegArgs.ts#L151) | 00:24 | `buildFfmpegArgs`, `pickH264Encoder`, `H264Encoder` |
| [`desktop/pnpm-workspace.yaml`](../../../desktop/pnpm-workspace.yaml) | 00:00, 00:17 | — |
| [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) | 00:00, 00:17 | — |
| [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) | 01:22 | — |
| [`desktop/src-tauri/src/local/mod.rs`](../../../desktop/src-tauri/src/local/mod.rs#L1992) | 01:12 | `write_arec`, `Moment`, `Transcript` |
| [`packages/config/src/index.ts`](../../../packages/config/src/index.ts#L366) | 00:59 | `loadConfig` |
| [`packages/moments/src/index.ts`](../../../packages/moments/src/index.ts#L173) | 00:49 | `planMoments` |
| [`packages/moments/src/llm.ts`](../../../packages/moments/src/llm.ts#L19) | 00:59 | `ModelProvider` |
| [`examples/plan-moments.mjs`](../../../examples/plan-moments.mjs) | 00:49 | — |
| [`packages/transcribe/src/local.ts`](../../../packages/transcribe/src/local.ts#L186) | 00:37 | `transcribeLocal` |

Areas touched: `packages/capture` · `desktop/src-tauri` · `(repo root)` · `desktop` · `.github/workflows`

## Chapters

### 00:00 · Introduction: This is a quick tour of the Clipy…

> Hi, this is a quick tour of the Clipy local repository. It is a pnpm workspace with four TypeScript packages and a Tauri desktop app. I will walk through how a screen recording becomes an AREC file.

**Where in the code**

- [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) — said "pnpm workspace" (pnpm-workspace.yaml)
- [`desktop/pnpm-workspace.yaml`](../../../desktop/pnpm-workspace.yaml) — said "pnpm workspace" (pnpm-workspace.yaml)

### 00:17 · pnpm-workspace.yaml: First, pnpm-workspace.yaml lists the packages folder, and the…

![Clicked "pnpm-workspace.yaml"](.codewalk/assets/chapter-02-00m17s.jpg)

*On screen (click, 00:20): Clicked "pnpm-workspace.yaml"*

> First, pnpm-workspace.yaml lists the packages folder, and the root package.json has the build and test scripts.

**Where in the code**

- [`pnpm-workspace.yaml`](../../../pnpm-workspace.yaml) — said pnpm-workspace.yaml
- [`desktop/pnpm-workspace.yaml`](../../../desktop/pnpm-workspace.yaml) — said pnpm-workspace.yaml

### 00:24 · buildFfmpegArgs (ffmpegArgs.ts): Recording starts in the capture package

![Highlights this spot](.codewalk/assets/chapter-03-00m24s.jpg)

*On screen (flare, 00:27): Highlights this spot*

> Recording starts in the capture package. Build ffmpeg args in ffmpegArgs.ts builds the ffmpeg command for macOS, Windows and Linux, and pick H264 encoder chooses which encoder to use.

**Where in the code**

- [`packages/capture/src/ffmpegArgs.ts`](../../../packages/capture/src/ffmpegArgs.ts#L151) · [`buildFfmpegArgs`](../../../packages/capture/src/ffmpegArgs.ts#L151), [`pickH264Encoder`](../../../packages/capture/src/ffmpegArgs.ts#L53), [`H264Encoder`](../../../packages/capture/src/ffmpegArgs.ts#L10) — said ffmpegArgs.ts

```ts
 */
export function buildFfmpegArgs(plan: CapturePlan): string[] {
  const args = ["-hide_banner", "-loglevel", "info", "-nostats", "-y"];
  const video = videoInputArgs(plan.video, plan.fps, plan.cursor);
  args.push(...video);
  let audioMap: string | null = null;
  if (plan.video.backend === "avfoundation") {
    const audio = plan.audio?.backend === "avfoundation" ? plan.audio.device : "none";
    args.push("-i", `${plan.video.device}:${audio}`);
```

### 00:37 · transcribeLocal (local.ts): Next the audio goes to the transcribe package

![Circles this function](.codewalk/assets/chapter-04-00m37s.jpg)

*On screen (draw, 00:40): Circles this function*

> Next the audio goes to the transcribe package. Transcribe local runs an on-device speech model, and the providers folder handles hosted services like Deepgram and OpenAI.

**Where in the code**

- [`packages/transcribe/src/local.ts`](../../../packages/transcribe/src/local.ts#L186) · [`transcribeLocal`](../../../packages/transcribe/src/local.ts#L186) — said "transcribe local" (function transcribeLocal)
- [`desktop/src-tauri/crates/clipy-local-stt/src/local.rs`](../../../desktop/src-tauri/crates/clipy-local-stt/src/local.rs#L63) · [`transcribe_local`](../../../desktop/src-tauri/crates/clipy-local-stt/src/local.rs#L63) — said "transcribe local" (function transcribe_local)
- [`desktop/src-tauri/crates/clipy-local-stt/src/providers/mod.rs`](../../../desktop/src-tauri/crates/clipy-local-stt/src/providers/mod.rs#L76) · [`openai`](../../../desktop/src-tauri/crates/clipy-local-stt/src/providers/mod.rs#L76) — said "openai" (function openai)
- [`desktop/src-tauri/crates/clipy-local-stt/src/providers/tests.rs`](../../../desktop/src-tauri/crates/clipy-local-stt/src/providers/tests.rs#L18) · [`audio`](../../../desktop/src-tauri/crates/clipy-local-stt/src/providers/tests.rs#L18) — said "audio" (function audio)

```ts

export async function transcribeLocal(
  input: AudioInput,
  model: LocalModelId,
  modelDir?: string,
  speechEngine?: string,
  threads?: number,
): Promise<EngineOutput> {
  const numThreads = resolveThreads(threads);
```

### 00:49 · planMoments (index.ts): The moments package decides which frames deserve a…

![Highlights this spot](.codewalk/assets/chapter-05-00m49s.jpg)

*On screen (flare, 00:52): Highlights this spot*

> The moments package decides which frames deserve a screenshot. Plan moments in index.ts combines highlights, drawings, clicks and pointer rests.

**Where in the code**

- [`packages/moments/src/index.ts`](../../../packages/moments/src/index.ts#L173) · [`planMoments`](../../../packages/moments/src/index.ts#L173) — said "plan moments" (function planMoments)
- [`examples/plan-moments.mjs`](../../../examples/plan-moments.mjs) — said "plan moments" (plan-moments.mjs)

```ts

export async function planMoments(input: LocalMomentInput, options: PlanOptions = {}): Promise<PlanResult> {
  const raw = input as { interactions?: unknown };
  const bounded =
    Array.isArray(raw.interactions) && raw.interactions.length > MAX_PLANNER_INTERACTIONS
      ? { ...input, interactions: boundInteractions(input.interactions) }
      : input;
  const parsed = localMomentInput.parse(bounded);
  const provider = options.provider ?? null;
```

### 00:59 · loadConfig (index.ts): Settings live in the config package

![Clicked "index.ts"](.codewalk/assets/chapter-06-00m59s.jpg)

*On screen (click, 01:02): Clicked "index.ts"*

> Settings live in the config package. Load config reads the JSON file, and environment variables like the model provider override it, so a local model can pick spoken moments.

**Where in the code**

- [`packages/config/src/index.ts`](../../../packages/config/src/index.ts#L366) · [`loadConfig`](../../../packages/config/src/index.ts#L366) — said "load config" (function loadConfig)
- [`packages/moments/src/llm.ts`](../../../packages/moments/src/llm.ts#L19) · [`ModelProvider`](../../../packages/moments/src/llm.ts#L19) — said "model provider" (interface ModelProvider)

```ts
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): LocalConfig {
  const path = configPath(env);
  const stored = readStored(path);
  const { model, modelPreset } = resolveModel(stored.model, env, path);
  return { model, modelPreset, transcription: resolveTranscription(stored.transcription, env, path), telemetry: false };
}

/**
```

### 01:12 · write_arec (mod.rs): Finally the desktop app

![Highlights this spot](.codewalk/assets/chapter-07-01m12s.jpg)

*On screen (flare, 01:15): Highlights this spot*

> Finally the desktop app. In mod.rs under local, write arec builds recording.arec: the moments section, the interactions and the transcript.

**Where in the code**

- [`desktop/src-tauri/src/local/mod.rs`](../../../desktop/src-tauri/src/local/mod.rs#L1992) · [`write_arec`](../../../desktop/src-tauri/src/local/mod.rs#L1992), [`Moment`](../../../desktop/src-tauri/src/local/mod.rs#L152), [`Transcript`](../../../desktop/src-tauri/src/local/mod.rs#L144) — said "write arec" (function write_arec)
- [`packages/moments/`](../../../packages/moments) — said the "moments" folder

```rust

fn write_arec(
    dir: &Path,
    metadata: &Value,
    transcript: &Transcript,
    interactions: &Value,
    frames: &[Value],
    completion: &str,
) -> Result<()> {
```

### 01:22 · ci.yml: CI in ci.yml builds, type checks and tests…

![Clicked "ci.yml"](.codewalk/assets/chapter-08-01m22s.jpg)

*On screen (click, 01:25): Clicked "ci.yml"*

> And CI in ci.yml builds, type checks and tests the packages on Linux. That is the tour: record, transcribe, pick moments, write the AREC.

**Where in the code**

- [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) — said ci.yml
- [`plugins/record/`](../../../plugins/record) — said the "record" folder

## Notes

- AREC capture gap: Video file is not included in this fixture.

---

Generated by [CodeWalk](codewalk/README.md) from a Clipy recording. Transcript text is quoted as recorded; file links come from matching what was said and shown against this repository.
