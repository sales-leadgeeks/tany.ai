import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { MESSAGES } from "@/messages";
import { i18nFor } from "@/tests/helpers/render";

type Forms = Record<string, string>;

/** Every message with its forms; a plain text counts as the form "other". */
function flatten(node: unknown, prefix = ""): Map<string, Forms> {
  const result = new Map<string, Forms>();
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const name = prefix + key;
    if (typeof value === "string") result.set(name, { other: value });
    else if (typeof (value as Forms).other === "string") result.set(name, value as Forms);
    else flatten(value, `${name}.`).forEach((forms, inner) => result.set(inner, forms));
  }
  return result;
}

const id = flatten(MESSAGES.id);
const en = flatten(MESSAGES.en);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}|<\/?(\w+)>/g)].map((match) => match[0]).sort();

const root = path.resolve(__dirname, "../..");
const sources = ["app", "components", "lib"]
  .flatMap((directory) =>
    readdirSync(path.join(root, directory), { recursive: true, encoding: "utf8" }).map((file) => path.join(directory, file)),
  )
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, code: readFileSync(path.join(root, file), "utf8") }));

describe("messages", () => {
  it("exist in both languages", () => {
    expect([...en.keys()].sort()).toEqual([...id.keys()].sort());
  });

  it("use the same placeholders and tags in both languages", () => {
    for (const [key, forms] of id) {
      for (const text of Object.values(en.get(key) ?? {})) {
        expect(placeholders(text), key).toEqual(placeholders(forms.other));
      }
    }
  });

  it("are translated", () => {
    const same = [...id].filter(([key, forms]) => forms.other.includes(" ") && forms.other === en.get(key)?.other);
    // Texts that consist of values, names or words both languages share.
    expect(same.map(([key]) => key)).toEqual(["admin.table.edit", "content.list.item", "insights.usage.perModel"]);
  });

  it("are all used", () => {
    const code = sources.map((source) => source.code).join("\n");
    // `admin.nav.${id}.label` uses every message that fits the pattern.
    const dynamic = [...code.matchAll(/`((?:[\w.]|\$\{[^}]+\})+\.(?:[\w.]|\$\{[^}]+\})+)`/g)]
      .filter((match) => match[1].includes("${"))
      .map((match) => new RegExp(`^${match[1].replaceAll(".", "\\.").replace(/\$\{[^}]+\}/g, "\\w+")}$`));
    const unused = [...id.keys()].filter((key) => !code.includes(`"${key}"`) && !dynamic.some((pattern) => pattern.test(key)));
    expect(unused).toEqual([]);
  });

  it("hold every text of the interface", () => {
    // Words that hardly any Indonesian sentence can do without.
    const indonesian = /\b(yang|untuk|dengan|belum|gagal|hapus|simpan|tidak|semua|sudah|dari|Anda)\b/;
    const found = sources
      // Replaces the document when the layout fails, so it cannot load messages.
      .filter(({ file }) => file !== "app/global-error.tsx")
      .flatMap(({ file, code }) =>
        code
          .split("\n")
          .filter((line) => indonesian.test(line) && !/^\s*(\/\/|\/?\*)/.test(line))
          .map((line) => `${file}: ${line.trim()}`),
      );
    expect(found).toEqual([]);
  });
});

describe("translate", () => {
  it("fills in values and picks the right form", () => {
    expect(i18nFor("en").t("admin.chats.questions", { count: 1 })).toBe("1 question");
    expect(i18nFor("en").t("admin.chats.questions", { count: 3 })).toBe("3 questions");
    expect(i18nFor("id").t("admin.chats.questions", { count: 1 })).toBe("1 pertanyaan");
    expect(i18nFor("id").t("admin.pages.label", { items: "lead" })).toBe("Halaman lead");
  });

  it("never treats a value as a placeholder", () => {
    expect(i18nFor("id").t("chat.confirmDelete", { title: "{count} $& $1" })).toContain('"{count} $& $1"');
  });

  it("fails loudly when a page did not pass a message group", async () => {
    const { createI18n } = await import(".");
    expect(() => createI18n("id", { common: MESSAGES.id.common }).t("chat.new")).toThrow('missing message "chat.new"');
  });
});
