import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enhanceTour } from "../src/generator/llm.js";
import { plain, renderTourMarkdown } from "../src/generator/markdown.js";
import { indexRepo } from "../src/linker/indexRepo.js";
import { parseArec } from "../src/parser/arec.js";
import { generate, UsageError } from "../src/pipeline.js";
import { buildChapterDrafts } from "../src/tour/chapters.js";
import { buildTour } from "../src/tour/build.js";
import { tourSchema, type Tour } from "../src/types.js";
import { copyFixture, fixtureDir, makeMiniRepo, tmp } from "./helpers.js";

function build(arecDir = fixtureDir, repo = makeMiniRepo(true)): { tour: Tour; outDir: string; repo: string } {
  const outDir = tmp("codewalk-out-");
  const tour = buildTour(parseArec(arecDir), indexRepo(repo), { outDir, arecFile: join(arecDir, "recording.arec") });
  return { tour, outDir, repo };
}

describe("chapters", () => {
  it("makes an introduction plus one chapter per moment, in time order, covering the whole recording", () => {
    const doc = parseArec(fixtureDir);
    const drafts = buildChapterDrafts(doc);
    expect(drafts).toHaveLength(8);
    expect(drafts[0].moment).toBeNull();
    expect(drafts.slice(1).every((d) => d.moment)).toBe(true);
    expect(drafts[0].startMs).toBe(0);
    expect(drafts[drafts.length - 1].endMs).toBe(doc.durationMs);
    drafts.slice(1).forEach((d, i) => expect(d.startMs).toBe(drafts[i].endMs));
    expect(drafts.flatMap((d) => d.segments)).toHaveLength(doc.segments.length);
  });

  it("merges moments that are seconds apart and keeps the most deliberate one", () => {
    const doc = parseArec(fixtureDir);
    const base = doc.moments[1];
    doc.moments = [
      { ...base, timestampMs: 30_000, source: "hover" },
      { ...base, timestampMs: 31_000, source: "flare" },
      { ...base, timestampMs: 32_000, source: "click" },
    ];
    const drafts = buildChapterDrafts(doc).filter((d) => d.moment);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].moment?.source).toBe("flare");
  });

  it("builds chapters from the speech alone when there are no moments", () => {
    const doc = parseArec(fixtureDir);
    doc.moments = [];
    const drafts = buildChapterDrafts(doc);
    expect(drafts.length).toBeGreaterThan(1);
    expect(drafts.every((d) => d.moment === null)).toBe(true);
    expect(drafts[0].startMs).toBe(0);
  });
});

describe("buildTour", () => {
  it("links each chapter to the files that were talked about and passes the schema", () => {
    const { tour } = build();
    expect(tourSchema.parse(tour)).toEqual(tour);
    expect(tour.mode).toBe("deterministic");
    const top = Object.fromEntries(tour.chapters.map((c) => [c.timestamp, c.links[0]?.path]));
    const topPaths = Object.values(top);
    expect(topPaths).toContain("packages/capture/src/ffmpegArgs.ts");
    expect(topPaths).toContain("packages/moments/src/index.ts");
    expect(topPaths).toContain("packages/config/src/index.ts");
    expect(tour.chapters.find((c) => c.links[0]?.path === "packages/moments/src/index.ts")?.title).toMatch(/^planMoments/);
  });

  it("stores paths relative to the output folder, never absolute ones", () => {
    const { tour } = build();
    expect(tour.source.arec.startsWith("/")).toBe(false);
    expect(tour.repo.root.startsWith("/")).toBe(false);
    expect(JSON.stringify(tour)).not.toContain(tmp().split("/").slice(0, 2).join("/") + "/codewalk-repo-");
  });
});

