import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const FIRST = "AI Discovery Workshop";
const row = (page: Page) => page.locator("#services [id^='service-']").filter({ hasText: FIRST });
const example = (page: Page) => page.locator("[data-ask-field] [data-example]");
/** What the scene adds while it runs. */
const traces = (page: Page) => page.locator(".lu-guide, .lu-ring, .lu-typed, .lu-amount, [data-showing], [data-marked], [data-away]");

test("the page opens with an example that nobody has asked, once per session", async ({ page }) => {
  let questions = 0;
  page.on("request", (request) => (questions += Number(request.url().includes("/api/v1/chat") && request.method() === "POST")));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(example(page)).toContainText(`Ceritakan tentang ${FIRST}`);
  await expect(page.locator(".lu-guide")).toBeAttached();
  await expect(row(page)).toHaveAttribute("data-marked", "");
  // The price is counted, and ends as it is written.
  await expect(row(page).locator(".lu-amount")).toHaveCount(2);
  await expect(row(page).locator("[data-count]")).toHaveText("15.000.000 – 25.000.000");
  // Then the page is as it was before.
  await expect(traces(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Pertanyaan Anda" })).toHaveValue("");
  await expect(page.locator(".marker-pen").filter({ visible: true })).toHaveCount(1);
  expect(questions).toBe(0);

  await page.reload();
  await page.waitForTimeout(2000);
  await expect(traces(page)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("tany_scene"))).toBe("1");
});

test("the first key ends the example, and the question goes through", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.locator(".lu-typed")).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(traces(page)).toHaveCount(0, { timeout: 500 });
  await expect(example(page)).toBeHidden();

  await page.getByRole("textbox", { name: "Pertanyaan Anda" }).fill(`Berapa harga ${FIRST}?`);
  await page.keyboard.press("Enter");
  // A real answer lights the price up as well.
  await expect(row(page)).toHaveAttribute("data-marked", "");
  await expect(row(page).locator(".price-band")).toHaveCSS("transform", "none");
  await page.waitForTimeout(3000);
  await expect(row(page)).toHaveAttribute("data-marked", "");
});

// The field of a narrow phone has no room for the name of a service.
for (const [width, question] of [[600, "Ceritakan tentang"], [360, "Berapa harga layanannya?"]] as const) test(`on a phone of ${width} px the line is marked when the visitor gets there`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/");
  await expect(example(page)).toContainText(question);
  await expect(page.locator("[data-showing]")).toHaveCount(0);
  await expect(page.locator("[data-marked]")).toHaveCount(0);
  await page.evaluate(async () => {
    const list = document.querySelector("#services [id^='service-']")!;
    while (list.getBoundingClientRect().bottom > window.innerHeight - 100 && !document.querySelector("[data-marked]")) {
      window.scrollBy(0, 40);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  });
  await expect(page.locator("#services [data-marked]")).toHaveCount(1);
  await expect(page.locator("[data-marked]")).toHaveCount(0);
});

test("with reduced motion nothing plays", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForTimeout(2000);
  await expect(traces(page)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("tany_scene"))).toBeNull();
});

test("an empty question only puts the cursor into the field", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Tanya", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Pertanyaan Anda" })).toBeFocused();
});
