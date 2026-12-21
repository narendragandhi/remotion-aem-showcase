import { Audio } from "@remotion/media";
import { ALL_FORMATS, Input, UrlSource } from "mediabunny";
import type { CSSProperties, ReactNode } from "react";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from "remotion";
import {
  choices,
  correctChoices,
  letters,
  mediaPath,
  parseNarration,
  parseQuizConfig,
  phrasesFor,
  type Narration,
  type Question,
  type QuizConfig
} from "./quizModel";
import { buildCaptions, captionLanguage } from "./captions";
import { fontStacks, loadQuizFonts } from "./fonts";
import { buildTimeline, QUIZ_FPS, timelineFrames, timing, type Segment } from "./quizTimeline";

export type QuizVideoProps = {
  quizId: string;
  config?: QuizConfig;
  segments?: Segment[];
  /** WebVTT for the narration; scripts/render-quiz.mjs writes it beside the MP4 and muxes it in. */
  captions?: string;
  /** ISO 639-2 code for the subtitle track. */
  captionLanguage?: string;
};

const color = {
  ink: "#fff9fe",
  muted: "#d9c8f0",
  purple: "#46276c",
  deep: "#241932",
  sheet: "#ddcbff",
  correct: "#ceeacb",
  correctInk: "#173d1d",
  card: "#ffffff14",
  cardBorder: "#f7dcff40"
};
const { sans, serif } = fontStacks;
loadQuizFonts();

async function fetchJson(path: string) {
  const response = await fetch(staticFile(`quiz/${path}`));
  if (!response.ok) throw new Error(`quiz/${path}: HTTP ${response.status}`);
  return response.json();
}

async function clipSeconds(clip: string) {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(staticFile(`quiz/${clip}.mp3`), { getRetryDelay: () => null })
  });
  return input.computeDuration();
}

/** Loads the quiz once before rendering and sizes the video to its narration. */
export const calculateQuizMetadata: CalculateMetadataFunction<QuizVideoProps> = async ({
  props
}) => {
  const path = `${props.quizId}/config.json`;
  const config = parseQuizConfig(await fetchJson(path), path);
  const narration: Narration = await fetchJson(`${props.quizId}/narration/transcripts.json`)
    .then(parseNarration)
    .catch(() => ({}));
  const draft = buildTimeline(props.quizId, config, narration, {});
  const clips = draft.flatMap((segment) => (segment.clip ? [segment.clip] : []));
  const seconds = Object.fromEntries(
    await Promise.all(clips.map(async (clip) => [clip, await clipSeconds(clip)] as const))
  );
  const segments = buildTimeline(props.quizId, config, narration, seconds);
  return {
    durationInFrames: timelineFrames(segments),
    props: {
      ...props,
      config,
      segments,
      captions: buildCaptions(config, segments, QUIZ_FPS),
      captionLanguage: captionLanguage[config.locale]
    }
  };
};

function useLayout() {
  const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  const portrait = height > width * 1.2;
  const landscape = width > height * 1.2;
  return { u, portrait, landscape, pad: (landscape ? 110 : 72) * u };
}

function useEnter(delay = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 18 });
}

function Backdrop({ children }: { children: ReactNode }) {
  const frame = useCurrentFrame();
  const { u } = useLayout();
  const size = 54 * u;
  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse at 70% 18%, #55377e, #2c1b47 55%, #1d1130)",
        color: color.ink,
        fontFamily: sans
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(#f7dcff14 1px, transparent 1px), linear-gradient(90deg, #f7dcff14 1px, transparent 1px)",
          backgroundSize: `${size}px ${size}px`,
          backgroundPosition: `0 ${(-frame * 0.4) % size}px`,
          maskImage: "linear-gradient(black, #0006 60%, transparent 95%)"
        }}
      />
      {children}
    </AbsoluteFill>
  );
}

