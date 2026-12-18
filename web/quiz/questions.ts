import {
  parseCompleteNarration,
  parseNarration,
  parseQuizConfig,
  parseQuizIndex,
  type Narration
} from "../../src/quiz/quizModel";

export * from "../../src/quiz/quizModel";

async function loadJson(path: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}quiz/${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Couldn’t load quiz/${path} (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch {
    throw new Error(`quiz/${path} must contain valid JSON.`);
  }
}

export async function loadQuizIndex() {
  return parseQuizIndex(await loadJson("index.json"));
}

export async function loadQuizConfig(quizId: string) {
  const path = `${quizId}/config.json`;
  return parseQuizConfig(await loadJson(path), path);
}

export async function loadQuizData(quizId: string) {
  const optional = <T>(path: string, parse: (data: unknown) => T, empty: T) =>
    loadJson(path).then(parse, () => empty);
  const [config, narration, complete] = await Promise.all([
    loadQuizConfig(quizId),
    optional(`${quizId}/narration/transcripts.json`, parseNarration, {} as Narration),
    optional("narration/transcripts.json", parseCompleteNarration, {})
  ]);
  return { config, narration, complete };
}
