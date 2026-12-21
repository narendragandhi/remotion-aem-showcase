import { Composition, Folder, registerRoot } from "remotion";
import { calculateQuizMetadata, QuizVideo, type QuizVideoProps } from "./QuizVideo";
import formats from "./formats.json";
import { QUIZ_FPS } from "./quizTimeline";

/**
 * Render size per channel format. Add a format here and it appears in Studio and in
 * `npm run render:quiz`. Pick the quiz with --props='{"quizId":"aem-forms"}'.
 */
export const quizFormats: Record<string, { width: number; height: number }> = formats;

const defaultProps: QuizVideoProps = { quizId: "aem-fundamentals" };

export const QuizRoot = () => (
  <Folder name="Quiz">
    {Object.entries(quizFormats).map(([format, size]) => (
      <Composition
        key={format}
        id={`Quiz-${format}`}
        component={QuizVideo}
        {...size}
        fps={QUIZ_FPS}
        durationInFrames={1}
        defaultProps={defaultProps}
        calculateMetadata={calculateQuizMetadata}
      />
    ))}
  </Folder>
);

registerRoot(QuizRoot);
