import { z } from "zod";
import { locales, phrases, type Locale, type Phrases } from "./i18n";

export const letters = "ABCDEF";
export const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = z.string().trim().min(1);
const id = z.string().regex(idPattern, "Use lowercase letters, numbers, and hyphens");

/** A file inside the quiz folder (no "..", no leading slash) or an absolute https URL. */
const mediaSrc = z
  .string()
  .trim()
  .refine(
    (src) =>
      /^https:\/\//.test(src) ||
      (/^[\w.-]+(?:\/[\w.-]+)*$/.test(src) && !src.split("/").includes("..")),
    "Use a path inside the quiz folder or an https URL"
  );

const base = {
  id,
  topic: text,
  sceneTitle: text.optional(),
  prompt: text,
  explanation: text,
  source: z.url({ protocol: /^https?$/ }).optional(),
  image: z.object({ src: mediaSrc, alt: text }).optional(),
  code: z.object({ language: text.optional(), content: z.string().min(1) }).optional()
};

const options = z
  .array(text)
  .min(2)
  .max(letters.length)
  .refine((items) => new Set(items).size === items.length, "Choices must be unique");

const single = z
  .object({ ...base, type: z.literal("single"), options, answer: z.number().int().nonnegative() })
  .refine(({ answer, options }) => answer < options.length, {
    path: ["answer"],
    message: "Use the zero-based index of an available choice"
  });

const multiple = z
  .object({
    ...base,
    type: z.literal("multiple"),
    options,
    answer: z
      .array(z.number().int().nonnegative())
      .min(1)
      .refine((items) => new Set(items).size === items.length, "List each answer once")
  })
  .refine(({ answer, options }) => answer.every((index) => index < options.length), {
    path: ["answer"],
    message: "Use zero-based indexes of available choices"
  });

const trueFalse = z.object({ ...base, type: z.literal("true-false"), answer: z.boolean() });

const freeText = z.object({
  ...base,
  type: z.literal("text"),
  /** Accepted answers. Matching ignores case, extra spaces, and trailing punctuation. */
  answer: z.array(text).min(1)
});

const questionSchema = z.preprocess(
  (value) =>
    value && typeof value === "object" && !("type" in value) ? { ...value, type: "single" } : value,
  z.discriminatedUnion("type", [single, multiple, trueFalse, freeText])
);

const questionBank = z
  .array(questionSchema)
  .min(1, "Add at least one question")
  .refine(
    (questions) => new Set(questions.map((question) => question.id)).size === questions.length,
    "Question IDs must be unique"
  );

const quizConfig = z.object({
  title: text,
  description: text.optional(),
  subject: text.optional(),
  locale: z.enum(locales).default("en"),
  /** Set by scripts/quiz-aem.ts when the quiz was pulled from AEM Content Fragments. */
  origin: z.object({ aem: text, pulledAt: text }).optional(),
  questions: questionBank
});

const quizIndex = z.object({
  quizzes: z
    .array(id)
    .min(1, "List at least one quiz")
    .refine((ids) => new Set(ids).size === ids.length, "Quiz IDs must be unique")
});

/** Shared completion clips: locale → what the clip says. */
const completeBank = z.partialRecord(z.enum(locales), text);

const narrationBank = z.record(
  id,
  z.object({ question: text.optional(), answer: text.optional() })
);

export type Question = z.infer<typeof questionSchema>;
export type QuestionType = Question["type"];
export type QuizConfig = z.infer<typeof quizConfig>;
export type QuizConfigInput = z.input<typeof quizConfig>;
export type Narration = z.infer<typeof narrationBank>;
export type CompleteNarration = z.infer<typeof completeBank>;
/** Selected choice indexes (true/false: 0 is true), or typed text. */
export type QuizResponse = number[] | string;

/** Narration is optional: a missing or malformed transcripts file means "no current clips". */
export function parseNarration(data: unknown): Narration {
  const result = narrationBank.safeParse(data);
  return result.success ? result.data : {};
}

export function parseCompleteNarration(data: unknown): CompleteNarration {
  const result = completeBank.safeParse(data);
  return result.success ? result.data : {};
}

