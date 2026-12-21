/**
 * Check or generate quiz voiceover clips.
 *
 *   npm run quiz:narration -- <quiz-id>                      # report ok / missing / stale clips
 *   npm run quiz:narration -- <quiz-id> --generate           # synthesize missing and stale clips
 *   npm run quiz:narration -- <quiz-id> --generate --backend say   # macOS voice, for drafts only
 *
 * Kokoro (default backend) needs `pip install kokoro-onnx soundfile` (KOKORO_PYTHON picks the
 * interpreter, e.g. a venv) and the model files:
 *   KOKORO_MODEL=/path/kokoro-v1.0.onnx KOKORO_VOICES=/path/voices-v1.0.bin
 * Clips are written as 24 kHz mono MP3 via ffmpeg. The text comes from the same functions
 * the quiz page uses, so a generated clip always matches what the page expects. The voice
 * follows the quiz's locale; the shared completion clip for that locale is checked too.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Locale } from "../src/quiz/i18n";
import {
  answerTranscript,
  idPattern,
  parseCompleteNarration,
  parseQuizConfig,
  phrasesFor,
  questionTranscript,
  type Narration
} from "../src/quiz/quizModel";

/** Kokoro voice and espeak language per locale, and a macOS voice for drafts. */
const voices: Record<Locale, { kokoro: string; lang: string; say: string }> = {
  en: { kokoro: "af_heart", lang: "en-us", say: "Samantha" },
  es: { kokoro: "ef_dora", lang: "es", say: "Mónica" },
  fr: { kokoro: "ff_siwis", lang: "fr-fr", say: "Thomas" }
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    generate: { type: "boolean", default: false },
    backend: { type: "string", default: "kokoro" },
    voice: { type: "string" }
  }
});

const quizId = positionals[0];
if (!quizId || !idPattern.test(quizId)) {
  console.error(
    "usage: quiz-narration <quiz-id> [--generate] [--backend kokoro|say] [--voice name]"
  );
  process.exit(1);
}
const backend = values.backend;
if (backend !== "kokoro" && backend !== "say") {
  console.error(`Unknown backend "${backend}". Use kokoro or say.`);
  process.exit(1);
}

const quizDir = resolve("public/quiz", quizId);
const narrationDir = join(quizDir, "narration");
const transcriptsFile = join(narrationDir, "transcripts.json");
const config = parseQuizConfig(
  JSON.parse(readFileSync(join(quizDir, "config.json"), "utf8")),
  `${quizId}/config.json`
);
const transcripts: Narration = existsSync(transcriptsFile)
  ? JSON.parse(readFileSync(transcriptsFile, "utf8"))
  : {};
const sharedDir = resolve("public/quiz/narration");
const sharedFile = join(sharedDir, "transcripts.json");
const shared = parseCompleteNarration(
  existsSync(sharedFile) ? JSON.parse(readFileSync(sharedFile, "utf8")) : {}
);
const words = phrasesFor(config);
const voice = voices[config.locale];

type Clip = { name: string; mp3: string; text: string; status: string; record: () => void };
const status = (mp3: string, recorded: string | undefined, text: string) =>
  !existsSync(mp3) ? "missing" : recorded !== text ? "stale" : "ok";

const clips: Clip[] = config.questions.flatMap((question, index) =>
  (
    [
      ["question", questionTranscript(question, index, config.questions.length, words)],
      ["answer", answerTranscript(question, words)]
    ] as const
  ).map(([kind, text]) => {
    const mp3 = join(narrationDir, `${question.id}-${kind}.mp3`);
    return {
      name: `${question.id}-${kind}`,
      mp3,
      text,
      status: status(mp3, transcripts[question.id]?.[kind], text),
      record: () => {
        transcripts[question.id] = { ...transcripts[question.id], [kind]: text };
        writeFileSync(transcriptsFile, `${JSON.stringify(transcripts, null, 2)}\n`);
      }
    };
  })
);
const completeMp3 = join(sharedDir, `complete-${config.locale}.mp3`);
clips.push({
  name: `(shared) complete-${config.locale}`,
  mp3: completeMp3,
  text: words.complete,
  status: status(completeMp3, shared[config.locale], words.complete),
  record: () => {
    shared[config.locale] = words.complete;
    writeFileSync(sharedFile, `${JSON.stringify(shared, null, 2)}\n`);
  }
});

for (const clip of clips) console.log(`${clip.status.padEnd(8)} ${clip.name}`);
const orphans = Object.keys(transcripts).filter(
  (id) => !config.questions.some((question) => question.id === id)
);
for (const id of orphans) console.log(`orphan   ${id} (in transcripts.json, not in config.json)`);

const todo = clips.filter((clip) => clip.status !== "ok");
console.log(`\n${clips.length - todo.length}/${clips.length} clips current.`);
if (!values.generate || todo.length === 0) process.exit(0);

const { KOKORO_MODEL, KOKORO_VOICES } = process.env;
if (backend === "kokoro" && (!KOKORO_MODEL || !KOKORO_VOICES)) {
  console.error("Set KOKORO_MODEL and KOKORO_VOICES to the kokoro-onnx model and voices files.");
  process.exit(1);
}

function synthesize(text: string, wav: string) {
  if (backend === "say") {
    execFileSync("say", [
      "-v",
      values.voice ?? voice.say,
      "-o",
      wav,
      "--data-format=LEI16@24000",
      text
    ]);
    return;
  }
  const python = [
    "import sys, soundfile",
    "from kokoro_onnx import Kokoro",
    "model, voices, voice, lang, out, text = sys.argv[1:]",
    "samples, rate = Kokoro(model, voices).create(text, voice=voice, speed=1.0, lang=lang)",
    "soundfile.write(out, samples, rate)"
  ].join("\n");
  execFileSync(
    process.env.KOKORO_PYTHON ?? "python3",
    [
      "-c",
      python,
      KOKORO_MODEL!,
      KOKORO_VOICES!,
      values.voice ?? voice.kokoro,
      voice.lang,
      wav,
      text
    ],
    {
      stdio: ["ignore", "ignore", "inherit"]
    }
  );
}

mkdirSync(narrationDir, { recursive: true });
mkdirSync(sharedDir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "quiz-narration-"));
try {
  for (const clip of todo) {
    const wav = join(work, "clip.wav");
    synthesize(clip.text, wav);
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      wav,
      "-ac",
      "1",
      "-ar",
      "24000",
      "-b:a",
      "64k",
      clip.mp3
    ]);
    // Record after every clip so an interrupted run keeps the clips it finished.
    clip.record();
    console.log(`wrote    ${clip.name}.mp3`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
