import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  imageFileName,
  questionFields,
  questionFromAem,
  quizFields,
  quizFromAem,
  type AemQuestion,
  type FragmentField
} from "./aemMapping";
import { parseQuizConfig } from "./quizModel";

/** What the persisted query returns for a fragment created from these fields. */
function asAem(path: string, fields: FragmentField[]): AemQuestion {
  const one = (name: string) => fields.find((field) => field.name === name)?.values[0] ?? null;
  const many = (name: string) => fields.find((field) => field.name === name)?.values ?? null;
  const plain = (name: string) => (one(name) === null ? null : { plaintext: one(name)! });
  return {
    _path: path,
    questionId: one("questionId")!,
    type: one("type")!,
    topic: one("topic")!,
    sceneTitle: one("sceneTitle"),
    options: many("options"),
    correct: many("correct"),
    source: one("source"),
    imageAlt: one("imageAlt"),
    codeLanguage: one("codeLanguage"),
    prompt: plain("prompt"),
    explanation: plain("explanation"),
    code: plain("code"),
    image: one("image") === null ? null : { _path: one("image")! }
  };
}

describe("AEM mapping", () => {
  // The demo quiz has one question of every type, an image, and code.
  const config = parseQuizConfig(
    JSON.parse(readFileSync("public/quiz/aem-dev-basics/config.json", "utf8"))
  );

  it("round-trips every question type through fragment fields unchanged", () => {
    const questions = config.questions.map((question) => {
      const image = question.image && `/content/dam/aem-quiz/demo/${question.image.src}`;
      const aem = asAem(
        `/content/dam/aem-quiz/demo/${question.id}`,
        questionFields(question, image)
      );
      return questionFromAem(
        aem,
        aem.image ? `media/${imageFileName(aem.image._path)}` : undefined
      );
    });
    const fields = quizFields(config, []);
    const item = {
      _path: "/content/dam/aem-quiz/demo/quiz",
      title: fields.find((f) => f.name === "title")!.values[0],
      subject: fields.find((f) => f.name === "subject")!.values[0],
      locale: fields.find((f) => f.name === "locale")!.values[0],
      description: { plaintext: fields.find((f) => f.name === "description")!.values[0] },
      questions: []
    };
    const pulled = parseQuizConfig(quizFromAem(item, questions, "2026-01-01T00:00:00Z"));
    expect({ ...pulled, origin: undefined }).toEqual({ ...config, origin: undefined });
  });

  it("lets authors list correct answers by option text", () => {
    const multiple = config.questions.find((q) => q.type === "multiple")!;
    const field = questionFields(multiple).find((f) => f.name === "correct")!;
    expect(field.values).toEqual([
      "Clients request them with GET",
      "Responses can be cached by Dispatcher and the CDN"
    ]);
  });

  it("explains author mistakes with the fragment path", () => {
    const base = asAem("/content/dam/q", questionFields(config.questions[0]));
    expect(() => questionFromAem({ ...base, correct: ["Nope"] })).toThrow(
      '(/content/dam/q) "Nope" in Correct answers isn\'t one of the options.'
    );
    expect(() => questionFromAem({ ...base, correct: ["AEM Author", "Dispatcher"] })).toThrow(
      /exactly one correct answer/
    );
    expect(() => questionFromAem({ ...base, type: "true-false", correct: ["yes"] })).toThrow(
      /"true" or "false"/
    );
    expect(() => questionFromAem({ ...base, type: "essay" })).toThrow(/unknown question type/);
  });

  it("only copies image files from the DAM", () => {
    expect(imageFileName("/content/dam/aem-quiz/x/media/request-path.svg")).toBe(
      "request-path.svg"
    );
    expect(imageFileName("/content/dam/a/photo.JPG")).toBe("photo.JPG");
    for (const bad of [
      "/content/dam/a/page.html",
      "/content/dam/a/run.js",
      "/content/dam/a/",
      "/content/dam/a/my file.png"
    ]) {
      expect(() => imageFileName(bad)).toThrow(/Images must be/);
    }
  });
});
