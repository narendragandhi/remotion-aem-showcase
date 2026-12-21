import { describe, expect, it } from "vitest";
import {
  answerTranscript,
  parseQuizConfig,
  questionTranscript,
  type QuizConfig
} from "./quizModel";
import { buildTimeline, QUIZ_FPS, timelineFrames, timing } from "./quizTimeline";

const config: QuizConfig = parseQuizConfig({
  title: "Quiz",
  questions: [
    { id: "one", topic: "T", prompt: "First?", options: ["A", "B"], answer: 0, explanation: "E1." },
    {
      id: "two",
      topic: "T",
      prompt: "Second?",
      options: ["A", "B"],
      answer: 1,
      explanation: "E2."
    },
    {
      id: "three",
      type: "text",
      topic: "T",
      prompt: "Third?",
      answer: ["C"],
      explanation: "E3.",
      code: { content: "line 1\nline 2\nline 3" }
    }
  ]
});
const current = {
  one: {
    question: questionTranscript(config.questions[0], 0, 3),
    answer: answerTranscript(config.questions[0])
  }
};

describe("buildTimeline", () => {
  const segments = buildTimeline("demo", config, current, {
    "demo/narration/one-question": 6,
    "demo/narration/one-answer": 5
  });

  it("orders intro, a question and answer per question, then outro", () => {
    expect(segments.map((s) => `${s.kind}${s.index ?? ""}`)).toEqual([
      "intro",
      "question0",
      "answer0",
      "question1",
      "answer1",
      "question2",
      "answer2",
      "outro"
    ]);
  });

  it("places segments back to back", () => {
    segments.slice(1).forEach((segment, i) => {
      expect(segment.from).toBe(segments[i].from + segments[i].durationInFrames);
    });
    expect(timelineFrames(segments)).toBe(
      segments.at(-1)!.from + segments.at(-1)!.durationInFrames
    );
  });

  it("sizes narrated steps to the clip and holds for the answer timer", () => {
    const question = segments[1];
    expect(question.clip).toBe("demo/narration/one-question");
    expect(question.thinkFrom).toBe(Math.round((timing.lead + 6) * QUIZ_FPS));
    expect(question.durationInFrames).toBe(question.thinkFrom! + timing.think * QUIZ_FPS);
    expect(segments[2].durationInFrames).toBe(
      Math.round((timing.lead + 5 + timing.tail) * QUIZ_FPS)
    );
  });

  it("holds code questions longer, since narration doesn't read code", () => {
    const code = segments[5];
    expect(code.durationInFrames - code.thinkFrom!).toBe(
      Math.round((timing.think + 3 * timing.codeLineSeconds) * QUIZ_FPS)
    );
  });

  it("drops narration that isn't current and falls back to reading time", () => {
    const unnarrated = segments[3];
    expect(unnarrated.clip).toBeUndefined();
    expect(unnarrated.durationInFrames).toBeGreaterThanOrEqual(4 * QUIZ_FPS);
  });
});
