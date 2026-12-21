import type { QuizResponse } from "../../src/quiz/quizModel";

export type QuestionStats = { questionId: string; attempts: number; correct: number };
export type QuizStats = { attempts: number; averageScore: number; questions: QuestionStats[] };

const api = `${import.meta.env.BASE_URL}api/quiz`;

/**
 * Saves a finished attempt. Returns false when this site has no results API
 * (for example the static Vercel build); the quiz works the same either way.
 */
export async function saveAttempt(
  quizId: string,
  startedAt: string,
  responses: QuizResponse[]
): Promise<boolean> {
  try {
    const response = await fetch(`${api}/results`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quizId, startedAt, responses })
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function loadStats(quizId: string): Promise<QuizStats | undefined> {
  try {
    const response = await fetch(`${api}/stats?quiz=${encodeURIComponent(quizId)}`, {
      cache: "no-store"
    });
    return response.ok ? ((await response.json()) as QuizStats) : undefined;
  } catch {
    return undefined;
  }
}
