import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const sceneVideo = { fps: 30, durationInFrames: 35, width: 800, height: 600 };

export type QuizSceneProps = {
  eyebrow: string;
  title: string;
  tone: "question" | "correct" | "incorrect" | "finished";
};

export function QuizScene({ eyebrow, title, tone }: QuizSceneProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 22, stiffness: 100 } });
  const fade = interpolate(frame, [0, fps * 0.45], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill className="scene" data-tone={tone}>
      <div className="scene-grid" />
      <div className="scene-art">
        <div className="scene-orbit" />
        <div
          className="scene-sheet scene-sheet-back"
          style={{ transform: `translate(${32 * (1 - enter)}px, 0) rotate(15deg)` }}
        />
        <div className="scene-sheet scene-sheet-middle" />
        <div
          className="scene-sheet scene-sheet-front"
          style={{ transform: `translateY(${30 * (1 - enter)}px) rotate(-13deg)` }}
        >
          <span>{tone === "correct" ? "✓" : tone === "finished" ? "★" : "AEM"}</span>
          <span className="scene-rule" />
          <span className="scene-rule scene-rule-short" />
        </div>
        <span className="scene-star">✦</span>
      </div>
      <div
        className="scene-copy"
        style={{ opacity: 0.25 + 0.75 * fade, transform: `translateY(${18 * (1 - enter)}px)` }}
      >
        <p>{eyebrow}</p>
        <strong>{title}</strong>
      </div>
    </AbsoluteFill>
  );
}
