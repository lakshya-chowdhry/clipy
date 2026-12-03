import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ArecError, parseArec, resolveArecPath } from "../src/parser/arec.js";
import { groupSegments } from "../src/parser/segments.js";
import { clock } from "../src/types.js";
import { copyFixture, fixtureDir, tmp } from "./helpers.js";

describe("parseArec on the demo recording", () => {
  const doc = parseArec(fixtureDir);

  it("reads the header, title and metadata", () => {
    expect(doc.title).toBe("Tour of the Clipy local repository");
    expect(doc.recordingId).toBe("codewalk-demo-clipy-tour");
    expect(doc.status).toBe("Complete");
    expect(doc.durationMs).toBe(JSON.parse(readFileSync(join(fixtureDir, "metadata.json"), "utf8")).duration_ms);
    expect(doc.description).toMatch(/Synthetic walkthrough/);
  });

  it("reads every moment with its evidence source, pointer and an existing screenshot", () => {
    expect(doc.moments.map((m) => m.source)).toEqual(["click", "flare", "draw", "flare", "click", "flare", "click"]);
    const sorted = [...doc.moments].sort((a, b) => a.timestampMs - b.timestampMs);
    expect(doc.moments).toEqual(sorted);
    for (const moment of doc.moments) {
      expect(moment.pointer).not.toBeNull();
      expect(moment.frame).toMatch(/^frames\/\d{12}\.jpg$/);
      expect(existsSync(join(doc.dir, moment.frame!))).toBe(true);
      expect(moment.frameTimeMs).toBe(moment.timestampMs + 20);
    }
    expect(doc.moments[1].reason).toBe("Highlights this spot");
  });

  it("keeps word tokens and regroups them into sentences", () => {
    expect(doc.rawSegments).toHaveLength(201);
    expect(doc.segments.length).toBeLessThan(doc.rawSegments.length / 5);
    expect(doc.segments[0].text).toMatch(/^Hi, this is a quick tour of the Clipy local repository\.$/);
    expect(doc.segments.every((s) => s.endMs >= s.startMs)).toBe(true);
  });

  it("reads click labels from the cursor sidecar and capture gaps from the AREC", () => {
    expect(doc.clickLabels.map((c) => c.label)).toEqual(["pnpm-workspace.yaml", "index.ts", "ci.yml"]);
    expect(doc.gaps).toContain("Video file is not included in this fixture.");
    expect(doc.warnings).toEqual([]);
  });

  it("accepts the path of the file as well as of its folder", () => {
    expect(parseArec(join(fixtureDir, "recording.arec")).title).toBe(doc.title);
    expect(resolveArecPath(fixtureDir)).toBe(join(fixtureDir, "recording.arec"));
  });
});

describe("parseArec fallbacks", () => {
  it("works from the Markdown alone when the sidecars are missing", () => {
    const dir = tmp();
    copyFileSync(join(fixtureDir, "recording.arec"), join(dir, "recording.arec"));
    const doc = parseArec(dir);
    expect(doc.rawSegments).toHaveLength(201);
    expect(doc.moments).toHaveLength(7);
    expect(doc.durationMs).toBeGreaterThan(90_000);
    // The screenshots were not copied, so each is reported and dropped rather than linked.
    expect(doc.warnings.filter((w) => w.startsWith("Screenshot listed but missing"))).toHaveLength(7);
    expect(doc.moments.every((m) => m.frame === null)).toBe(true);
  });

  it("copes with Windows line endings", () => {
    const dir = copyFixture();
    const file = join(dir, "recording.arec");
    writeFileSync(file, readFileSync(file, "utf8").replace(/\n/g, "\r\n"));
    rmSync(join(dir, "transcript.json"));
    expect(parseArec(dir).rawSegments).toHaveLength(201);
  });

  it("builds a document from a recording with no moments and no speech without throwing", () => {
    const dir = tmp();
    writeFileSync(join(dir, "recording.arec"), "<!-- arec\nspec_version: 1.4\nprofile: recording\n-->\n\n# Empty\n\n## Metadata\n\n- Duration: 5000 ms\n");
    const doc = parseArec(dir);
    expect(doc.moments).toEqual([]);
    expect(doc.segments).toEqual([]);
    expect(doc.durationMs).toBe(5000);
    expect(doc.warnings.join(" ")).toMatch(/No transcript/);
    expect(doc.warnings.join(" ")).toMatch(/No key moments/);
  });

  it("explains a missing path or folder", () => {
    expect(() => parseArec("/definitely/not/here")).toThrow(ArecError);
    expect(() => parseArec(tmp())).toThrow(/No recording\.arec/);
  });
});

describe("groupSegments", () => {
  const seg = (startMs: number, endMs: number, text: string) => ({ startMs, endMs, text });

  it("ends a sentence at its full stop", () => {
    const out = groupSegments([seg(0, 200, "One"), seg(210, 400, "thing."), seg(420, 600, "Another"), seg(610, 800, "one.")]);
    expect(out.map((s) => s.text)).toEqual(["One thing.", "Another one."]);
    expect(out[0]).toEqual({ startMs: 0, endMs: 400, text: "One thing." });
  });

  it("breaks at a pause, glues punctuation tokens, and skips empty tokens", () => {
    const out = groupSegments([seg(0, 200, "hello"), seg(210, 300, ","), seg(310, 500, "world"), seg(1500, 1700, "again"), seg(1710, 1800, " ")]);
    expect(out.map((s) => s.text)).toEqual(["hello, world", "again"]);
  });

  it("does not let an unbroken monologue become one line", () => {
    const words = Array.from({ length: 80 }, (_, i) => seg(i * 300, i * 300 + 250, "word"));
    expect(groupSegments(words).length).toBeGreaterThan(1);
  });

  it("formats clock times", () => {
    expect([clock(0), clock(59_999), clock(61_000), clock(3_725_000)]).toEqual(["00:00", "00:59", "01:01", "1:02:05"]);
  });
});
