// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { QuizResults } from "./resultsApi";

const dir = mkdtempSync(join(tmpdir(), "quiz-results-"));
const quizRoot = join(dir, "quiz");
mkdirSync(join(quizRoot, "demo"), { recursive: true });
writeFileSync(join(quizRoot, "index.json"), JSON.stringify({ quizzes: ["demo"] }));
writeFileSync(
  join(quizRoot, "demo/config.json"),
  JSON.stringify({
    title: "Demo",
    questions: [
      { id: "one", topic: "T", prompt: "P?", options: ["A", "B"], answer: 1, explanation: "E." },
      { id: "two", type: "text", topic: "T", prompt: "P?", answer: ["HTL"], explanation: "E." }
    ]
  })
);
const results = new QuizResults(join(dir, "results.duckdb"), quizRoot);
const startedAt = new Date().toISOString();
const post = (body: unknown) =>
  results.handle("POST", new URL("http://x/api/quiz/results"), async () =>
    Buffer.from(JSON.stringify(body))
  );

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("QuizResults", () => {
  it("grades attempts on the server", async () => {
    expect(await post({ quizId: "demo", startedAt, responses: [[1], " htl "] })).toMatchObject({
      status: 201,
      body: { score: 2, total: 2 }
    });
    expect(await post({ quizId: "demo", startedAt, responses: [[0], "jsp"] })).toMatchObject({
      status: 201,
      body: { score: 0, total: 2 }
    });
  });

  it("reports attempts and per-question accuracy", async () => {
    const result = await results.handle(
      "GET",
      new URL("http://x/api/quiz/stats?quiz=demo"),
      async () => Buffer.alloc(0)
    );
    expect(result).toEqual({
      status: 200,
      body: {
        attempts: 2,
        averageScore: 0.5,
        questions: [
          { questionId: "one", attempts: 2, correct: 1 },
          { questionId: "two", attempts: 2, correct: 1 }
        ]
      }
    });
  });

  it("rejects unknown quizzes, partial attempts, and bad input", async () => {
    expect((await post({ quizId: "nope", startedAt, responses: [] }))?.status).toBe(404);
    expect((await post({ quizId: "demo", startedAt, responses: [[1]] }))?.status).toBe(400);
    expect((await post({ quizId: "../x", startedAt, responses: [] }))?.status).toBe(400);
    expect(
      (await post({ quizId: "demo", startedAt: "yesterday", responses: [[1], "a"] }))?.status
    ).toBe(400);
    const notJson = await results.handle("POST", new URL("http://x/api/quiz/results"), async () =>
      Buffer.from("{")
    );
    expect(notJson?.status).toBe(400);
  });

  it("ignores routes it doesn't own", async () => {
    expect(
      await results.handle("GET", new URL("http://x/api/other"), async () => Buffer.alloc(0))
    ).toBeUndefined();
  });
});