function Eyebrow({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const { u } = useLayout();
  return (
    <div
      style={{
        color: color.sheet,
        fontSize: 26 * u,
        fontWeight: 700,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        ...style
      }}
    >
      {children}
    </div>
  );
}

/** Names the source site when every question cites the same one. */
function sourceLine(config: QuizConfig) {
  const words = phrasesFor(config);
  const hosts = new Set(
    config.questions.flatMap((question) =>
      question.source ? [new URL(question.source).hostname] : []
    )
  );
  if (hosts.size === 1) return words.citesSource([...hosts][0]);
  return hosts.size ? words.citesSources : words.questionsCount(config.questions.length);
}

function TitleCard({ config, closing }: { config: QuizConfig; closing?: boolean }) {
  const { u, pad, portrait } = useLayout();
  const words = phrasesFor(config);
  const enter = useEnter();
  const frame = useCurrentFrame();
  const rise = (delay: number): CSSProperties => {
    const progress = spring({
      frame: frame - delay,
      fps: QUIZ_FPS,
      config: { damping: 200 },
      durationInFrames: 20
    });
    return { opacity: progress, transform: `translateY(${(1 - progress) * 30 * u}px)` };
  };
  return (
    <AbsoluteFill style={{ padding: pad, justifyContent: "center", gap: 28 * u }}>
      <div
        style={{
          width: 120 * u * enter,
          height: 8 * u,
          borderRadius: 8 * u,
          background: color.sheet
        }}
      />
      <Eyebrow style={rise(4)}>{closing ? words.quizComplete : (config.subject ?? "")}</Eyebrow>
      <div
        style={{
          fontFamily: serif,
          fontSize: (portrait ? 104 : 96) * u,
          lineHeight: 1.05,
          letterSpacing: "-0.02em",
          ...rise(8)
        }}
      >
        {closing ? words.howDidYouDo : config.title}
      </div>
      <div
        style={{
          fontSize: 38 * u,
          lineHeight: 1.35,
          color: color.muted,
          maxWidth: 1500 * u,
          ...rise(14)
        }}
      >
        {closing
          ? sourceLine(config)
          : (config.description ?? words.questionsCount(config.questions.length))}
      </div>
      {!closing && (
        <Eyebrow style={{ color: color.muted, fontSize: 24 * u, ...rise(20) }}>
          {words.questionsCount(config.questions.length)}
        </Eyebrow>
      )}
    </AbsoluteFill>
  );
}

function QuestionMedia({ quizId, question }: { quizId: string; question: Question }) {
  const { u, portrait, landscape } = useLayout();
  if (!question.image && !question.code) return null;
  const src = question.image && mediaPath(quizId, question.image.src);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 18 * u,
        minHeight: 0,
        ...(landscape ? { width: "46%", flex: "none", justifyContent: "center" } : {})
      }}
    >
      {src && (
        <Img
          src={/^https:\/\//.test(src) ? src : staticFile(src)}
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            maxHeight: (landscape ? 560 : portrait ? 520 : 300) * u,
            objectFit: "contain",
            borderRadius: 16 * u,
            background: "#ffffff",
            border: `${2 * u}px solid ${color.cardBorder}`
          }}
        />
      )}
      {question.code && (
        <pre
          style={{
            margin: 0,
            padding: `${18 * u}px ${22 * u}px`,
            borderRadius: 14 * u,
            background: "#12091f",
            border: `${2 * u}px solid ${color.cardBorder}`,
            color: "#f4ecff",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: (portrait ? 26 : landscape ? 28 : 22) * u,
            lineHeight: 1.45,
            whiteSpace: "pre-wrap",
            overflow: "hidden"
          }}
        >
          {question.code.content}
        </pre>
      )}
    </div>
  );
}

