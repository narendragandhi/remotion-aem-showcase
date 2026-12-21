import {
  answerTranscript,
  narrationClip,
  phrasesFor,
  questionTranscript,
  type Narration,
  type QuizConfig
} from "./quizModel";

export const QUIZ_FPS = 30;

/** Seconds. Narration starts after LEAD; the question then holds for THINK so viewers can answer. */
export const timing = {
  intro: 3.5,
  outro: 4,
  lead: 0.4,
  think: 2.5,
  tail: 1.2,
  wordsPerSecond: 2.6,
  /** Extra hold while the timer runs, since narration doesn't read code or describe images. */
  codeLineSeconds: 0.6,
  image: 1.5
};

export type Segment = {
  kind: "intro" | "question" | "answer" | "outro";
  /** Zero-based question index for question and answer segments. */
  index?: number;
  from: number;
  durationInFrames: number;
  /** Clip path relative to public/quiz/, without the .mp3 extension. */
  clip?: string;
  /** Length of the narration clip in frames, when there is one. */
  clipFrames?: number;
  /** Frames from the segment start until the answer timer starts (question segments only). */
  thinkFrom?: number;
};

const mediaSeconds = (question: QuizConfig["questions"][number]) =>
  (question.code ? question.code.content.split("\n").length * timing.codeLineSeconds : 0) +
  (question.image ? timing.image : 0);

const readingSeconds = (text: string) =>
  Math.max(4, text.split(/\s+/).length / timing.wordsPerSecond);

/**
 * Lays out the video. A step uses its narration clip's length when the clip is current;
 * otherwise it holds long enough to read the text. The completion clip is left out because
 * it announces a score, which a video viewer doesn't have.
 */
export function buildTimeline(
  quizId: string,
  config: QuizConfig,
  narration: Narration,
  clipSeconds: Record<string, number>,
  fps = QUIZ_FPS
): Segment[] {
  const segments: Segment[] = [];
  let from = 0;
  const push = (segment: Omit<Segment, "from">) => {
    segments.push({ ...segment, from });
    from += segment.durationInFrames;
  };
  const frames = (seconds: number) => Math.round(seconds * fps);

  const words = phrasesFor(config);
  push({ kind: "intro", durationInFrames: frames(timing.intro) });
  config.questions.forEach((question, index) => {
    const total = config.questions.length;
    const questionClip = narrationClip(quizId, config, narration, index, false);
    const questionSpeech =
      (questionClip && clipSeconds[questionClip]) ||
      readingSeconds(questionTranscript(question, index, total, words));
    const thinkFrom = frames(timing.lead + questionSpeech);
    push({
      kind: "question",
      index,
      clip: questionClip,
      clipFrames:
        questionClip && clipSeconds[questionClip] ? frames(clipSeconds[questionClip]) : undefined,
      thinkFrom,
      durationInFrames: thinkFrom + frames(timing.think + mediaSeconds(question))
    });

    const answerClip = narrationClip(quizId, config, narration, index, true);
    const answerSpeech =
      (answerClip && clipSeconds[answerClip]) || readingSeconds(answerTranscript(question, words));
    push({
      kind: "answer",
      index,
      clip: answerClip,
      clipFrames:
        answerClip && clipSeconds[answerClip] ? frames(clipSeconds[answerClip]) : undefined,
      durationInFrames: frames(timing.lead + answerSpeech + timing.tail)
    });
  });
  push({ kind: "outro", durationInFrames: frames(timing.outro) });
  return segments;
}

export const timelineFrames = (segments: Segment[]) =>
  segments.reduce((total, segment) => total + segment.durationInFrames, 0);
