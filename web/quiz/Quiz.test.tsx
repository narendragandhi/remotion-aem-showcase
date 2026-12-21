import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseQuizConfig, type QuizConfigInput } from "../../src/quiz/quizModel";
import { Quiz } from "./Quiz";
import { loadStats, saveAttempt } from "./results";

vi.mock("@remotion/player", () => ({ Player: () => <div data-testid="scene" /> }));
vi.mock("./results", () => ({ saveAttempt: vi.fn(), loadStats: vi.fn() }));

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {}
  })) as never;
  // jsdom has no media playback.
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.ResizeObserver ??= class {
    observe() {}
    disconnect() {}
  } as never;
});
beforeEach(() => {
  vi.mocked(saveAttempt).mockResolvedValue(true);
  vi.mocked(loadStats).mockResolvedValue({
    attempts: 4,
    averageScore: 0.5,
    questions: [{ questionId: "single", attempts: 4, correct: 1 }]
  });
});
afterEach(cleanup);

const base = { topic: "Topic", explanation: "Because." };
const allTypes: QuizConfigInput = {
  title: "Demo",
  questions: [
    {
      id: "single",
      ...base,
      prompt: "Pick B.",
      options: ["A", "B"],
      answer: 1,
      image: { src: "media/a.svg", alt: "A diagram" }
    },
    {
      id: "multiple",
      type: "multiple",
      ...base,
      prompt: "Pick A and C.",
      options: ["A", "B", "C"],
      answer: [0, 2]
    },
    { id: "tf", type: "true-false", ...base, prompt: "True?", answer: true },
    {
      id: "text",
      type: "text",
      ...base,
      prompt: "Name it.",
      answer: ["HTL"],
      code: { content: "<p>${x}</p>" }
    }
  ]
};

function renderQuiz(input: QuizConfigInput = allTypes) {
  return render(
    <Quiz
      quizId="demo"
      config={parseQuizConfig(input)}
      narration={{}}
      complete={{}}
      focusOnStart={false}
    />
  );
}

const check = () => fireEvent.click(screen.getByRole("button", { name: /Check answer/ }));
const next = () =>
  fireEvent.click(screen.getByRole("button", { name: /Next question|See results/ }));

describe("Quiz", () => {
  it("names each answer group with a legend and shows image alt text", () => {
    renderQuiz();
    const group = screen.getByRole("group", { name: "Pick B." });
    expect(within(group).getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("img", { name: "A diagram" }).getAttribute("src")).toBe(
      "/quiz/demo/media/a.svg"
    );
  });

  it("enables Check answer only after a choice and moves focus to the feedback", () => {
    renderQuiz();
    expect(screen.getByRole("button", { name: /Check answer/ })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("radio", { name: /B/ }));
    check();
    const feedback = screen.getByRole("heading", { level: 3, name: "Correct" });
    expect(document.activeElement).toBe(feedback);
  });

  it("grades every question type and saves the attempt", async () => {
    renderQuiz();
    fireEvent.click(screen.getByRole("radio", { name: /A/ }));
    check();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Correct answer: B");
    next();

    const group = screen.getByRole("group", { name: "Pick A and C." });
    expect(group.getAttribute("aria-describedby")).toBe("quiz-hint");
    fireEvent.click(within(group).getByRole("checkbox", { name: /A/ }));
    fireEvent.click(within(group).getByRole("checkbox", { name: /C/ }));
    check();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Correct");
    next();

    fireEvent.click(screen.getByRole("radio", { name: /True/ }));
    check();
    next();

    const input = screen.getByRole("textbox", { name: "Name it." });
    fireEvent.change(input, { target: { value: " htl " } });
    // Enter in a text field submits natively; jsdom needs the submit dispatched directly.
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Correct");

    await act(async () => next());
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("You got 3 out of 4 right.");
    expect(saveAttempt).toHaveBeenCalledWith("demo", expect.any(String), [
      [0],
      [0, 2],
      [0],
      " htl "
    ]);
    expect(screen.getByRole("status").textContent).toMatch(/saved to the local results database/);
    expect(screen.getByText("25% of 4 attempts got this right.")).toBeTruthy();
  });

  it("says so when results can't be saved", async () => {
    vi.mocked(saveAttempt).mockResolvedValue(false);
    renderQuiz({ title: "One", questions: [allTypes.questions[2]] });
    fireEvent.click(screen.getByRole("radio", { name: /False/ }));
    check();
    await act(async () => next());
    expect(screen.getByRole("status").textContent).toBe("Results aren’t saved on this site.");
    expect(loadStats).not.toHaveBeenCalled();
  });

  it("makes an overflowing code block keyboard-focusable", () => {
    const scrollWidth = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    renderQuiz({ title: "Code", questions: [allTypes.questions[3]] });
    expect(document.querySelector("pre.quiz-code")?.getAttribute("tabindex")).toBe("0");
    scrollWidth.mockRestore();
  });

  it("uses the quiz's language for every control", () => {
    renderQuiz({ ...allTypes, locale: "es" });
    expect(screen.getByText(/Pregunta 1 de 4/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Comprobar respuesta/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Narración/ })).toBeTruthy();
  });
});
