import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const axe = (page: Page) =>
  new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // The Remotion scene is decorative (aria-hidden, inert) and drawn at a fixed size.
    .exclude(".quiz-player")
    .analyze();

test("the picker lists every quiz with its language", async ({ page }) => {
  await page.goto("/quiz.html");
  const cards = page.locator(".quiz-choice");
  await expect(cards).toHaveCount(5);
  await expect(cards.filter({ hasText: "Cuestionario de AEM Forms" })).toContainText("Spanish");
  await expect(cards.filter({ hasText: "AEM Developer Basics" })).toContainText("Authored in AEM");
  expect((await axe(page)).violations).toEqual([]);
});

test("every question type works end to end and the attempt is saved", async ({ page }) => {
  await page.goto("/quiz.html?quiz=aem-dev-basics");
  const check = page.getByRole("button", { name: /Check answer/ });
  const next = page.getByRole("button", { name: /Next question|See results/ });
  const feedback = page.locator(".quiz-feedback h3");

  // Single choice with a diagram
  await expect(page.getByRole("img", { name: /request path diagram/ })).toBeVisible();
  expect((await axe(page)).violations).toEqual([]);
  await page.getByRole("radio", { name: /Dispatcher/ }).check();
  await check.click();
  await expect(feedback).toHaveText("Correct");
  await expect(feedback).toBeFocused();
  await next.click();

  // Multiple choice: an incomplete selection is wrong
  await page.getByRole("checkbox", { name: /GET/ }).check();
  await check.click();
  await expect(feedback).toContainText("Correct answer:");
  await next.click();

  // True/false, answered with the keyboard
  await page.getByRole("radio", { name: /False/ }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(feedback).toHaveText("Correct");
  await next.click();

  // Free text, submitted with Enter
  await page.getByRole("textbox").fill("sightly");
  await page.getByRole("textbox").press("Enter");
  await expect(feedback).toHaveText("Correct");
  await next.click();

  // Code question
  await expect(page.locator("pre.quiz-code")).toContainText("data-sly-test");
  await page.getByRole("radio", { name: /only when the title has a value/ }).check();
  await check.click();
  await next.click();

  await expect(page.getByRole("heading", { level: 2 })).toHaveText("You got 4 out of 5 right.");
  await expect(page.getByRole("status")).toContainText("saved to the local results database");
  await expect(page.locator(".quiz-stat")).toContainText("of 1 attempt got this right");
  expect((await axe(page)).violations).toEqual([]);

  const stats = await (await page.request.get("/api/quiz/stats?quiz=aem-dev-basics")).json();
  expect(stats).toMatchObject({ attempts: 1, averageScore: 0.8 });
});

test("the server re-grades and rejects forged attempts", async ({ request }) => {
  const forged = await request.post("/api/quiz/results", {
    data: { quizId: "aem-dev-basics", startedAt: new Date().toISOString(), responses: [[1]] }
  });
  expect(forged.status()).toBe(400);
});

test("a translated quiz uses its language throughout", async ({ page }) => {
  await page.goto("/quiz.html?quiz=aem-forms-fr");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("button", { name: /Vérifier la réponse/ })).toBeDisabled();
  await page.getByRole("radio", { name: /Form Data Model/ }).check();
  await page.getByRole("button", { name: /Vérifier la réponse/ }).click();
  await expect(page.locator(".quiz-feedback h3")).toHaveText("Correct");
  expect((await axe(page)).violations).toEqual([]);
});

test("an unknown quiz shows an error with a way back", async ({ page }) => {
  await page.goto("/quiz.html?quiz=../index");
  await expect(page.getByRole("alert")).toContainText("There’s no quiz called");
  await expect(page.getByRole("link", { name: "See all quizzes" })).toBeVisible();
});
