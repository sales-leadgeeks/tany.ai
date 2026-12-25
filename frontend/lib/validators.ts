import { z } from "zod";

import type { Translate } from "./i18n/translator";

// Every schema is a function of the translator, so its messages are in the language
// of the page or request.

const optionalString = (schema: z.ZodString) =>
  z.union([schema, z.literal("")]).transform((value) => (value === "" ? "" : value));

/** A number of at least zero, or null when left empty. */
const optionalNumber = (message: string) =>
  z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((value) => {
      if (value === null || value === undefined || value === "") {
        return null;
      }
      if (typeof value === "number") {
        return value;
      }
      const parsed = Number(value);
      return parsed;
    })
    .refine(
      (value) =>
        value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0),
      message,
    );

/** A link that is safe to render: other schemes, such as javascript:, can run code. */
const webUrl = (t: Translate) =>
  z.string().url({ protocol: /^https?$/, error: t("errors.field.url") }).max(2048, t("errors.field.urlTooLong"));

const text = (t: Translate, min: number, max: number) =>
  z.string().trim().min(1, t("errors.field.required")).min(min, t("errors.field.minCharacters", { n: min })).max(max, t("errors.field.maxCharacters", { n: max }));

const optionalText = (t: Translate, max: number) => optionalString(z.string().max(max, t("errors.field.maxCharacters", { n: max })));

export const loginSchema = (t: Translate) =>
  z.object({
    email: z.string({ error: t("login.emailRequired") }).trim().min(1, t("login.emailRequired")).email(t("errors.field.email")),
    // No length rule: it would only tell a guesser what real passwords look like.
    password: z.string({ error: t("login.passwordRequired") }).min(1, t("login.passwordRequired")),
  });

export const profileSchema = (t: Translate) =>
  z.object({
    name: text(t, 2, 120),
    title: text(t, 2, 160),
    bio: optionalText(t, 2000),
    email: optionalString(z.string().email(t("errors.field.email"))),
    phone: optionalText(t, 64),
    location: optionalText(t, 160),
    avatar_url: optionalString(webUrl(t)),
  });

export const skillSchema = (t: Translate) => z.object({ name: text(t, 2, 80) });

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(:\d{1,5})?$/;

export const siteSchema = (t: Translate) =>
  z.object({
    name: text(t, 1, 120),
    domains: z
      .array(z.string().trim().toLowerCase())
      .transform((domains) => domains.filter(Boolean))
      .pipe(z.array(z.string().regex(DOMAIN, t("errors.field.domain"))).max(20, t("errors.field.maxItems", { n: 20 }))),
  });

export const newSiteSchema = (t: Translate) =>
  siteSchema(t)
    .extend({
      adminEmail: z.string().trim().min(1, t("errors.field.required")).email(t("errors.field.email")),
      adminPassword: z.string().min(12, t("errors.field.minCharacters", { n: 12 })),
    })
    .refine(({ domains }) => domains.length > 0, { path: ["domains"], message: t("errors.field.required") });

export const serviceSchema = (t: Translate) =>
  z
    .object({
      name: text(t, 2, 120),
      description: optionalText(t, 2000),
      price_min: optionalNumber(t("errors.field.price")),
      price_max: optionalNumber(t("errors.field.price")),
      currency: optionalString(z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, t("errors.field.currency"))),
      duration_label: optionalText(t, 80),
      is_active: z.boolean().optional().default(true),
    })
    .refine((data) => data.price_min === null || data.price_max === null || data.price_max >= data.price_min, {
      message: t("errors.field.priceOrder"),
      path: ["price_max"],
    });

export const projectSchema = (t: Translate) =>
  z.object({
    title: text(t, 2, 160),
    description: optionalText(t, 4000),
    tech_stack: z
      .array(optionalText(t, 32))
      .transform((items) => items.map((item) => item.trim()).filter((item) => item !== "")),
    image_url: optionalString(webUrl(t)),
    project_url: optionalString(webUrl(t)),
    category: optionalText(t, 80),
    duration_label: optionalText(t, 80),
    price_label: optionalText(t, 120),
    budget_label: optionalText(t, 120),
    is_featured: z.boolean().optional().default(false),
  });

export const leadSchema = (t: Translate) =>
  z.object({
    name: text(t, 2, 120),
    email: z
      .string()
      .trim()
      .min(1, t("errors.field.required"))
      .max(254, t("errors.field.maxCharacters", { n: 254 }))
      .email(t("errors.field.email")),
    message: text(t, 10, 4000),
  });

// The API has the final say on new passwords, e.g. about common words.
export const changePasswordSchema = (t: Translate) =>
  z
    .object({
      currentPassword: z.string().min(1, t("errors.field.required")),
      newPassword: z
        .string()
        .min(12, t("errors.field.minCharacters", { n: 12 }))
        .max(72, t("errors.field.maxCharacters", { n: 72 })),
      confirmPassword: z.string(),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: t("errors.field.passwordMismatch"),
      path: ["confirmPassword"],
    });

const aiModel = (t: Translate) =>
  z
    .string()
    .trim()
    .min(1, t("errors.field.required"))
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/, t("errors.field.modelName"));

export const AI_MAX_TOKENS = { min: 256, max: 32_768 };

export const aiChatSchema = (t: Translate) => {
  const tokens = t("errors.field.between", AI_MAX_TOKENS);
  const temperature = t("errors.field.temperature");
  return z.object({
    provider: z.string().min(1, t("errors.field.required")),
    model: aiModel(t),
    fallbacks: z.array(z.string()),
    temperature: optionalNumber(temperature).refine((value) => value === null || value <= 2, temperature),
    maxTokens: z.coerce.number(tokens).int(tokens).min(AI_MAX_TOKENS.min, tokens).max(AI_MAX_TOKENS.max, tokens),
    effort: z.enum(["", "none", "low", "medium", "high"]),
  });
};

export const aiSettingsSchema = (t: Translate) =>
  z.object({
    chat: aiChatSchema(t),
    embeddings: z.object({ provider: z.string().min(1, t("errors.field.required")), model: aiModel(t) }),
  });

export const aiTestSchema = (t: Translate) => z.object({ prompt: text(t, 1, 2000), chat: aiChatSchema(t) });

type Input<Schema extends (t: Translate) => z.ZodType> = z.input<ReturnType<Schema>>;
type Output<Schema extends (t: Translate) => z.ZodType> = z.output<ReturnType<Schema>>;

export type AISettingsFormInput = Input<typeof aiSettingsSchema>;
export type AISettingsFormValues = Output<typeof aiSettingsSchema>;
export type AITestInput = Input<typeof aiTestSchema>;
export type ChangePasswordValues = Output<typeof changePasswordSchema>;
export type LeadFormValues = Output<typeof leadSchema>;
export type ProfileFormValues = Output<typeof profileSchema>;
export type SkillFormValues = Output<typeof skillSchema>;
export type SiteFormValues = Output<typeof siteSchema>;
export type NewSiteFormValues = Output<typeof newSiteSchema>;
export type ServiceFormValues = Output<typeof serviceSchema>;
export type ServiceFormInput = Input<typeof serviceSchema>;
export type ProjectFormValues = Output<typeof projectSchema>;
export type ProjectFormInput = Input<typeof projectSchema>;
