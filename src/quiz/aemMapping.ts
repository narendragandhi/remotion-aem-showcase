/**
 * Pure mapping between quiz configs and AEM Content Fragments (used by scripts/quiz-aem.ts).
 * Authors list correct answers by option text, which survives reordering; configs store indexes.
 */
import { correctChoices, type Question, type QuizConfig, type QuizConfigInput } from "./quizModel";

export type FragmentField = { name: string; type: string; multiple?: boolean; values: string[] };

/** The question fragment as the persisted query returns it. */
export type AemQuestion = {
  _path: string;
  questionId: string;
  type: string;
  topic: string;
  sceneTitle: string | null;
  options: string[] | null;
  correct: string[] | null;
  source: string | null;
  imageAlt: string | null;
  codeLanguage: string | null;
  prompt: { plaintext: string } | null;
  explanation: { plaintext: string } | null;
  code: { plaintext: string } | null;
  image: { _path: string } | null;
};

export type AemQuiz = {
  _path: string;
  title: string;
  subject: string | null;
  locale: string;
  description: { plaintext: string } | null;
  questions: AemQuestion[];
};

const text = (name: string, value: string | undefined, type = "text"): FragmentField[] =>
  value === undefined ? [] : [{ name, type, values: [value] }];

/** Correct answers as authors write them: option text, "true"/"false", or accepted answers. */
export function correctValues(question: Question): string[] {
  switch (question.type) {
    case "single":
    case "multiple":
      return correctChoices(question).map((index) => question.options[index]);
    case "true-false":
      return [String(question.answer)];
    case "text":
      return question.answer;
  }
}

export function questionFields(question: Question, imagePath?: string): FragmentField[] {
  return [
    ...text("questionId", question.id),
    { name: "type", type: "enumeration", values: [question.type] },
    ...text("topic", question.topic),
    ...text("sceneTitle", question.sceneTitle),
    ...text("prompt", question.prompt, "long-text"),
    ...("options" in question
      ? [{ name: "options", type: "text", multiple: true, values: question.options }]
      : []),
    { name: "correct", type: "text", multiple: true, values: correctValues(question) },
    ...text("explanation", question.explanation, "long-text"),
    ...text("source", question.source),
    ...(imagePath ? [{ name: "image", type: "content-reference", values: [imagePath] }] : []),
    ...text("imageAlt", question.image?.alt),
    ...text("code", question.code?.content, "long-text"),
    ...text("codeLanguage", question.code?.language)
  ];
}

export function quizFields(config: QuizConfig, questionPaths: string[]): FragmentField[] {
  return [
    ...text("title", config.title),
    ...text("description", config.description, "long-text"),
    ...text("subject", config.subject),
    { name: "locale", type: "enumeration", values: [config.locale] },
    { name: "questions", type: "content-fragment", multiple: true, values: questionPaths }
  ];
}

/**
 * Raster images and SVG only. Pulled files are served from the quiz site's origin, so anything
 * else (HTML, scripts) referenced from the DAM must not be copied there. SVG is allowed because
 * <img> doesn't run its scripts; authors are trusted not to rely on that.
 */
const imageExtensions = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

export function imageFileName(damPath: string) {
  const name = damPath.split("/").pop() ?? "";
  if (!/^[\w.-]+$/.test(name) || !imageExtensions.test(name)) {
    throw new Error(`(${damPath}) Images must be PNG, JPEG, GIF, WebP, AVIF, or SVG files.`);
  }
  return name;
}

/** Maps one question fragment to config form, explaining author mistakes by fragment path. */
export function questionFromAem(
  q: AemQuestion,
  imageSrc?: string
): QuizConfigInput["questions"][number] {
  const where = `(${q._path})`;
  const correct = q.correct ?? [];
  const options = q.options ?? [];
  const indexOf = (value: string) => {
    const index = options.indexOf(value);
    if (index < 0)
      throw new Error(`${where} "${value}" in Correct answers isn't one of the options.`);
    return index;
  };
  let answer: number | number[] | boolean | string[];
  switch (q.type) {
    case "single":
      if (correct.length !== 1)
        throw new Error(`${where} single choice needs exactly one correct answer.`);
      answer = indexOf(correct[0]);
      break;
    case "multiple":
      answer = correct.map(indexOf);
      break;
    case "true-false":
      if (correct.length !== 1 || !["true", "false"].includes(correct[0])) {
        throw new Error(`${where} true/false needs "true" or "false".`);
      }
      answer = correct[0] === "true";
      break;
    case "text":
      answer = correct;
      break;
    default:
      throw new Error(`${where} unknown question type "${q.type}".`);
  }
  return {
    id: q.questionId,
    ...(q.type === "single" ? {} : { type: q.type }),
    topic: q.topic,
    ...(q.sceneTitle ? { sceneTitle: q.sceneTitle } : {}),
    prompt: q.prompt?.plaintext ?? "",
    ...(imageSrc ? { image: { src: imageSrc, alt: q.imageAlt ?? "" } } : {}),
    ...(q.code?.plaintext
      ? {
          code: {
            ...(q.codeLanguage ? { language: q.codeLanguage } : {}),
            content: q.code.plaintext
          }
        }
      : {}),
    ...(q.type === "single" || q.type === "multiple" ? { options } : {}),
    answer,
    explanation: q.explanation?.plaintext ?? "",
    ...(q.source ? { source: q.source } : {})
  } as QuizConfigInput["questions"][number];
}

export function quizFromAem(
  item: AemQuiz,
  questions: QuizConfigInput["questions"],
  pulledAt: string
): QuizConfigInput {
  return {
    title: item.title,
    ...(item.description?.plaintext ? { description: item.description.plaintext } : {}),
    ...(item.subject ? { subject: item.subject } : {}),
    locale: item.locale as QuizConfigInput["locale"],
    origin: { aem: item._path, pulledAt },
    questions
  };
}
