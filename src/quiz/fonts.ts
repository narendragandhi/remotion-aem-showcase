import { loadFont } from "@remotion/fonts";
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2";
import serif400 from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2";
import serif500 from "@fontsource/source-serif-4/files/source-serif-4-latin-500-normal.woff2";

/**
 * Fonts are bundled (OFL-licensed npm packages), so every machine renders identical videos.
 * The page loads the same families from CSS in web/quiz/main.tsx.
 */
export const fontStacks = {
  sans: '"Inter Variable", Inter, -apple-system, "Segoe UI", sans-serif',
  serif: '"Source Serif 4", Georgia, serif'
};

let loading: Promise<unknown> | undefined;

/** Starts loading once; Remotion delays rendering until every face is ready. */
export const loadQuizFonts = () =>
  (loading ??= Promise.all([
    loadFont({ family: "Inter Variable", url: inter, weight: "100 900" }),
    loadFont({ family: "Source Serif 4", url: serif400, weight: "400" }),
    loadFont({ family: "Source Serif 4", url: serif500, weight: "500" })
  ]));
