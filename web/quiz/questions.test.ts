import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseQuizConfig, parseQuizIndex } from "./questions";

const quizRoot = join(__dirname, "../../public/quiz");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(quizRoot, path), "utf8"));
const sharedFolders = new Set(["narration"]);

describe("published quizzes", () => {
  const quizzes = parseQuizIndex(readJson("index.json"));

  it("lists every quiz folder in index.json", () => {
    const folders = readdirSync(quizRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !sharedFolders.has(entry.name))
      .map((entry) => entry.name);
    expect([...quizzes].sort()).toEqual(folders.sort());
  });

  it.each(quizzes)("%s has a valid config whose local images exist", (id) => {
    const config = parseQuizConfig(readJson(`${id}/config.json`), `${id}/config.json`);
    expect(config.questions.length).toBeGreaterThan(0);
    for (const question of config.questions) {
      const src = question.image?.src;
      if (src && !src.startsWith("https://")) {
        expect(existsSync(join(quizRoot, id, src)), `${id}: ${src}`).toBe(true);
      }
    }
  });
});
