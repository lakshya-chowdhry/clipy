import { describe, expect, it } from "vitest";
import { indexRepo } from "../src/linker/indexRepo.js";
import { linkText, normalizeSpoken } from "../src/linker/match.js";
import { extractSymbols } from "../src/linker/symbols.js";
import { makeMiniRepo } from "./helpers.js";

const said = (text: string) => [{ text, weight: 1, label: "said" as const }];
const paths = (links: Array<{ path: string }>) => links.map((l) => l.path);

describe("indexRepo", () => {
  it("uses git ls-files when the folder is a repository", () => {
    const index = indexRepo(makeMiniRepo(true));
    expect(index.source).toBe("git");
    expect(paths(index.files)).toContain("packages/moments/src/index.ts");
  });

  it("falls back to walking the folder and skips build output and lockfiles", () => {
    const root = makeMiniRepo(false);
    const index = indexRepo(root);
    expect(index.source).toBe("walk");
    expect(paths(index.files)).toContain("src/auth/login.ts");
    expect(index.files.find((f) => f.path === "src/auth/login.ts")?.symbols.map((s) => s.name)).toEqual(["authenticateUser", "SessionStore"]);
  });

  it("leaves excluded folders out", () => {
    const index = indexRepo(makeMiniRepo(true), { exclude: ["packages/capture"] });
    expect(paths(index.files).some((p) => p.startsWith("packages/capture/"))).toBe(false);
  });

  it("rejects a path that is not a folder", () => {
    expect(() => indexRepo("/definitely/not/here")).toThrow(/Not a directory/);
  });
});

describe("extractSymbols", () => {
  it("finds functions, classes, types and constants in TypeScript", () => {
    const text = "export async function planMoments() {}\nexport class MomentPlanner {}\nexport interface PlanOptions {}\nexport type Planner = {};\nexport const MAX_PLANNER_INTERACTIONS = 5;\nfunction helperThing() {}\n";
    expect(extractSymbols(text, "typescript").map((s) => [s.name, s.kind, s.line])).toEqual([
      ["planMoments", "function", 1],
      ["MomentPlanner", "class", 2],
      ["PlanOptions", "interface", 3],
      ["Planner", "type", 4],
      ["MAX_PLANNER_INTERACTIONS", "const", 5],
      ["helperThing", "function", 6],
    ]);
  });

  it("finds Rust, Python and Go definitions", () => {
    expect(extractSymbols("pub async fn write_arec() {}\nstruct Transcript {}\n", "rust").map((s) => s.name)).toEqual(["write_arec", "Transcript"]);
    expect(extractSymbols("def load_user():\n    pass\nclass UserStore:\n    pass\n", "python").map((s) => s.name)).toEqual(["load_user", "UserStore"]);
    expect(extractSymbols("func (s *Server) HandleLogin() {}\ntype Router struct {}\n", "go").map((s) => s.name)).toEqual(["HandleLogin", "Router"]);
  });

  it("ignores very short and noisy names, and unknown languages", () => {
    expect(extractSymbols("function go() {}\nfunction main() {}\n", "typescript")).toEqual([]);
    expect(extractSymbols("function planMoments() {}", "cobol")).toEqual([]);
  });
});

describe("normalizeSpoken", () => {
  it("turns spoken file names back into file names", () => {
    expect(normalizeSpoken("open ci dot yml and mod dot rs")).toBe("open ci.yml and mod.rs");
    expect(normalizeSpoken("packages slash capture")).toBe("packages/capture");
    expect(normalizeSpoken("a dot of paint")).toBe("a dot of paint");
  });
});

describe("linkText", () => {
  const index = indexRepo(makeMiniRepo(true));

  it("links an exact path, with or without a folder", () => {
    expect(paths(linkText(index, said("it is all in packages/capture/src/ffmpegArgs.ts")))[0]).toBe("packages/capture/src/ffmpegArgs.ts");
    expect(paths(linkText(index, said("look at ffmpegArgs.ts")))[0]).toBe("packages/capture/src/ffmpegArgs.ts");
  });

  it("matches speech-to-text spellings: words that squash into a symbol", () => {
    const links = linkText(index, said("then plan moments decides which frames matter"));
    expect(links[0].path).toBe("packages/moments/src/index.ts");
    expect(links[0].symbols[0].name).toBe("planMoments");
    expect(links[0].snippet?.text).toContain("export async function planMoments");
    expect(links[0].evidence[0]).toMatch(/plan moments/);
  });

  it("matches a snake_case or PascalCase symbol said as words, across languages", () => {
    expect(paths(linkText(index, said("it opens a connection through open connection")))[0]).toBe("src/db/connection.py");
    expect(paths(linkText(index, said("the session store keeps users")))[0]).toBe("src/auth/login.ts");
  });

  it("does not let an ambiguous file name beat a specific one", () => {
    const links = linkText(index, said("the capture package exports index dot ts and pick H264 encoder"));
    expect(links[0].path).toBe("packages/capture/src/ffmpegArgs.ts");
  });

  it("uses a mentioned folder to choose between files with the same name", () => {
    const links = linkText(index, said("in the config package, index.ts has load config"));
    expect(links[0].path).toBe("packages/config/src/index.ts");
  });

  it("trusts a caption or a clicked label more than speech", () => {
    const spoken = linkText(index, said("this file"));
    expect(spoken).toEqual([]);
    const links = linkText(index, [{ text: "this file", weight: 1, label: "said" }, { text: "pnpm-workspace.yaml", weight: 1.5, label: "visible" }]);
    expect(paths(links)).toEqual(["pnpm-workspace.yaml"]);
    expect(links[0].evidence[0]).toMatch(/^visible/);
  });

  it("falls back to a folder when only the folder was talked about", () => {
    const links = linkText(index, said("everything here lives in the moments package"));
    expect(paths(links)).toContain("packages/moments/");
  });

  it("does not match sentence fragments or function words to identifiers", () => {
    expect(linkText(index, said("for the open and the connection of things in general"))).toEqual([]);
  });

  it("returns nothing for text that mentions nothing in the repository", () => {
    expect(linkText(index, said("hello and welcome to my channel"))).toEqual([]);
  });

  it("respects maxLinks and gives deterministic scores", () => {
    const text = "ffmpegArgs.ts, planMoments, loadConfig, authenticateUser and DatabasePool";
    const first = linkText(index, said(text), { maxLinks: 2 });
    expect(first).toHaveLength(2);
    expect(linkText(index, said(text), { maxLinks: 2 })).toEqual(first);
  });
});
