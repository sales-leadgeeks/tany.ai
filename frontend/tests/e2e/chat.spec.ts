import { expect, test } from "./fixtures";

test("streams a formatted answer that lists every active service", async ({ page }) => {
  await page.goto("/");
  const input = page.getByRole("textbox", { name: "Pertanyaan Anda" });
  await input.fill("Apa saja layanan Anda?");
  await input.press("Enter");

  const chat = page.getByRole("region", { name: "Isi percakapan" });
  // Markdown is rendered, not shown as asterisks.
  await expect(chat.locator("strong", { hasText: "Layanan aktif" })).toBeVisible();
  await expect(chat.getByRole("listitem").filter({ hasText: "AI Discovery Workshop" })).toBeVisible();
  await expect(chat.getByRole("listitem").filter({ hasText: "Chatbot Optimization" })).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
});

test("shows that an answer is on its way and copies it when done", async ({ page, context, mockState }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockState({ chatMode: "slow" });
  await page.goto("/");
  await page.getByRole("button", { name: "Berapa harga layanannya?" }).click();
  await expect(page.getByRole("button", { name: "Tanya", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Salin/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Salin jawaban" }).click();
  await expect(page.getByRole("button", { name: "Tersalin jawaban" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("- AI Discovery Workshop");
});

test("offers a retry when the request fails, without repeating the question", async ({ page, mockState, consoleErrors }) => {
  await mockState({ chatMode: "error" });
  await page.goto("/");
  const input = page.getByRole("textbox", { name: "Pertanyaan Anda" });
  await input.fill("Harga layanan?");
  await input.press("Enter");
  await expect(page.getByText(/Jawaban gagal dibuat/)).toBeVisible();

  await mockState({ chatMode: "ok" });
  await page.getByRole("button", { name: "Coba lagi" }).click();
  const chat = page.getByRole("region", { name: "Isi percakapan" });
  await expect(chat.getByText("Layanan aktif")).toBeVisible();
  await expect(chat.getByText("Harga layanan?", { exact: true })).toHaveCount(1);
  await expect(page.getByText(/Jawaban gagal dibuat/)).toHaveCount(0);
  // The browser logs the failed request itself.
  consoleErrors.splice(0);
});

test("conversations are restored, private to the visitor and can be deleted", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Pertanyaan Anda" }).fill("Berapa lama prosesnya?");
  await page.keyboard.press("Enter");
  const chat = page.getByRole("region", { name: "Isi percakapan" });
  await expect(chat.getByText("Layanan aktif")).toBeVisible();
  const history = page.getByRole("dialog", { name: "Riwayat percakapan" });
  await page.getByRole("button", { name: "Riwayat" }).click();
  await expect(history.getByText("Berapa lama prosesnya?")).toBeVisible();

  await page.reload();
  await expect(chat.getByText("Berapa lama prosesnya?", { exact: true })).toBeVisible();
  await expect(chat.getByText("Layanan aktif")).toBeVisible();

  const other = await browser.newPage();
  await other.goto(page.url());
  await other.getByRole("textbox", { name: "Pertanyaan Anda" }).fill("Halo");
  await other.keyboard.press("Enter");
  const otherHistory = other.getByRole("dialog", { name: "Riwayat percakapan" });
  await other.getByRole("button", { name: "Riwayat" }).click();
  await expect(otherHistory.getByText("Halo")).toBeVisible();
  await expect(otherHistory.getByText("Berapa lama prosesnya?")).toHaveCount(0);
  await other.close();

  await page.getByRole("button", { name: "Riwayat" }).click();
  await history.getByRole("button", { name: "Hapus percakapan Berapa lama prosesnya?" }).click();
  await page.getByRole("dialog", { name: /^Hapus percakapan/ }).getByRole("button", { name: "Hapus", exact: true }).click();
  await expect(history.getByText("Belum ada riwayat percakapan.")).toBeVisible();
  await expect(chat.getByText("Layanan aktif")).toHaveCount(0);
});

test("an answer marks the lines it names, and a line can ask its own question", async ({ page }) => {
  await page.goto("/");
  const marked = page.locator("#services [data-marked]");
  await expect(marked).toHaveCount(0);
  await page.getByRole("button", { name: "Berapa harga layanannya?" }).click();
  const chat = page.getByRole("region", { name: "Isi percakapan" });
  await expect(chat.getByRole("link", { name: "Lihat 2 baris yang ditandai" })).toBeVisible();
  // Each is drawn when it comes into view.
  await page.locator("#portfolio").scrollIntoViewIfNeeded();
  await expect(marked).toHaveCount(2);
  await expect(chat.getByRole("link", { name: "Chatbot Optimization" })).toHaveAttribute("href", `#${await marked.nth(1).getAttribute("id")}`);

  const line = page.locator("#services li").first();
  const name = await line.getByRole("heading").textContent();
  await line.getByRole("link", { name: /^Tanya soal/ }).click();
  await expect(chat.locator("[data-question]")).toHaveCount(2);
  await expect(chat.locator("[data-question]").last()).toContainText(name!);

  // A new conversation has not named anything yet.
  await page.getByRole("button", { name: "Percakapan baru" }).click();
  await expect(marked).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the history opens as a dialog and closes with Escape", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Riwayat" }).click();
    const dialog = page.getByRole("dialog", { name: "Riwayat percakapan" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Riwayat" })).toBeFocused();
  });

  test("a new question is in view, wherever it was asked", async ({ page }) => {
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Pertanyaan Anda" });
    const answered = page.getByRole("button", { name: "Salin jawaban" });
    for (const [index, question] of ["Berapa harganya?", "Apa contohnya?", "Berapa lama?"].entries()) {
      await input.fill(question);
      await input.press("Enter");
      await expect(answered).toHaveCount(index + 1);
    }
    await page.locator("#services [id^='service-']").nth(1).getByRole("link", { name: /^Tanya soal/ }).click();
    const asked = page.locator("main [data-question]").last();
    await expect(page.locator("main [data-question]")).toHaveCount(4);
    await expect.poll(async () => (await asked.boundingBox())!.y).toBeLessThan(844 * 0.5);
    expect((await asked.boundingBox())!.y).toBeGreaterThanOrEqual(0);

    // Down at the lists a bar takes the place of the field, and leads back to it.
    await page.locator("#portfolio h2").scrollIntoViewIfNeeded();
    await page.locator('a[href="#question"]').click();
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport();
  });
});
