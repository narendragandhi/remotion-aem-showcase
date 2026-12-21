import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  choices,
  correctChoices,
  correctLabel,
  isCorrect,
  letters,
  mediaPath,
  narrationClip,
  phrasesFor,
  type CompleteNarration,
  type Narration,
  type Question,
  type QuizConfig,
  type QuizResponse
} from "./questions";
import { loadStats, saveAttempt, type QuizStats } from "./results";
import { QuizNarration } from "./QuizNarration";
import { QuizScene, sceneVideo, type QuizSceneProps } from "./QuizScene";

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

function ScenePlayer({ scene }: { scene: QuizSceneProps }) {
  const reducedMotion = useReducedMotion();
  const player = useRef<PlayerRef>(null);
  const lastFrame = sceneVideo.durationInFrames - 1;

  useEffect(() => {
    const current = player.current;
    if (!current) return;
    // A throttled tab can skip over the last frame during playback.
    const settle = () => {
      current.removeEventListener("ended", settle);
      current.seekTo(lastFrame);
    };
    current.addEventListener("ended", settle);
    return () => current.removeEventListener("ended", settle);
  }, [lastFrame, reducedMotion]);

  return (
    <div
      className="quiz-player"
      aria-hidden="true"
      ref={(element) => {
        if (element) element.inert = true;
      }}
    >
      <Player
        key={String(reducedMotion)}
        ref={player}
        component={QuizScene}
        inputProps={scene}
        durationInFrames={sceneVideo.durationInFrames}
        compositionWidth={sceneVideo.width}
        compositionHeight={sceneVideo.height}
        fps={sceneVideo.fps}
        autoPlay={!reducedMotion}
        initialFrame={reducedMotion ? lastFrame : 0}
        initiallyMuted
        numberOfSharedAudioTags={0}
        moveToBeginningWhenEnded={false}
        allowFullscreen={false}
        acknowledgeRemotionLicense
        style={{ width: "100%", aspectRatio: "4 / 3" }}
      />
    </div>
  );
}

const mediaUrl = (path: string) =>
  /^https:\/\//.test(path) ? path : `${import.meta.env.BASE_URL}${path}`;

/** A scrollable <pre> must be reachable by keyboard, so it joins the tab order only when it overflows. */
function CodeBlock({ language, content }: { language?: string; content: string }) {
  const pre = useRef<HTMLPreElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const element = pre.current;
    if (!element) return;
    const measure = () => setScrollable(element.scrollWidth > element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [content]);
  return (
    <pre
      ref={pre}
      className="quiz-code"
      data-language={language}
      tabIndex={scrollable ? 0 : undefined}
    >
      <code>{content}</code>
    </pre>
  );
}

function QuestionMedia({ quizId, question }: { quizId: string; question: Question }) {
  return (
    <>
      {question.image && (
        <img
          className="quiz-image"
          src={mediaUrl(mediaPath(quizId, question.image.src))}
          alt={question.image.alt}
        />
      )}
      {question.code && (
        <CodeBlock language={question.code.language} content={question.code.content} />
      )}
    </>
  );
}

