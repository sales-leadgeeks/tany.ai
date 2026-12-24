import { expect, expectEnglish, login, test } from "./fixtures";

test("visitors can switch the language and chat in it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  await page.getByRole("navigation", { name: "Bahasa" }).getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expectEnglish(page);

  const request = page.waitForRequest(/\/api\/v1\/chat\/stream$/);
  await page.getByRole("button", { name: "What do the services cost?" }).click();
  expect((await request).postDataJSON()).toMatchObject({ question: "What do the services cost?", locale: "en" });
  await expect(page.getByRole("button", { name: "Copy answer" })).toBeVisible();

  await page.getByRole("link", { name: "Indonesia" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
});

test("form errors are in the language of the page", async ({ page }) => {
  await page.goto("/en");
  const form = page.locator("#contact form");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByText("At least 2 characters")).toBeVisible();
  await form.getByLabel("Name").fill("Sam Buyer");
  await form.getByLabel("Email").fill("sam@example.com");
  await form.getByLabel("Message").fill("I need a chatbot for my shop.");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByText("Your message has arrived")).toBeVisible();
});

test("search engines find both languages", async ({ page, request }) => {
  for (const [path, locale] of [["/", "id"], ["/en", "en"]]) {
    await page.goto(path);
    const alternates = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((links) => links.map((link) => [link.getAttribute("hreflang"), new URL((link as HTMLLinkElement).href).pathname]));
    expect(Object.fromEntries(alternates)).toEqual({ id: "/", en: "/en", "x-default": "/" });
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(path);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`/card/${locale}$`));
  }
  expect((await request.get("/card/en")).headers()["content-type"]).toBe("image/png");
  expect((await request.get("/card/xx")).status()).toBe(404);
  // One address per page.
  const duplicate = await request.get("/id", { maxRedirects: 0 });
  expect(duplicate.status()).toBe(308);
});

test("only the address decides the language of a public page", async ({ request }) => {
  const body = await (await request.get("/", { headers: { "X-Locale": "en" } })).text();
  expect(body).toContain('<html lang="id"');
});

test("the language of the admin panel is remembered", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page).toHaveTitle("Settings · tany.ai admin");
  await page.goto("/admin/skills");
  await expectEnglish(page);

  await page.getByLabel("Skill name").fill("x");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("At least 2 characters")).toBeVisible();
  await page.getByLabel("Skill name").fill("Playwright");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Skill added.")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in to the admin panel");
});
