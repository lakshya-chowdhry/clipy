import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const fixtureDir = fileURLToPath(new URL("../fixtures/clipy-tour", import.meta.url));

export function tmp(prefix = "codewalk-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function writeFiles(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
}

/** A tiny repository with the names the demo narration talks about, plus decoys. */
export const MINI_REPO: Record<string, string> = {
  "package.json": '{ "name": "mini" }\n',
  "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
  "packages/capture/src/index.ts": "export * from './ffmpegArgs.js';\n",
  "packages/capture/src/ffmpegArgs.ts": "export function pickH264Encoder(text: string) {\n  return text;\n}\n\nexport function buildFfmpegArgs(plan: unknown): string[] {\n  return [];\n}\n",
  "packages/moments/src/index.ts": "export async function planMoments(input: unknown) {\n  return input;\n}\n",
  "packages/config/src/index.ts": "export function loadConfig() {\n  return {};\n}\n",
  "packages/transcribe/src/index.ts": "export {};\n",
  "src/auth/login.ts": "export function authenticateUser(name: string) {\n  return name;\n}\n\nexport class SessionStore {}\n",
  "src/db/connection.py": "class DatabasePool:\n    pass\n\ndef open_connection():\n    pass\n",
  "README.md": "# mini\n",
};

export function makeMiniRepo(withGit = false): string {
  const root = tmp("codewalk-repo-");
  writeFiles(root, MINI_REPO);
  if (withGit) {
    const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
    git("init", "-q");
    git("add", ".");
  }
  return root;
}

/** Copy the demo recording so a test can change it. */
export function copyFixture(): string {
  const dir = tmp("codewalk-arec-");
  cpSync(fixtureDir, dir, { recursive: true });
  return dir;
}