export function Quiz({
  quizId,
  config,
  narration,
  complete,
  focusOnStart
}: {
  quizId: string;
  config: QuizConfig;
  narration: Narration;
  complete: CompleteNarration;
  focusOnStart: boolean;
}) {
  const { questions } = config;
  const words = phrasesFor(config);
  const [responses, setResponses] = useState<QuizResponse[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const [saved, setSaved] = useState<boolean>();
  const [stats, setStats] = useState<QuizStats>();
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLHeadingElement>(null);
  const shouldMoveFocus = useRef(focusOnStart);

  const question = questions[index];
  const finished = index === questions.length;
  const submitted = responses[index];
  const checked = submitted !== undefined;
  const correct = checked && isCorrect(question, submitted);
  const score = responses.filter((response, position) =>
    isCorrect(questions[position], response)
  ).length;
  const clip = narrationClip(quizId, config, narration, index, checked, complete[config.locale]);
  const ready = question?.type === "text" ? typed.trim() !== "" : picked.length > 0;

  useLayoutEffect(() => {
    if (shouldMoveFocus.current) {
      (checked ? feedback : heading).current?.focus();
      shouldMoveFocus.current = false;
    }
  }, [index, checked]);

  useEffect(() => {
    if (!finished || saved !== undefined) return;
    let current = true;
    void saveAttempt(quizId, startedAt, responses).then(async (ok) => {
      if (!current) return;
      setSaved(ok);
      if (ok) setStats(await loadStats(quizId));
    });
    return () => {
      current = false;
    };
  }, [finished, saved, quizId, startedAt, responses]);

  const scene: QuizSceneProps = finished
    ? { eyebrow: words.quizComplete, title: `${score} / ${questions.length}`, tone: "finished" }
    : checked
      ? {
          eyebrow: question.topic,
          title: correct ? words.correctBadge : words.answerExplained,
          tone: correct ? "correct" : "incorrect"
        }
      : { eyebrow: question.topic, title: question.sceneTitle ?? question.topic, tone: "question" };

  function nextQuestion() {
    shouldMoveFocus.current = true;
    setPicked([]);
    setTyped("");
    setIndex(index + 1);
  }

  function restart() {
    shouldMoveFocus.current = true;
    setResponses([]);
    setPicked([]);
    setTyped("");
    setIndex(0);
    setSaved(undefined);
    setStats(undefined);
    setStartedAt(new Date().toISOString());
  }

  const othersLine = (id: string) => {
    const entry = stats?.questions.find((item) => item.questionId === id);
    return entry && entry.attempts > 0
      ? words.othersCorrect(Math.round((100 * entry.correct) / entry.attempts), entry.attempts)
      : undefined;
  };

  return (
    <div className="quiz-grid">
      <aside className="quiz-visual" aria-label={words.progress}>
        <ScenePlayer key={`${index}-${scene.tone}`} scene={scene} />
        <div className="quiz-progress">
          <div>
            <span>{words.progress}</span>
            <span>{words.answered(responses.length, questions.length)}</span>
          </div>
          <progress
            aria-label={words.questionsAnswered}
            value={responses.length}
            max={questions.length}
          />
        </div>
        <QuizNarration clip={clip} words={words} />
      </aside>
      <section className="quiz-card" aria-labelledby="quiz-heading">
        {finished ? (
          <>
            <p className="quiz-meta">{words.quizComplete}</p>
            <h2 id="quiz-heading" tabIndex={-1} ref={heading}>
              {words.scoreLine(score, questions.length)}
            </h2>
            {score === questions.length ? (
              <p>{words.perfect}</p>
            ) : (
              <div className="quiz-review">
                <h3>{words.reviewMissed}</h3>
                {questions.map(
                  (item, position) =>
                    !isCorrect(item, responses[position]) && (
                      <details key={item.id}>
                        <summary>{item.topic}</summary>
                        <p>{item.prompt}</p>
                        <p>
                          <strong>{correctLabel(item, words)}</strong>
                        </p>
                        <p>{item.explanation}</p>
                        {othersLine(item.id) && <p className="quiz-stat">{othersLine(item.id)}</p>}
                        {item.source && <a href={item.source}>{words.reference}</a>}
                      </details>
                    )
                )}
              </div>
            )}
            {saved !== undefined && (
              <p className="quiz-saved" role="status">
                {saved ? words.resultsSaved : words.resultsNotSaved}
              </p>
            )}
            <button className="quiz-button" type="button" onClick={restart}>
              {words.playAgain} <span aria-hidden="true">↻</span>
            </button>
          </>
        ) : (
          <>
            <p className="quiz-meta">
              {words.questionOf(index + 1, questions.length).replace(/\.$/, "")}
              <span aria-hidden="true">/</span>
              {question.topic}
            </p>
            <h2 id="quiz-heading" tabIndex={-1} ref={heading}>
              {question.prompt}
            </h2>
            <QuestionMedia quizId={quizId} question={question} />
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (checked || !ready) return;
                shouldMoveFocus.current = true;
                setResponses([...responses, question.type === "text" ? typed : picked]);
              }}
            >
              {question.type === "text" ? (
                <div className="quiz-text-answer">
                  <input
                    type="text"
                    name="answer"
                    aria-labelledby="quiz-heading"
                    placeholder={words.answerPlaceholder}
                    value={checked ? (submitted as string) : typed}
                    disabled={checked}
                    data-result={checked ? (correct ? "correct" : "incorrect") : undefined}
                    onChange={(event) => setTyped(event.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              ) : (
                <fieldset
                  className="quiz-options"
                  disabled={checked}
                  aria-describedby={question.type === "multiple" ? "quiz-hint" : undefined}
                >
                  <legend className="visually-hidden">{question.prompt}</legend>
                  {question.type === "multiple" && (
                    <p id="quiz-hint" className="quiz-hint">
                      {words.chooseAll}
                    </p>
                  )}
                  {choices(question, words).map((option, position) => {
                    const answers = correctChoices(question);
                    const chose = checked
                      ? (submitted as number[]).includes(position)
                      : picked.includes(position);
                    const isAnswer = checked && answers.includes(position);
                    const isMiss = checked && chose && !isAnswer;
                    return (
                      <label
                        className="quiz-option"
                        key={option}
                        data-result={isAnswer ? "correct" : isMiss ? "incorrect" : undefined}
                      >
                        <input
                          type={question.type === "multiple" ? "checkbox" : "radio"}
                          name="answer"
                          value={position}
                          checked={chose}
                          onChange={() =>
                            setPicked(
                              question.type !== "multiple"
                                ? [position]
                                : chose
                                  ? picked.filter((value) => value !== position)
                                  : [...picked, position]
                            )
                          }
                        />
                        <span className="quiz-letter" aria-hidden="true">
                          {letters[position]}
                        </span>
                        <span>{option}</span>
                        {isAnswer && (
                          <span className="quiz-option-result">{words.correctBadge}</span>
                        )}
                        {isMiss && <span className="quiz-option-result">{words.yourAnswer}</span>}
                      </label>
                    );
                  })}
                </fieldset>
              )}
              {checked ? (
                <>
                  <div className="quiz-feedback" data-correct={correct}>
                    <h3 tabIndex={-1} ref={feedback}>
                      {correct
                        ? words.correct
                        : words.correctAnswerLabel(correctLabel(question, words))}
                    </h3>
                    <p>{question.explanation}</p>
                    {question.source && <a href={question.source}>{words.reference} ↗</a>}
                  </div>
                  <button key="next" className="quiz-button" type="button" onClick={nextQuestion}>
                    {index + 1 === questions.length ? words.seeResults : words.nextQuestion}{" "}
                    <span aria-hidden="true">→</span>
                  </button>
                </>
              ) : (
                <button key="check" className="quiz-button" type="submit" disabled={!ready}>
                  {words.checkAnswer} <span aria-hidden="true">→</span>
                </button>
              )}
            </form>
          </>
        )}
      </section>
    </div>
  );
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

export type QuizIntro = Pick<QuizConfig, "title" | "subject" | "description">;
export type QuizSummary = { id: string; config?: QuizConfig };

export function QuizShell({
  children,
  intro,
  showAll
}: {
  children: ReactNode;
  intro?: QuizIntro;
  showAll?: boolean;
}) {
  return (
    <div className="quiz">
      <header className="quiz-header">
        <div className="quiz-shell quiz-header-inner">
          <a className="studio-link" href="./">
            <span className="quiz-mark" aria-hidden="true">
              A
            </span>
            Motion Studio
          </a>
          <span className="quiz-header-label">
            {showAll && <a href="./quiz.html">All quizzes</a>}
            {showAll && intro?.subject && <span aria-hidden="true"> · </span>}
            {intro?.subject}
          </span>
        </div>
      </header>
      <main className="quiz-shell">
        <div className="quiz-intro">
          <h1>{intro?.title ?? "Quizzes"}</h1>
          {intro?.description && <p>{intro.description}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function QuizPicker({ quizzes }: { quizzes: QuizSummary[] }) {
  return (
    <ul className="quiz-picker">
      {quizzes.map(({ id, config }) => (
        <li key={id}>
          {config ? (
            <a className="quiz-card quiz-choice" href={`?quiz=${id}`}>
              <h2 lang={config.locale}>{config.title}</h2>
              {config.description && <p lang={config.locale}>{config.description}</p>}
              <p className="quiz-meta">
                {config.questions.length} questions
                <span aria-hidden="true">/</span>
                <span lang={config.locale}>{languageNames.of(config.locale)}</span>
                {config.origin && (
                  <>
                    <span aria-hidden="true">/</span>
                    Authored in AEM
                  </>
                )}
              </p>
            </a>
          ) : (
            <div className="quiz-card quiz-choice">
              <h2>{id}</h2>
              <p role="alert">This quiz couldn’t be loaded. Check quiz/{id}/config.json.</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