function QuestionCard({
  quizId,
  config,
  segment,
  revealed
}: {
  quizId: string;
  config: QuizConfig;
  segment: Segment;
  revealed: boolean;
}) {
  const frame = useCurrentFrame();
  const { u, pad, portrait, landscape } = useLayout();
  const words = phrasesFor(config);
  const index = segment.index ?? 0;
  const question = config.questions[index];
  const total = config.questions.length;
  // Question segments animate in; the answer segment continues from the same layout.
  const enter = useEnter();
  const revealEnter = useEnter(2);
  const shown = revealed ? 1 : enter;
  const reveal = revealed ? revealEnter : 0;
  const hasMedia = Boolean(question.image || question.code);
  const labels = choices(question, words);
  const answers = correctChoices(question);
  const columns = portrait || (landscape && hasMedia) ? 1 : 2;
  const optionSize = (portrait ? 38 : 34) * u * (landscape && hasMedia ? 0.85 : 1);
  const timer =
    !revealed && segment.thinkFrom !== undefined
      ? interpolate(frame, [segment.thinkFrom, segment.durationInFrames], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp"
        })
      : 0;
  const appearAt = (position: number) =>
    revealed
      ? 1
      : spring({
          frame: frame - 8 - position * 4,
          fps: QUIZ_FPS,
          config: { damping: 200 },
          durationInFrames: 16
        });

  const optionBox = (highlight: number, isAnswer: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 20 * u,
    padding: `${(landscape ? 22 : 20) * u}px ${24 * u}px`,
    borderRadius: 18 * u,
    border: `${2 * u}px solid ${isAnswer && revealed ? color.correct : color.cardBorder}`,
    background: isAnswer && revealed ? `rgba(206, 234, 203, ${highlight})` : color.card,
    color: highlight > 0.5 ? color.correctInk : color.ink,
    fontSize: optionSize,
    lineHeight: 1.25
  });

  const answerArea =
    question.type === "text" ? (
      <div
        style={{
          ...optionBox(reveal, true),
          border: `${2 * u}px ${revealed ? "solid" : "dashed"} ${revealed ? color.correct : color.cardBorder}`,
          opacity: appearAt(0),
          fontStyle: revealed ? "normal" : "italic"
        }}
      >
        {revealed && reveal > 0.5 ? `✓ ${question.answer[0]}` : words.typeAnswer}
      </div>
    ) : (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gap: 18 * u
        }}
      >
        {labels.map((option, position) => {
          const appear = appearAt(position);
          const isAnswer = answers.includes(position);
          const highlight = isAnswer ? reveal : 0;
          return (
            <div
              key={option}
              style={{
                ...optionBox(highlight, isAnswer),
                opacity: appear * (revealed && !isAnswer ? 1 - 0.55 * reveal : 1),
                transform: `translateY(${(1 - appear) * 20 * u}px) scale(${1 + highlight * 0.02})`
              }}
            >
              <span
                style={{
                  flex: "none",
                  display: "grid",
                  placeItems: "center",
                  width: 52 * u,
                  height: 52 * u,
                  borderRadius: (question.type === "multiple" ? 8 : 12) * u,
                  background: highlight > 0.5 ? color.correctInk : "#ffffff22",
                  color: highlight > 0.5 ? color.correct : color.ink,
                  fontWeight: 800,
                  fontSize: 26 * u
                }}
              >
                {isAnswer && revealed && highlight > 0.5 ? "✓" : letters[position]}
              </span>
              <span>{option}</span>
            </div>
          );
        })}
      </div>
    );

  const main = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: (portrait ? 40 : landscape ? 30 : 24) * u,
        flex: 1,
        minWidth: 0,
        justifyContent: "center"
      }}
    >
      <Eyebrow style={{ opacity: shown }}>
        {words.questionOf(index + 1, total).replace(/\.$/, "")}{" "}
        <span style={{ opacity: 0.55 }}>/</span> {question.topic}
      </Eyebrow>
      <div
        style={{
          fontFamily: serif,
          fontSize: (portrait ? 62 : landscape ? (hasMedia ? 50 : 58) : hasMedia ? 46 : 56) * u,
          lineHeight: 1.16,
          opacity: shown,
          transform: `translateY(${(1 - shown) * 24 * u}px)`
        }}
      >
        {question.prompt}
        {question.type === "multiple" && (
          <div
            style={{ marginTop: 10 * u, fontFamily: sans, fontSize: 26 * u, color: color.muted }}
          >
            {words.chooseAll}
          </div>
        )}
      </div>
      {!landscape && hasMedia && <QuestionMedia quizId={quizId} question={question} />}
      {answerArea}
      {!revealed && (
        <div
          style={{
            height: 8 * u,
            borderRadius: 8 * u,
            background: "#ffffff18",
            overflow: "hidden"
          }}
        >
          <div
            style={{
              width: `${timer * 100}%`,
              height: "100%",
              background: color.sheet,
              opacity: frame >= (segment.thinkFrom ?? Infinity) ? 1 : 0
            }}
          />
        </div>
      )}
      {revealed && (
        <div
          style={{
            padding: `${24 * u}px ${30 * u}px`,
            borderLeft: `${6 * u}px solid ${color.correct}`,
            borderRadius: 14 * u,
            background: "#ffffff12",
            opacity: reveal,
            transform: `translateY(${(1 - reveal) * 24 * u}px)`
          }}
        >
          <div style={{ fontSize: (portrait ? 34 : hasMedia ? 28 : 32) * u, lineHeight: 1.4 }}>
            {question.explanation}
          </div>
          {question.source && (
            <div style={{ marginTop: 12 * u, fontSize: 22 * u, color: color.muted }}>
              {words.source}: {new URL(question.source).hostname}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <AbsoluteFill
      style={{
        padding: pad,
        paddingBottom: pad + 24 * u,
        flexDirection: landscape ? "row" : "column",
        gap: 56 * u
      }}
    >
      {main}
      {landscape && hasMedia && <QuestionMedia quizId={quizId} question={question} />}
    </AbsoluteFill>
  );
}

function Progress({ answered, total }: { answered: number; total: number }) {
  const { u, pad } = useLayout();
  return (
    <div
      style={{
        position: "absolute",
        left: pad,
        right: pad,
        bottom: pad * 0.45,
        height: 6 * u,
        borderRadius: 6 * u,
        background: "#ffffff1c"
      }}
    >
      <div
        style={{
          width: `${(answered / total) * 100}%`,
          height: "100%",
          borderRadius: 6 * u,
          background: color.sheet
        }}
      />
    </div>
  );
}

export function QuizVideo({ quizId, config, segments }: QuizVideoProps) {
  if (!config || !segments) {
    throw new Error(`Quiz "${quizId}" wasn't loaded. Render through calculateQuizMetadata.`);
  }
  const total = config.questions.length;
  return (
    <Backdrop>
      {segments.map((segment) => (
        <Sequence
          key={`${segment.kind}-${segment.index ?? ""}`}
          from={segment.from}
          durationInFrames={segment.durationInFrames}
          premountFor={QUIZ_FPS}
        >
          {segment.kind === "intro" && <TitleCard config={config} />}
          {segment.kind === "outro" && <TitleCard config={config} closing />}
          {(segment.kind === "question" || segment.kind === "answer") && (
            <>
              <QuestionCard
                quizId={quizId}
                config={config}
                segment={segment}
                revealed={segment.kind === "answer"}
              />
              <Progress
                answered={(segment.index ?? 0) + (segment.kind === "answer" ? 1 : 0)}
                total={total}
              />
            </>
          )}
          {segment.clip && (
            <Sequence from={Math.round(timing.lead * QUIZ_FPS)} layout="none">
              <Audio src={staticFile(`quiz/${segment.clip}.mp3`)} />
            </Sequence>
          )}
        </Sequence>
      ))}
    </Backdrop>
  );
}
