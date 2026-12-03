import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import type { ArecDocument, Tour } from "../types.js";
import { tourSchema } from "../types.js";
import { renderTourMarkdown } from "./markdown.js";

export interface WriteResult {
  markdownPath: string;
  tourJsonPath: string;
  assetsDir: string;
  copiedFrames: number;
  tour: Tour;
}

/**
 * Write the outputs:
 *   <outDir>/ARCHITECTURE_TOUR.md
 *   <outDir>/.codewalk/tour.json
 *   <outDir>/.codewalk/assets/chapter-NN-MMmSSs.jpg   (relative links, so GitHub renders them)
 */
export function writeTourOutputs(tour: Tour, doc: ArecDocument, options: { outDir: string; repoRoot: string }): WriteResult {
  const codewalkDir = join(options.outDir, ".codewalk");
  const assetsDir = join(codewalkDir, "assets");
  rmSync(assetsDir, { recursive: true, force: true });
  mkdirSync(assetsDir, { recursive: true });

  let copiedFrames = 0;
  const chapters = tour.chapters.map((chapter) => {
    if (!chapter.screenshot) return chapter;
    const name = `chapter-${String(chapter.index + 1).padStart(2, "0")}-${chapter.timestamp.replace(/:/g, "m")}s.jpg`;
    try {
      copyFileSync(join(doc.dir, chapter.screenshot), join(assetsDir, name));
      copiedFrames++;
      return { ...chapter, screenshot: posix.join("assets", name) };
    } catch {
      return { ...chapter, screenshot: null };
    }
  });
  const finalTour: Tour = tourSchema.parse({ ...tour, chapters });

  const tourJsonPath = join(codewalkDir, "tour.json");
  writeFileSync(tourJsonPath, `${JSON.stringify(finalTour, null, 2)}\n`);
  const markdownPath = join(options.outDir, "ARCHITECTURE_TOUR.md");
  writeFileSync(markdownPath, renderTourMarkdown(finalTour, { outDir: options.outDir, repoRoot: options.repoRoot }));
  return { markdownPath, tourJsonPath, assetsDir, copiedFrames, tour: finalTour };
}
