import type { Messages } from "@/messages";

import type { Locale } from "./config";

/** A text, or its forms for one and several things. Indonesian needs only "other". */
type Leaf = string | { other: string; one?: string };

type Paths<T, Prefix extends string = ""> = {
  [Key in keyof T & string]: T[Key] extends Leaf ? `${Prefix}${Key}` : Paths<T[Key], `${Prefix}${Key}.`>;
}[keyof T & string];

/** Every message, e.g. "chat.send". A key that does not exist fails the type check. */
export type MessageKey = Paths<Messages>;

export type MessageValues = Record<string, string | number>;

export type Translate = (key: MessageKey, values?: MessageValues) => string;

/**
 * Returns the function that looks up texts. `{name}` in a text is replaced by the
 * value of that name; `count` also selects the singular or plural form.
 */
export function createTranslate(locale: Locale, messages: Partial<Messages>): Translate {
  const plurals = new Intl.PluralRules(locale);
  return (key, values = {}) => {
    const leaf = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
    let text: string | undefined;
    if (typeof leaf === "string") {
      text = leaf;
    } else if (leaf && typeof leaf === "object" && "other" in leaf) {
      const forms = leaf as { other: string; one?: string };
      text = plurals.select(Number(values.count)) === "one" ? (forms.one ?? forms.other) : forms.other;
    }
    if (text === undefined) {
      // Happens when a page does not pass a message group to its client components.
      if (process.env.NODE_ENV !== "production") throw new Error(`missing message "${key}" (${locale})`);
      return key;
    }
    return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
  };
}