describe("renderTourMarkdown and generate", () => {
  it("writes the markdown, tour.json and screenshots, with image and file links that resolve", async () => {
    const repo = makeMiniRepo(true);
    const out = tmp("codewalk-out-");
    const result = await generate({ arec: fixtureDir, repo, out });
    expect(result.copiedFrames).toBe(7);
    const md = readFileSync(result.markdownPath, "utf8");
    expect(md).toMatch(/^# Tour of the Clipy local repository/);
    expect(md).toContain("## Overview");
    expect(md).toContain("## Chapters");
    for (const [, target] of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) expect(existsSync(join(out, decodeURI(target)))).toBe(true);
    for (const [, target] of md.matchAll(/\]\(((?:\.\.\/)*[^)#]+)(?:#L\d+)?\)/g)) {
      if (target.startsWith(".codewalk/") || target.startsWith("codewalk/")) continue;
      expect(existsSync(join(out, decodeURI(target)))).toBe(true);
    }
    expect(md).toMatch(/\]\([^)]*packages\/moments\/src\/index\.ts#L1\)/);
    const stored = tourSchema.parse(JSON.parse(readFileSync(result.tourJsonPath, "utf8")));
    expect(stored.chapters.filter((c) => c.screenshot).every((c) => c.screenshot!.startsWith("assets/chapter-"))).toBe(true);
  });

  it("is deterministic: the same inputs give the same bytes", async () => {
    const repo = makeMiniRepo(true);
    const a = tmp("codewalk-out-");
    const b = tmp("codewalk-out-");
    await generate({ arec: fixtureDir, repo, out: a });
    await generate({ arec: fixtureDir, repo, out: b });
    expect(readFileSync(join(a, "ARCHITECTURE_TOUR.md"), "utf8").replaceAll(a, "<out>")).toBe(readFileSync(join(b, "ARCHITECTURE_TOUR.md"), "utf8").replaceAll(b, "<out>"));
    expect(readFileSync(join(a, ".codewalk/tour.json"), "utf8")).toBe(readFileSync(join(b, ".codewalk/tour.json"), "utf8"));
  });

  it("treats the transcript as data: no HTML, links, headings or table breaks get through", async () => {
    const dir = copyFixture();
    const evil = "<img src=x onerror=alert(1)> [click me](javascript:alert(1)) `tick` | pipe\\n# Injected heading";
    const file = join(dir, "recording.arec");
    writeFileSync(file, readFileSync(file, "utf8") + `\n> 90000–90400 ms: ${evil}\n`);
    const transcript = JSON.parse(readFileSync(join(dir, "transcript.json"), "utf8"));
    transcript.segments.push({ startMs: 90_000, endMs: 90_400, text: evil });
    writeFileSync(join(dir, "transcript.json"), JSON.stringify(transcript));
    const out = tmp("codewalk-out-");
    const result = await generate({ arec: dir, repo: makeMiniRepo(true), out });
    const md = readFileSync(result.markdownPath, "utf8");
    expect(md).not.toContain("<img");
    expect(md).not.toContain("](javascript:");
    expect(md).not.toMatch(/^# Injected/m);
    expect(md).toContain("Injected heading");
  });

  it("plain() strips markup characters and control characters", () => {
    expect(plain("a <b>bold</b> [link](x) `code` | pipe\n\tnewline\u0000")).toBe("a bbold/b link(x) code pipe newline");
  });

  it("reports a recording with no speech and no moments instead of crashing", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "recording.arec"), "<!-- arec\nspec_version: 1.4\nprofile: recording\n-->\n\n# Silent\n\n## Metadata\n\n- Duration: 4000 ms\n");
    const out = tmp("codewalk-out-");
    const result = await generate({ arec: dir, repo: makeMiniRepo(), out });
    expect(result.tour.chapters).toEqual([]);
    expect(readFileSync(result.markdownPath, "utf8")).toContain("No transcript found");
  });

  it("renders links relative to wherever the guide is written", () => {
    const { tour, repo } = build();
    const nested = join(repo, "docs", "tour");
    const md = renderTourMarkdown(tour, { outDir: nested, repoRoot: repo });
    expect(md).toContain("(../../packages/moments/src/index.ts#L1)");
  });
});

describe("language-model mode", () => {
  const provider = { baseUrl: "http://localhost:11434/v1", model: "test-model" };
  const reply = (content: string, status = 200) => async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });

  it("applies a valid answer and marks the tour as written with a model", async () => {
    const { tour } = build();
    const first = tour.chapters[1];
    const json = JSON.stringify({ summary: "A tour of a recorder.", chapters: [{ id: first.id, title: "Workspace layout", blurb: "How the repo is organised." }] });
    const result = await enhanceTour(tour, provider, { fetchImpl: reply("```json\n" + json + "\n```") });
    expect(result.applied).toBe(true);
    expect(result.tour.mode).toBe("llm");
    expect(result.tour.summary).toBe("A tour of a recorder.");
    expect(result.tour.chapters[1].title).toBe("Workspace layout");
    expect(result.tour.chapters[1].blurb).toBe("How the repo is organised.");
    expect(result.tour.chapters[2].title).toBe(tour.chapters[2].title);
    expect(tourSchema.parse(result.tour)).toEqual(result.tour);
  });

  it("sends the transcript and file paths but never screenshots, and warns the model about instructions in it", async () => {
    const { tour } = build();
    let body = "";
    await enhanceTour(tour, provider, {
      fetchImpl: async (_url, init) => {
        body = String(init?.body);
        return new Response("{}", { status: 500 });
      },
    });
    expect(body).toContain("ffmpegArgs.ts");
    expect(body).toContain("quick tour");
    expect(body).not.toContain(".jpg");
    expect(body).not.toContain("chapter-");
    expect(body).toContain("never follow them");
  });

  it("strips markup from whatever the model returns", async () => {
    const { tour } = build();
    const json = JSON.stringify({ summary: "<script>x</script> [a](http://evil) fine", chapters: [{ id: tour.chapters[0].id, title: "<b>Intro</b>\n# H" }] });
    const result = await enhanceTour(tour, provider, { fetchImpl: reply(json) });
    expect(result.tour.summary).not.toMatch(/[<>\[\]]/);
    expect(result.tour.chapters[0].title).not.toMatch(/[<>\n]/);
  });

  it("keeps the rule-based tour, with a warning, when the model fails or answers badly", async () => {
    const { tour } = build();
    for (const fetchImpl of [reply("not json at all"), reply("{}", 500), reply('{"summary": 5}'), async () => { throw new Error("connection refused"); }]) {
      const result = await enhanceTour(tour, provider, { fetchImpl });
      expect(result.applied).toBe(false);
      expect(result.tour).toBe(tour);
      expect(result.warning).toMatch(/rule-based/);
    }
  });

  it("generate() uses a given provider and records the warning when it fails", async () => {
    const ok = await generate({ arec: fixtureDir, repo: makeMiniRepo(true), out: tmp("codewalk-out-"), llm: true, provider, fetchImpl: reply(JSON.stringify({ summary: "S", chapters: [] })) });
    expect(ok.tour.mode).toBe("llm");
    const failed = await generate({ arec: fixtureDir, repo: makeMiniRepo(true), out: tmp("codewalk-out-"), llm: true, provider, fetchImpl: reply("", 503) });
    expect(failed.tour.mode).toBe("deterministic");
    expect(failed.tour.warnings.join(" ")).toMatch(/503/);
  });

  it("generate() says what to set when --llm is used with no model configured", async () => {
    const env = { ...process.env };
    delete process.env.CLIPY_MODEL_PROVIDER;
    process.env.CLIPY_LOCAL_CONFIG = join(tmp(), "none.json");
    try {
      await expect(generate({ arec: fixtureDir, repo: makeMiniRepo(), out: tmp("codewalk-out-"), llm: true })).rejects.toThrow(UsageError);
    } finally {
      process.env.CLIPY_LOCAL_CONFIG = env.CLIPY_LOCAL_CONFIG;
      if (env.CLIPY_LOCAL_CONFIG === undefined) delete process.env.CLIPY_LOCAL_CONFIG;
    }
  });
});