function describe(path: string, error: z.ZodError) {
  const issue = error.issues[0];
  const at = issue.path.length ? ` at ${issue.path.join(".")}` : "";
  return new Error(`Check quiz/${path}${at}. ${issue.message}.`);
}

export function parseQuizIndex(data: unknown, path = "index.json") {
  const result = quizIndex.safeParse(data);
  if (!result.success) throw describe(path, result.error);
  return result.data.quizzes;
}

export function parseQuizConfig(data: unknown, path = "config.json") {
  const result = quizConfig.safeParse(data);
  if (!result.success) throw describe(path, result.error);
  return result.data;
}

export const phrasesFor = (config: Pick<QuizConfig, "locale">): Phrases => phrases[config.locale];

/** The choices a learner picks from. Free-text questions have none. */
export function choices(question: Question, words: Phrases): string[] {
  switch (question.type) {
    case "single":
    case "multiple":
      return question.options;
    case "true-false":
      return [words.trueLabel, words.falseLabel];
    case "text":
      return [];
  }
}

/** Zero-based indexes of the correct choices. Empty for free-text questions. */
export function correctChoices(question: Question): number[] {
  switch (question.type) {
    case "single":
      return [question.answer];
    case "multiple":
      return [...question.answer].sort((a, b) => a - b);
    case "true-false":
      return [question.answer ? 0 : 1];
    case "text":
      return [];
  }
}

/** The correct answer as display text. */
export function correctLabel(question: Question, words: Phrases) {
  if (question.type === "text") return question.answer[0];
  const labels = choices(question, words);
  return words.join(correctChoices(question).map((index) => labels[index]));
}

const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?。]+$/u, "");

export function isCorrect(question: Question, response: QuizResponse) {
  if (question.type === "text") {
    return (
      typeof response === "string" &&
      question.answer.some((accepted) => normalize(accepted) === normalize(response))
    );
  }
  if (typeof response === "string") return false;
  const expected = correctChoices(question);
  const given = [...new Set(response)].sort((a, b) => a - b);
  return given.length === expected.length && given.every((value, i) => value === expected[i]);
}

/** The exact text a question clip must speak. Shared by the page, the video, and scripts/quiz-narration.ts. */
export function questionTranscript(
  question: Question,
  index: number,
  total: number,
  words: Phrases = phrases.en
) {
  const parts = [words.questionOf(index + 1, total), question.prompt];
  if (question.type === "multiple") parts.push(words.chooseAll);
  if (question.type === "text") parts.push(words.typeAnswer);
  else
    parts.push(
      choices(question, words)
        .map((option, i) => words.option(letters[i], option))
        .join(" ")
    );
  return parts.join(" ");
}

/** The exact text an answer clip must speak. Shared by the page, the video, and scripts/quiz-narration.ts. */
export function answerTranscript(question: Question, words: Phrases = phrases.en) {
  const label = correctLabel(question, words);
  const lead =
    question.type === "multiple" && question.answer.length > 1
      ? words.correctAre(label)
      : words.correctIs(label);
  return `${lead} ${question.explanation}`;
}

/** The completion clip, shared by every quiz in a locale. */
export const completeClip = (locale: Locale) => `narration/complete-${locale}`;

/** Returns the clip path relative to quiz/, or undefined when no current recording exists. */
export function narrationClip(
  quizId: string,
  config: Pick<QuizConfig, "locale" | "questions">,
  narration: Narration,
  index: number,
  checked: boolean,
  /** What the shared completion clip for this locale says (narration/transcripts.json). */
  completeRecorded?: string
) {
  const { questions } = config;
  const words = phrasesFor(config);
  const question = questions[index];
  if (!question)
    return completeRecorded === words.complete ? completeClip(config.locale) : undefined;
  const recorded = narration[question.id];
  const clip = `${quizId}/narration/${question.id}`;
  if (checked) {
    return recorded?.answer === answerTranscript(question, words) ? `${clip}-answer` : undefined;
  }
  return recorded?.question === questionTranscript(question, index, questions.length, words)
    ? `${clip}-question`
    : undefined;
}

/** Resolves an image or other media path from a quiz config to a URL under quiz/. */
export const mediaPath = (quizId: string, src: string) =>
  /^https:\/\//.test(src) ? src : `quiz/${quizId}/${src}`;
