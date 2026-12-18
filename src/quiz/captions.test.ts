import { describe, expect, it } from "vitest";
import { buildCaptions, splitCue } from "./captions";
import { parseQuizConfig, questionTranscript } from "./quizModel";
import { buildTimeline, QUIZ_FPS, timing } from "./quizTimeline";

describe("splitCue", () => {
  it("keeps short sentences whole and splits long ones at word boundaries", () => {
    expect(splitCue("Question 1 of 2. Short?")).toEqual(["Question 1 of 2.", "Short?"]);
    const long = "Option A. " + "word ".repeat(40).trim() + ".";
    for (const cue of splitCue(long)) expect(cue.length).toBeLessThanOrEqual(84);
    expect(splitCue(long).join(" ")).toBe(long);
  });
});

describe("buildCaptions", () => {
  const config = parseQuizConfig({
    title: "Quiz",
    questions: [
      {
        id: "a",
        topic: "T",
        prompt: "First?",
        options: ["Yes", "No"],
        answer: 0,
        explanation: "E."
      },
      {
        id: "b",
        topic: "T",
        prompt: "Second?",
        options: ["Yes", "No"],
        answer: 1,
        explanation: "F."
      }
    ]
  });
  const narration = {
    a: { question: questionTranscript(config.questions[0], 0, 2) }
  };
  const segments = buildTimeline("demo", config, narration, { "demo/narration/a-question": 4 });
  const vtt = buildCaptions(config, segments, QUIZ_FPS);

  it("captions only narrated steps, starting when the clip starts", () => {
    expect(vtt.startsWith("WEBVTT\n")).toBe(true);
    const cues = [...vtt.matchAll(/(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})\n(.+)/g)];
    expect(cues.map((cue) => cue[3]).join(" ")).toBe(
      "Question 1 of 2. First? Option A. Yes. Option B. No."
    );
    const start = (segments[1].from + timing.lead * QUIZ_FPS) / QUIZ_FPS;
    const seconds = (stamp: string) => {
      const [h, m, s] = stamp.split(":").map(Number);
      return h * 3600 + m * 60 + s;
    };
    expect(seconds(cues[0][1])).toBeCloseTo(start, 2);
    expect(seconds(cues.at(-1)![2])).toBeCloseTo(start + 4, 1);
  });
});
