/**
 * Author quizzes as AEM Content Fragments.
 *
 *   npm run quiz:aem -- setup                    # models, DAM folder, GraphQL endpoint + persisted query
 *   npm run quiz:aem -- push <quiz-id> [--replace]   # copy a local quiz into AEM (seeding/migration);
 *                                                    # --replace backs up the old folder first
 *   npm run quiz:aem -- pull <quiz-id> [--path <fragment>]  # AEM → public/quiz/<id>/config.json
 *
 * After a pull, the quiz is a normal local quiz: the page, narration script, and video
 * renderer all use it unchanged, and the static site needs no AEM access. Images are copied
 * from the DAM into public/quiz/<id>/media/.
 *
 * AEM_BASE_URL defaults to http://localhost:4502. Authenticate with AEM_TOKEN (sent as the
 * Authorization header, e.g. "Bearer …") or AEM_USER/AEM_PASSWORD; on localhost the SDK's
 * admin:admin is used when neither is set.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { locales } from "../src/quiz/i18n";
import {
  imageFileName,
  questionFields,
  questionFromAem,
  quizFields,
  quizFromAem,
  type AemQuiz
} from "../src/quiz/aemMapping";
import {
  idPattern,
  parseQuizConfig,
  parseQuizIndex,
  type QuizConfigInput
} from "../src/quiz/quizModel";

const CONF = "/conf/aem-quiz";
const DAM = "/content/dam/aem-quiz";
/** Outside DAM so pulls and GraphQL listings never pick backups up. */
const BACKUPS = "/content/dam/aem-quiz-backups";
const ENDPOINT = "/content/_cq_graphql/aem-quiz/endpoint.json";
const PERSISTED = "aem-quiz/quiz-by-path";
const QUIZ_ROOT = resolve("public/quiz");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { replace: { type: "boolean", default: false }, path: { type: "string" } }
});
const [command, quizId] = positionals;

// Empty values count as unset. Run through `npm run quiz:aem` so vite-node uses
// scripts/vite-node.config.ts, not the app config that blanks AEM_* for the browser.
const env = (name: string) => process.env[name] || undefined;
const base = (env("AEM_BASE_URL") ?? "http://localhost:4502").replace(/\/$/, "");
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base);
const user = env("AEM_USER") ?? (local ? "admin" : undefined);
const password = env("AEM_PASSWORD") ?? (local ? "admin" : undefined);
const authorization =
  env("AEM_TOKEN") ??
  (user && password ? `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` : undefined);
if (!authorization) {
  console.error("Set AEM_TOKEN, or AEM_USER and AEM_PASSWORD, for a non-local AEM.");
  process.exit(1);
}

async function aem(path: string, init: RequestInit = {}) {
  const response = await fetch(base + path, {
    ...init,
    redirect: "error",
    headers: { Authorization: authorization!, ...init.headers }
  });
  if (!response.ok) {
    throw new Error(
      `${init.method ?? "GET"} ${path}: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`
    );
  }
  return response;
}
const json = async (path: string, body?: unknown, method = body ? "POST" : "GET") =>
  (
    await aem(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? {} : { "Content-Type": "application/json" }
    })
  ).json();
const exists = async (path: string) =>
  (
    await fetch(`${base}${path}.json`, {
      headers: { Authorization: authorization! },
      redirect: "error"
    })
  ).ok;
/** Sling POST: create a node with properties. */
const slingCreate = (path: string, props: Record<string, string>) =>
  aem(path, { method: "POST", body: new URLSearchParams(props) });

const modelPath = (name: string) => `${CONF}/settings/dam/cfm/models/${name}`;
async function modelId(name: string): Promise<string | undefined> {
  let cursor: string | undefined;
  do {
    const page = await json(`/adobe/sites/cf/models?limit=50${cursor ? `&cursor=${cursor}` : ""}`);
    const found = page.items.find((item: { path: string }) => item.path === modelPath(name));
    if (found) return found.id;
    cursor = page.cursor;
  } while (cursor);
  return undefined;
}

