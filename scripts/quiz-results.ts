/**
 * Report on quiz results stored in the local DuckDB file.
 *
 *   npm run quiz:results                        # every quiz: attempts and average score
 *   npm run quiz:results -- aem-forms           # one quiz, hardest questions first
 *   npm run quiz:results -- --sql "SELECT ..."  # ad hoc, read-only (tables: attempts, answers)
 *
 * QUIZ_RESULTS_DB overrides the file (default data/quiz-results.duckdb).
 */
import { DuckDBInstance } from "@duckdb/node-api";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { defaultResultsFile } from "../src/quiz/resultsApi";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { sql: { type: "string" } }
});
const file = defaultResultsFile();
if (!existsSync(file)) {
  console.log(`No results yet: ${file} doesn't exist. Finish a quiz on the dev server first.`);
  process.exit(0);
}

const instance = await DuckDBInstance.create(file, { access_mode: "READ_ONLY" });
const connection = await instance.connect();
const query = async (sql: string, params?: unknown[]) =>
  (await connection.runAndReadAll(sql, params as never)).getRowObjectsJson();

try {
  if (values.sql) {
    console.table(await query(values.sql));
  } else if (positionals[0]) {
    const quizId = positionals[0];
    const [summary] = await query(
      `SELECT count(*) AS attempts, round(100 * avg(score::DOUBLE / total)) AS "average %",
              min(finished_at) AS first, max(finished_at) AS last
         FROM attempts WHERE quiz_id = $1`,
      [quizId]
    );
    console.log(`${quizId}:`, summary);
    console.table(
      await query(
        `SELECT question_id AS question, any_value(question_type) AS type, count(*) AS answered,
                round(100 * avg(correct::INTEGER)) AS "correct %"
           FROM answers JOIN attempts ON attempts.id = answers.attempt_id
          WHERE quiz_id = $1
          GROUP BY question_id
          ORDER BY "correct %", question`,
        [quizId]
      )
    );
  } else {
    console.table(
      await query(
        `SELECT quiz_id AS quiz, any_value(locale) AS locale, count(*) AS attempts,
                round(100 * avg(score::DOUBLE / total)) AS "average %", max(finished_at) AS last
           FROM attempts GROUP BY quiz_id ORDER BY attempts DESC`
      )
    );
  }
} finally {
  connection.closeSync();
  instance.closeSync();
}
