/**
 * Render a quiz to MP4 with narration.
 *
 *   npm run render:quiz -- <quiz-id> [16x9|9x16|1x1 ...]   # default: all three formats
 *   npm run render:quiz -- <quiz-id> 1x1 --frames 0-149     # a 5-second excerpt
 *
 * Formats come from src/quiz/formats.json. Uses the Node API rather than `remotion render`,
 * because remotion.config.ts mutes
 * every CLI render (the spotlight videos have no audio). Output: out/quiz/<id>-<format>.mp4
 * with a captions track, plus the same captions as out/quiz/<id>-<format>.vtt.
 * QUIZ_RENDER_CONCURRENCY=2 lowers memory use if the browser crashes mid-render.
 */
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import quizFormats from "../src/quiz/formats.json" with { type: "json" };

const formats = Object.keys(quizFormats);
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { frames: { type: "string" } }
});
// --frames 0-149 renders a short excerpt (a CI smoke test) instead of the whole quiz.
const frameRange = values.frames
  ?.match(/^(\d+)-(\d+)$/)
  ?.slice(1)
  .map(Number);
if (values.frames && !frameRange) {
  console.error("--frames takes a range such as 0-149");
  process.exit(1);
}
const [quizId, ...requested] = positionals;
const chosen = requested.length ? requested : formats;
if (
  !quizId ||
  !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(quizId) ||
  chosen.some((f) => !formats.includes(f))
) {
  console.error(`usage: render-quiz <quiz-id> [${formats.join("|")} ...]`);
  process.exit(1);
}

const serveUrl = await bundle({
  entryPoint: resolve("src/quiz/index.tsx"),
  publicDir: resolve("public")
});
mkdirSync("out/quiz", { recursive: true });

for (const format of chosen) {
  const inputProps = { quizId };
  const composition = await selectComposition({ serveUrl, id: `Quiz-${format}`, inputProps });
  const outputLocation = `out/quiz/${quizId}-${format}.mp4`;
  let last = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    outputLocation,
    ...(frameRange ? { frameRange } : {}),
    // Fewer parallel browser tabs if renders crash on a busy machine (default: Remotion's choice).
    concurrency: process.env.QUIZ_RENDER_CONCURRENCY
      ? Number(process.env.QUIZ_RENDER_CONCURRENCY)
      : null,
    timeoutInMilliseconds: 120_000,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) process.stdout.write(`\r${format}: ${(last = pct)}%`);
    }
  });
  // Captions (WCAG 1.2.2): a .vtt beside the MP4 and the same cues as a soft subtitle track.
  const { captions, captionLanguage } = composition.props;
  const vtt = outputLocation.replace(/\.mp4$/, ".vtt");
  writeFileSync(vtt, captions);
  const muxed = outputLocation.replace(/\.mp4$/, ".captioned.mp4");
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    outputLocation,
    "-i",
    vtt,
    "-map",
    "0",
    "-map",
    "1",
    "-c",
    "copy",
    "-c:s",
    "mov_text",
    "-metadata:s:s:0",
    `language=${captionLanguage}`,
    muxed
  ]);
  renameSync(muxed, outputLocation);
  const frames = frameRange ? frameRange[1] - frameRange[0] + 1 : composition.durationInFrames;
  const seconds = (frames / composition.fps).toFixed(1);
  console.log(
    `\r${format}: ${outputLocation} (${seconds}s, ${composition.width}x${composition.height})`
  );
}
