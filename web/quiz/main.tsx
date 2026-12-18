import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { idPattern, loadQuizConfig, loadQuizData, loadQuizIndex } from "./questions";
import { Quiz, QuizPicker, QuizShell, type QuizIntro, type QuizSummary } from "./Quiz";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/500.css";
import "@fontsource/source-serif-4/700.css";
import "./quiz.css";

const root = createRoot(document.getElementById("root")!);

function renderQuiz(content: ReactNode, intro?: QuizIntro, showAll = false) {
  document.title = intro?.title ?? "Quizzes";
  root.render(
    <StrictMode>
      <QuizShell intro={intro} showAll={showAll}>
        {content}
      </QuizShell>
    </StrictMode>
  );
}

async function startQuiz(restoreFocus = false) {
  const requested = new URLSearchParams(location.search).get("quiz");
  // Not a live region: announcing interstitial loading states is noise (modern-web-guidance).
  renderQuiz(<p>Loading…</p>);
  try {
    const quizzes = await loadQuizIndex();
    const quizId = requested ?? (quizzes.length === 1 ? quizzes[0] : undefined);
    if (requested !== null && (!idPattern.test(requested) || !quizzes.includes(requested))) {
      throw new Error(`There’s no quiz called “${requested}”. Add it to quiz/index.json.`);
    }
    if (!quizId) {
      const summaries = await Promise.all(
        quizzes.map((id) =>
          loadQuizConfig(id).then(
            (config): QuizSummary => ({ id, config }),
            (): QuizSummary => ({ id })
          )
        )
      );
      renderQuiz(<QuizPicker quizzes={summaries} />, {
        title: "Quizzes",
        description: "Choose a topic to test what you know."
      });
      return;
    }
    const { config, narration, complete } = await loadQuizData(quizId);
    document.documentElement.lang = config.locale;
    renderQuiz(
      <Quiz
        quizId={quizId}
        config={config}
        narration={narration}
        complete={complete}
        focusOnStart={restoreFocus}
      />,
      config,
      quizzes.length > 1
    );
  } catch (error) {
    renderQuiz(
      <section className="quiz-card">
        <h2>Couldn’t load the quiz</h2>
        <p role="alert">
          {error instanceof Error ? error.message : "Unable to read the question bank."}
        </p>
        <button
          className="quiz-button"
          type="button"
          autoFocus={restoreFocus}
          onClick={() => void startQuiz(true)}
        >
          Try again
        </button>
        {requested !== null && (
          <p>
            <a href="./quiz.html">See all quizzes</a>
          </p>
        )}
      </section>
    );
  }
}

void startQuiz();
