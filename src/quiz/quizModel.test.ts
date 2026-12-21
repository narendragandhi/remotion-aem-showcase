import { describe, expect, it } from "vitest";
import { phrases } from "./i18n";
import {
  answerTranscript,
  choices,
  correctLabel,
  isCorrect,
  narrationClip,
  parseQuizConfig,
  parseQuizIndex,
  questionTranscript,
  type Question,
  type QuizConfigInput
} from "./quizModel";

const base = { topic: "T", prompt: "P?", explanation: "E." };
const quiz = (questions: unknown[], extra: Partial<QuizConfigInput> = {}) =>
  parseQuizConfig({ title: "Quiz", questions, ...extra });
const one = (question: Record<string, unknown>) =>
  quiz([{ id: "q", ...base, ...question }]).questions[0];

describe("quiz schema", () => {
  it("treats a question without a type as single choice", () => {
    expect(one({ options: ["A", "B"], answer: 1 }).type).toBe("single");
  });

  it("defaults the locale to English", () => {
    expect(quiz([{ id: "q", ...base, options: ["A", "B"], answer: 0 }]).locale).toBe("en");
  });

  it("rejects an answer index past the last choice", () => {
    expect(() => one({ options: ["A", "B"], answer: 2 })).toThrow(/questions\.0\.answer/);
  });

  it("rejects multiple-choice indexes that don't exist or repeat", () => {
    expect(() => one({ type: "multiple", options: ["A", "B"], answer: [0, 3] })).toThrow(/answer/);
    expect(() => one({ type: "multiple", options: ["A", "B"], answer: [1, 1] })).toThrow(/once/);
  });

  it("requires accepted answers for free text and a boolean for true/false", () => {
    expect(() => one({ type: "text", answer: [] })).toThrow();
    expect(() => one({ type: "true-false", answer: "yes" })).toThrow();
  });

  it("rejects duplicate question IDs", () => {
    const q = { id: "q", ...base, options: ["A", "B"], answer: 0 };
    expect(() => quiz([q, q])).toThrow(/unique/);
  });

  it("only accepts image paths inside the quiz folder or https URLs", () => {
    const withImage = (src: string) =>
      one({ options: ["A", "B"], answer: 0, image: { src, alt: "Diagram" } });
    expect(withImage("media/tiers.svg").image?.src).toBe("media/tiers.svg");
    expect(withImage("https://example.com/a.png").image?.src).toBe("https://example.com/a.png");
    for (const bad of ["../secrets.json", "/etc/passwd", "http://example.com/a.png"]) {
      expect(() => withImage(bad)).toThrow(/quiz folder/);
    }
  });

  it("requires alt text for images", () => {
    expect(() =>
      one({ options: ["A", "B"], answer: 0, image: { src: "a.png", alt: "" } })
    ).toThrow();
  });

  it("rejects quiz IDs that could escape the quiz folder", () => {
    expect(() => parseQuizIndex({ quizzes: ["../secrets"] })).toThrow();
  });
});

describe("grading", () => {
  it("grades single choice by index", () => {
    const q = one({ options: ["A", "B"], answer: 1 });
    expect(isCorrect(q, [1])).toBe(true);
    expect(isCorrect(q, [0])).toBe(false);
  });

  it("needs exactly the right set for multiple choice, in any order", () => {
    const q = one({ type: "multiple", options: ["A", "B", "C"], answer: [2, 0] });
    expect(isCorrect(q, [0, 2])).toBe(true);
    expect(isCorrect(q, [2, 0])).toBe(true);
    expect(isCorrect(q, [0])).toBe(false);
    expect(isCorrect(q, [0, 1, 2])).toBe(false);
  });

  it("maps true/false to the first and second choice", () => {
    const q = one({ type: "true-false", answer: false });
    expect(choices(q, phrases.fr)).toEqual(["Vrai", "Faux"]);
    expect(isCorrect(q, [1])).toBe(true);
    expect(isCorrect(q, [0])).toBe(false);
  });

  it("matches free text ignoring case, spacing, and trailing punctuation", () => {
    const q = one({ type: "text", answer: ["Sling Model", "SlingModel"] });
    expect(isCorrect(q, "  sling   model. ")).toBe(true);
    expect(isCorrect(q, "slingmodel")).toBe(true);
    expect(isCorrect(q, "sling")).toBe(false);
    expect(isCorrect(q, [0])).toBe(false);
  });

  it("treats a missing response as wrong", () => {
    expect(isCorrect(one({ options: ["A", "B"], answer: 0 }), undefined as never)).toBe(false);
  });
});

describe("transcripts", () => {
  const single: Question = one({ options: ["A model", "A farm"], answer: 0 });

  it("keeps the English wording the recorded clips were made from", () => {
    expect(questionTranscript(single, 0, 3)).toBe(
      "Question 1 of 3. P? Option A. A model. Option B. A farm."
    );
    expect(answerTranscript(single)).toBe("The correct answer is A model. E.");
  });

  it("asks for every answer and lists them for multiple choice", () => {
    const q = one({ type: "multiple", options: ["X", "Y", "Z"], answer: [0, 2] });
    expect(questionTranscript(q, 1, 2)).toBe(
      "Question 2 of 2. P? Choose all that apply. Option A. X. Option B. Y. Option C. Z."
    );
    expect(answerTranscript(q)).toBe("The correct answers are X and Z. E.");
  });

  it("skips choices for free text and names the first accepted answer", () => {
    const q = one({ type: "text", answer: ["HTL", "Sightly"] });
    expect(questionTranscript(q, 0, 1)).toBe("Question 1 of 1. P? Type your answer.");
    expect(answerTranscript(q)).toBe("The correct answer is HTL. E.");
    expect(correctLabel(q, phrases.en)).toBe("HTL");
  });

  it("speaks Spanish and French", () => {
    const q = one({ type: "true-false", answer: true });
    expect(questionTranscript(q, 0, 4, phrases.es)).toBe(
      "Pregunta 1 de 4. P? Opción A. Verdadero. Opción B. Falso."
    );
    expect(answerTranscript(q, phrases.fr)).toBe("La bonne réponse est Vrai. E.");
  });
});

describe("narrationClip", () => {
  const config = quiz([{ id: "fdm", ...base, options: ["A", "B"], answer: 0 }]);
  const question = config.questions[0];
  const current = {
    fdm: { question: questionTranscript(question, 0, 1), answer: answerTranscript(question) }
  };

  it("plays a clip only when its transcript matches the current text", () => {
    expect(narrationClip("forms", config, current, 0, false)).toBe("forms/narration/fdm-question");
    expect(narrationClip("forms", config, current, 0, true)).toBe("forms/narration/fdm-answer");
    const stale = { fdm: { ...current.fdm, answer: "Old explanation." } };
    expect(narrationClip("forms", config, stale, 0, true)).toBeUndefined();
    expect(narrationClip("forms", config, {}, 0, false)).toBeUndefined();
  });

  it("uses the locale's shared completion clip only when it is current", () => {
    expect(narrationClip("forms", config, {}, 1, false, phrases.en.complete)).toBe(
      "narration/complete-en"
    );
    expect(narrationClip("forms", config, {}, 1, false, "Something older.")).toBeUndefined();
    const spanish = quiz([{ id: "fdm", ...base, options: ["A", "B"], answer: 0 }], {
      locale: "es"
    });
    expect(narrationClip("forms", spanish, {}, 1, false, phrases.es.complete)).toBe(
      "narration/complete-es"
    );
  });
});