const plain = { type: "long-text", mimeType: "text/plain" };
const questionModelFields = [
  {
    name: "questionId",
    label: "Question ID",
    type: "text",
    required: true,
    description:
      "Lowercase letters, numbers, and hyphens. Stable across edits; narration is keyed on it."
  },
  {
    name: "type",
    label: "Type",
    type: "enumeration",
    required: true,
    values: ["single", "multiple", "true-false", "text"].map((v) => ({ key: v, value: v }))
  },
  { name: "topic", label: "Topic", type: "text", required: true },
  { name: "sceneTitle", label: "Scene title", type: "text" },
  { name: "prompt", label: "Prompt", ...plain, required: true },
  {
    name: "options",
    label: "Options",
    type: "text",
    multiple: true,
    description: "Choices for single and multiple choice. Leave empty for true/false and text."
  },
  {
    name: "correct",
    label: "Correct answers",
    type: "text",
    multiple: true,
    required: true,
    description:
      "Copy the correct option text exactly. True/false: true or false. Text: every accepted answer."
  },
  { name: "explanation", label: "Explanation", ...plain, required: true },
  { name: "source", label: "Source URL", type: "text" },
  {
    name: "image",
    label: "Image",
    type: "content-reference",
    allowedContentTypes: ["image"],
    root: DAM
  },
  { name: "imageAlt", label: "Image alt text", type: "text" },
  { name: "code", label: "Code", ...plain },
  { name: "codeLanguage", label: "Code language", type: "text" }
];
const quizModelFields = (questionModel: string) => [
  { name: "title", label: "Title", type: "text", required: true },
  { name: "description", label: "Description", ...plain },
  { name: "subject", label: "Subject", type: "text" },
  {
    name: "locale",
    label: "Language",
    type: "enumeration",
    required: true,
    values: locales.map((v) => ({ key: v, value: v }))
  },
  {
    name: "questions",
    label: "Questions",
    type: "content-fragment",
    multiple: true,
    required: true,
    items: [questionModel],
    root: DAM
  }
];

const quizQuery = `query QuizByPath($path: String!) {
  quizByPath(_path: $path) {
    item {
      _path title subject locale
      description { plaintext }
      questions {
        ... on QuizQuestionModel {
          _path questionId type topic sceneTitle options correct source imageAlt codeLanguage
          prompt { plaintext }
          explanation { plaintext }
          code { plaintext }
          # SVGs and unprocessed uploads come back as DocumentRef, not ImageRef.
          image { ... on ImageRef { _path } ... on DocumentRef { _path } }
        }
      }
    }
  }
}`;

async function setup() {
  for (const [path, type] of [
    [CONF, "sling:Folder"],
    [`${CONF}/settings`, "sling:Folder"],
    [`${CONF}/settings/dam`, "cq:Page"],
    [`${CONF}/settings/dam/cfm`, "cq:Page"],
    [`${CONF}/settings/dam/cfm/models`, "cq:Page"],
    [`${CONF}/settings/graphql`, "cq:Page"],
    [`${CONF}/settings/graphql/persistentQueries`, "cq:Page"],
    ["/content/cq:graphql/aem-quiz", "sling:Folder"]
  ]) {
    if (!(await exists(path)))
      await slingCreate(path, {
        "jcr:primaryType": type,
        ...(path === CONF ? { "jcr:title": "AEM Quiz" } : {})
      });
  }
  let questionModel = await modelId("quiz-question");
  if (!questionModel) {
    questionModel = <string>(
      await json("/adobe/sites/cf/models", {
        models: [
          {
            configurationFolder: CONF,
            name: "Quiz Question",
            technicalName: "quiz-question",
            description: "One quiz question",
            fields: questionModelFields
          }
        ]
      })
    ).items[0].id;
    console.log("created  model Quiz Question");
  }
  if (!(await modelId("quiz"))) {
    await json("/adobe/sites/cf/models", {
      models: [
        {
          configurationFolder: CONF,
          name: "Quiz",
          technicalName: "quiz",
          description: "A quiz: settings plus ordered questions",
          fields: quizModelFields(questionModel)
        }
      ]
    });
    console.log("created  model Quiz");
  }
  if (!(await exists(DAM))) {
    await slingCreate(DAM, {
      "jcr:primaryType": "sling:OrderedFolder",
      "jcr:content/jcr:primaryType": "nt:unstructured",
      "jcr:content/jcr:title": "Quizzes",
      "jcr:content/cq:conf": CONF
    });
    console.log(`created  ${DAM}`);
  }
  // endpoint.json is the GraphQL servlet itself, so look for the node through its parent.
  const graphqlFolder = await json("/content/cq:graphql/aem-quiz.1.json");
  if (!graphqlFolder.endpoint) {
    await slingCreate("/content/cq:graphql/aem-quiz/endpoint", {
      "jcr:primaryType": "nt:unstructured",
      "jcr:title": "AEM Quiz Endpoint",
      "sling:resourceType": "graphql/sites/components/endpoint"
    });
    console.log("created  GraphQL endpoint");
  }
  // PUT creates a persisted query; POST updates one, keeping it in step with this script.
  const persist = (method: string) =>
    aem(`/graphql/persist.json/${PERSISTED}`, {
      method,
      body: JSON.stringify({ query: quizQuery }),
      headers: { "Content-Type": "application/json" }
    });
  await persist("PUT").catch(() => persist("POST"));
  console.log(`ready    ${CONF} · ${DAM} · persisted query ${PERSISTED}`);
}

function readLocalQuiz(id: string) {
  const path = `${id}/config.json`;
  return parseQuizConfig(JSON.parse(readFileSync(join(QUIZ_ROOT, path), "utf8")), path);
}

let restoreHint: string | undefined;

