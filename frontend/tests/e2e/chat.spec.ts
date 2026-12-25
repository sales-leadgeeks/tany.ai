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
  await expect(page.getByRole("region", { name: "Isi percakapan" }).getByText("Asisten sedang mengetik…")).toBeVisible();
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
  await expect(page.getByText(/terjadi kendala/i)).toBeVisible();

  await mockState({ chatMode: "ok" });
  await page.getByRole("button", { name: "Coba lagi" }).click();
  const chat = page.getByRole("region", { name: "Isi percakapan" });
  await expect(chat.getByText("Layanan aktif")).toBeVisible();
  await expect(chat.getByText("Harga layanan?", { exact: true })).toHaveCount(1);
  await expect(page.getByText(/terjadi kendala/i)).toHaveCount(0);
  // The browser logs the failed request itself.
  consoleErrors.splice(0);
});

test("conversations are restored, private to the visitor and can be deleted", async ({ page, browser }) => {
  page.on("dialog", (dialog) => dialog.accept());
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
});
