/**
 * Quiz results in a local DuckDB file (Node only; used by the Vite dev server and server.ts).
 *
 *   POST /api/quiz/results  { quizId, startedAt, responses }  → 201 { id, score, total }
 *   GET  /api/quiz/stats?quiz=<id>                            → { attempts, averageScore, questions }
 *
 * The server re-grades every attempt against the quiz config, so a client can't post a
 * score it didn't earn. Attempts are anonymous: no IP address, user agent, or identity is
 * stored. The database is opened per request so `npm run quiz:results` can read it while
 * the server runs.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  idPattern,
  isCorrect,
  letters,
  parseQuizConfig,
  parseQuizIndex,
  type QuizResponse
} from "./quizModel";

const schema = `
  CREATE TABLE IF NOT EXISTS attempts (
    id VARCHAR PRIMARY KEY,
    quiz_id VARCHAR NOT NULL,
    locale VARCHAR NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS answers (
    attempt_id VARCHAR NOT NULL,
    position INTEGER NOT NULL,
    question_id VARCHAR NOT NULL,
    question_type VARCHAR NOT NULL,
    response VARCHAR NOT NULL,
    correct BOOLEAN NOT NULL
  );`;

const attemptInput = z.object({
  quizId: z.string().regex(idPattern),
  startedAt: z.iso.datetime(),
  responses: z
    .array(
      z.union([
        z
          .array(
            z
              .number()
              .int()
              .min(0)
              .max(letters.length - 1)
          )
          .max(letters.length),
        z.string().max(500)
      ])
    )
    .max(200)
});

export type QuizApiResult = { status: number; body: unknown };

export class QuizResults {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    /** DuckDB file, created on first write. */
    readonly databaseFile: string,
    /** Folder holding index.json and <quiz>/config.json (public/quiz or dist/quiz). */
    readonly quizRoot: string
  ) {}

  /** Runs one database task at a time, opening and closing the file around it. */
  private withDb<T>(
    task: (
      run: (sql: string, values?: unknown[]) => Promise<Record<string, unknown>[]>
    ) => Promise<T>
  ) {
    const next = this.queue.then(async () => {
      mkdirSync(dirname(this.databaseFile), { recursive: true });
      // Loaded on first use, so static builds (which import vite.config.ts) never need DuckDB's native module.
      const { DuckDBInstance } = await import("@duckdb/node-api");
      const instance = await DuckDBInstance.create(this.databaseFile);
      const connection = await instance.connect();
      try {
        await connection.run(schema);
        return await task(async (sql, values) => {
          const reader = await connection.runAndReadAll(sql, values as never);
          return reader.getRowObjectsJson() as Record<string, unknown>[];
        });
      } finally {
        connection.closeSync();
        instance.closeSync();
      }
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  private loadQuiz(quizId: string) {
    const quizzes = parseQuizIndex(
      JSON.parse(readFileSync(join(this.quizRoot, "index.json"), "utf8"))
    );
    if (!quizzes.includes(quizId)) return undefined;
    const path = `${quizId}/config.json`;
    return parseQuizConfig(JSON.parse(readFileSync(join(this.quizRoot, path), "utf8")), path);
  }

  async save(input: unknown): Promise<QuizApiResult> {
    const parsed = attemptInput.safeParse(input);
    if (!parsed.success) return { status: 400, body: { error: "Invalid attempt" } };
    const { quizId, startedAt, responses } = parsed.data;
    const config = this.loadQuiz(quizId);
    if (!config) return { status: 404, body: { error: "Unknown quiz" } };
    if (responses.length !== config.questions.length) {
      return { status: 400, body: { error: "Answer every question once" } };
    }
    const graded = config.questions.map((question, position) => ({
      question,
      position,
      response: responses[position] as QuizResponse,
      correct: isCorrect(question, responses[position] as QuizResponse)
    }));
    const score = graded.filter((item) => item.correct).length;
    const id = randomUUID();
    await this.withDb(async (run) => {
      await run("BEGIN TRANSACTION");
      try {
        await run("INSERT INTO attempts VALUES ($1, $2, $3, $4::TIMESTAMPTZ, now(), $5, $6)", [
          id,
          quizId,
          config.locale,
          startedAt,
          score,
          config.questions.length
        ]);
        for (const item of graded) {
          await run("INSERT INTO answers VALUES ($1, $2, $3, $4, $5, $6)", [
            id,
            item.position,
            item.question.id,
            item.question.type,
            JSON.stringify(item.response),
            item.correct
          ]);
        }
        await run("COMMIT");
      } catch (error) {
        await run("ROLLBACK");
        throw error;
      }
    });
    return { status: 201, body: { id, score, total: config.questions.length } };
  }

  async stats(quizId: string | null): Promise<QuizApiResult> {
    if (!quizId || !idPattern.test(quizId) || !this.loadQuiz(quizId)) {
      return { status: 404, body: { error: "Unknown quiz" } };
    }
    return this.withDb(async (run) => {
      const [summary] = await run(
        "SELECT count(*) AS attempts, coalesce(avg(score::DOUBLE / total), 0) AS averageScore FROM attempts WHERE quiz_id = $1",
        [quizId]
      );
      const questions = await run(
        `SELECT question_id AS questionId, count(*) AS attempts, count(*) FILTER (WHERE correct) AS correct
           FROM answers JOIN attempts ON attempts.id = answers.attempt_id
          WHERE attempts.quiz_id = $1
          GROUP BY question_id
          ORDER BY min(position)`,
        [quizId]
      );
      return {
        status: 200,
        body: {
          attempts: Number(summary.attempts),
          averageScore: Number(summary.averageScore),
          questions: questions.map((row) => ({
            questionId: String(row.questionId),
            attempts: Number(row.attempts),
            correct: Number(row.correct)
          }))
        }
      };
    });
  }

  /** Routes a request under /api/quiz. Returns undefined for paths it doesn't own. */
  async handle(
    method: string,
    url: URL,
    body: () => Promise<Buffer>
  ): Promise<QuizApiResult | undefined> {
    if (url.pathname === "/api/quiz/results" && method === "POST") {
      const raw = await body();
      if (raw.length > 64_000) return { status: 413, body: { error: "Too large" } };
      let input: unknown;
      try {
        input = JSON.parse(raw.toString("utf8"));
      } catch {
        return { status: 400, body: { error: "Invalid JSON" } };
      }
      return this.save(input);
    }
    if (url.pathname === "/api/quiz/stats" && method === "GET") {
      return this.stats(url.searchParams.get("quiz"));
    }
    return undefined;
  }
}

export const defaultResultsFile = () => process.env.QUIZ_RESULTS_DB ?? "data/quiz-results.duckdb";