async function push(id: string) {
  const config = readLocalQuiz(id);
  const folder = `${DAM}/${id}`;
  if (await exists(folder)) {
    if (!values.replace)
      throw new Error(`${folder} already exists. Pass --replace to overwrite it.`);
    // Keep a copy first: authors may have edited these fragments since the last push.
    const backup = `${BACKUPS}/${id}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    if (!(await exists(BACKUPS)))
      await slingCreate(BACKUPS, { "jcr:primaryType": "sling:OrderedFolder" });
    await slingCreate(folder, { ":operation": "copy", ":dest": backup });
    if (!(await exists(backup)))
      throw new Error(`Couldn't back up ${folder}; nothing was replaced.`);
    console.log(`backup   ${backup}`);
    await slingCreate(folder, { ":operation": "delete" });
    restoreHint = `Restore the previous version by moving ${backup} back to ${folder}.`;
  }
  const questionModel = await modelId("quiz-question");
  const quizModel = await modelId("quiz");
  if (!questionModel || !quizModel) throw new Error("Run `npm run quiz:aem -- setup` first.");
  await slingCreate(folder, {
    "jcr:primaryType": "sling:OrderedFolder",
    "jcr:content/jcr:primaryType": "nt:unstructured",
    "jcr:content/jcr:title": config.title
  });

  const paths: string[] = [];
  for (const question of config.questions) {
    let image: string | undefined;
    if (question.image) {
      if (/^https:\/\//.test(question.image.src))
        throw new Error(`${question.id}: push copies local images only.`);
      if (!(await exists(`${folder}/media`)))
        await slingCreate(`${folder}/media`, { "jcr:primaryType": "sling:OrderedFolder" });
      const form = new FormData();
      const file = join(QUIZ_ROOT, id, question.image.src);
      form.append("file", new Blob([readFileSync(file)]), basename(file));
      await aem(`${folder}/media.createasset.html`, { method: "POST", body: form });
      image = `${folder}/media/${basename(file)}`;
    }
    const fields = questionFields(question, image);
    const created = await json("/adobe/sites/cf/fragments", {
      title: question.topic,
      name: question.id,
      parentPath: folder,
      modelId: questionModel,
      fields
    });
    paths.push(created.path);
    console.log(`pushed   ${created.path}`);
  }
  const quiz = await json("/adobe/sites/cf/fragments", {
    title: config.title,
    name: "quiz",
    parentPath: folder,
    modelId: quizModel,
    fields: quizFields(config, paths)
  });
  console.log(`pushed   ${quiz.path}  (pull with: npm run quiz:aem -- pull ${id})`);
}

async function pull(id: string) {
  const path = values.path ?? `${DAM}/${id}/quiz`;
  const persisted = `/graphql/execute.json/${PERSISTED};path=${path}`;
  if (!/^\/content\/dam\/[\w/.-]+$/.test(path)) throw new Error(`Not a DAM fragment path: ${path}`);
  const result = await json(persisted).catch(() =>
    json(ENDPOINT, { query: quizQuery, variables: { path } })
  );
  if (result.errors?.length)
    throw new Error(result.errors.map((e: { message: string }) => e.message).join("; "));
  const item = result.data?.quizByPath?.item;
  if (!item) throw new Error(`No quiz fragment at ${path}.`);

  const mediaDir = join(QUIZ_ROOT, id, "media");
  const questions: QuizConfigInput["questions"] = [];
  for (const q of (item as AemQuiz).questions) {
    let imageSrc: string | undefined;
    if (q.image?._path) {
      const file = imageFileName(q.image._path);
      mkdirSync(mediaDir, { recursive: true });
      writeFileSync(
        join(mediaDir, file),
        Buffer.from(await (await aem(q.image._path)).arrayBuffer())
      );
      imageSrc = `media/${file}`;
    }
    questions.push(questionFromAem(q, imageSrc));
  }
  const config = quizFromAem(item as AemQuiz, questions, new Date().toISOString());
  parseQuizConfig(config, `${id}/config.json (from ${item._path})`);
  mkdirSync(join(QUIZ_ROOT, id), { recursive: true });
  writeFileSync(join(QUIZ_ROOT, id, "config.json"), `${JSON.stringify(config, null, 2)}\n`);
  const indexFile = join(QUIZ_ROOT, "index.json");
  const quizzes = parseQuizIndex(JSON.parse(readFileSync(indexFile, "utf8")));
  if (!quizzes.includes(id))
    writeFileSync(indexFile, `${JSON.stringify({ quizzes: [...quizzes, id] }, null, 2)}\n`);
  console.log(
    `pulled   ${item._path} → public/quiz/${id}/config.json (${questions.length} questions)`
  );
  console.log(`next     npm run quiz:narration -- ${id}   # check which clips need regenerating`);
}

try {
  if (command === "setup") await setup();
  else if ((command === "push" || command === "pull") && quizId && idPattern.test(quizId)) {
    await (command === "push" ? push(quizId) : pull(quizId));
  } else {
    console.error(
      "usage: quiz-aem setup | push <quiz-id> [--replace] | pull <quiz-id> [--path <fragment>]"
    );
    process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (restoreHint) console.error(restoreHint);
  process.exit(1);
}
