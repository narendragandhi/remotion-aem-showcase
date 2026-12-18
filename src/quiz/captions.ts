import { answerTranscript, phrasesFor, questionTranscript, type QuizConfig } from "./quizModel";
import { timing, type Segment } from "./quizTimeline";

/** ISO 639-2 codes for the MP4 subtitle track. */
export const captionLanguage = { en: "eng", es: "spa", fr: "fra" } as const;

const MAX_CUE_CHARS = 84;

/** Splits narration into short cues at sentence, then comma, then word boundaries. */
export function splitCue(text: string, max = MAX_CUE_CHARS): string[] {
  const cues: string[] = [];
  for (const sentence of text.match(/[^.?!]+[.?!]*\s*/g) ?? [text]) {
    let rest = sentence.trim();
    while (rest.length > max) {
      const window = rest.slice(0, max + 1);
      const cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf(" "));
      const at = cut > max / 3 ? cut + 1 : max;
      cues.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) cues.push(rest);
  }
  return cues;
}

const stamp = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};

/**
 * WebVTT captions for the narrated video (WCAG 1.2.2). Each narrated step's transcript is
 * split into short cues spread over the clip in proportion to their length.
 */
export function buildCaptions(config: QuizConfig, segments: Segment[], fps: number): string {
  const words = phrasesFor(config);
  const total = config.questions.length;
  const lines = ["WEBVTT", ""];
  for (const segment of segments) {
    if (!segment.clip || !segment.clipFrames || segment.index === undefined) continue;
    const question = config.questions[segment.index];
    const text =
      segment.kind === "question"
        ? questionTranscript(question, segment.index, total, words)
        : answerTranscript(question, words);
    const cues = splitCue(text);
    const characters = cues.reduce((sum, cue) => sum + cue.length, 0);
    let at = (segment.from + Math.round(timing.lead * fps)) / fps;
    const duration = segment.clipFrames / fps;
    for (const cue of cues) {
      const length = (duration * cue.length) / characters;
      lines.push(`${stamp(at)} --> ${stamp(at + length)}`, cue, "");
      at += length;
    }
  }
  return lines.join("\n");
}
