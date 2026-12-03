import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { tourSchema } from "../src/types.js";
import { fixtureDir, makeMiniRepo, tmp } from "./helpers.js";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

let logs: string[];
let errors: string[];
beforeEach(() => {
  logs = [];
  errors = [];
  vi.spyOn(console, "log").mockImplementation((...a) => void logs.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a) => void errors.push(a.join(" ")));
});
afterEach(() => vi.restoreAllMocks());

describe("codewalk demo", () => {
  it("runs the whole pipeline on the real repository with no model and no network", async () => {
    const out = tmp("codewalk-demo-");
    const code = await main(["demo", "--out", out]);
    expect(code).toBe(0);
    expect(logs.join("\n")).toMatch(/Demo: 8 chapters/);

    const tour = tourSchema.parse(JSON.parse(readFileSync(join(out, ".codewalk/tour.json"), "utf8")));
    expect(tour.mode).toBe("deterministic");
    expect(tour.chapters).toHaveLength(8);
    expect(tour.chapters.every((c) => c.links.length > 0)).toBe(true);

    // Every link points at a real file or folder of the repository, and a matched symbol really is in that file.
    for (const chapter of tour.chapters) {
      for (const link of chapter.links) {
        expect(existsSync(join(repoRoot, link.path))).toBe(true);
        for (const symbol of link.symbols.slice(0, 1)) expect(readFileSync(join(repoRoot, link.path), "utf8")).toContain(symbol.name);
      }
    }
    // The tour is about the repository, not about CodeWalk itself.
    expect(tour.chapters.flatMap((c) => c.links).some((l) => l.path.startsWith("codewalk/"))).toBe(false);
    // The distinctive symbols the narration names are found.
    const symbols = tour.chapters.flatMap((c) => c.links.flatMap((l) => l.symbols.map((s) => s.name)));
    for (const name of ["buildFfmpegArgs", "transcribeLocal", "planMoments", "loadConfig", "write_arec"]) expect(symbols).toContain(name);
  });
});

describe("codewalk generate", () => {
  it("builds a tour from an AREC folder for another repository", async () => {
    const repo = makeMiniRepo(true);
    const code = await main(["generate", "--arec", fixtureDir, "--repo", repo, "--out", repo]);
    expect(code).toBe(0);
    expect(existsSync(join(repo, "ARCHITECTURE_TOUR.md"))).toBe(true);
    expect(existsSync(join(repo, ".codewalk/tour.json"))).toBe(true);
    expect(readFileSync(join(repo, "ARCHITECTURE_TOUR.md"), "utf8")).toMatch(/\]\(packages\/moments\/src\/index\.ts#L1\)/);
  });

  it("answers usage mistakes with exit code 2 and a message", async () => {
    expect(await main(["generate"])).toBe(2);
    expect(errors.join("\n")).toMatch(/--arec/);
    expect(await main(["generate", "--arec", "/definitely/not/here"])).toBe(2);
    expect(await main(["generate", "--arec", fixtureDir, "--max-links", "zero"])).toBe(2);
    expect(await main(["generate", "--bogus"])).toBe(2);
    expect(await main(["nope"])).toBe(2);
    expect(await main([])).toBe(2);
    expect(await main(["--help"])).toBe(0);
  });
});
