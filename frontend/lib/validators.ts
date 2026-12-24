import { z } from "zod";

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
const webUrl = (message: string) =>
  z.string().url({ protocol: /^https?$/, error: message }).max(2048, "URL terlalu panjang");

export const loginSchema = z.object({
  email: z.string({ error: "Email wajib diisi" }).trim().min(1, "Email wajib diisi").email("Email tidak valid"),
  // No length rule: it would only tell a guesser what real passwords look like.
  password: z.string({ error: "Password wajib diisi" }).min(1, "Password wajib diisi"),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120, "Nama maksimal 120 karakter"),
  title: z.string().trim().min(2, "Jabatan minimal 2 karakter").max(160, "Jabatan maksimal 160 karakter"),
  bio: optionalString(z.string().max(2000, "Bio maksimal 2000 karakter")),
  email: optionalString(z.string().email("Format email tidak valid")),
  phone: optionalString(z.string().max(64, "Telepon maksimal 64 karakter")),
  location: optionalString(z.string().max(160, "Lokasi maksimal 160 karakter")),
  avatar_url: optionalString(webUrl("URL avatar tidak valid")),
});

export const skillSchema = z.object({
  name: z.string().trim().min(2, "Nama keahlian minimal 2 karakter").max(80, "Nama keahlian maksimal 80 karakter"),
});

export const serviceSchema = z
  .object({
    name: z.string().trim().min(2, "Nama layanan minimal 2 karakter").max(120, "Nama layanan maksimal 120 karakter"),
    description: optionalString(z.string().max(2000, "Deskripsi maksimal 2000 karakter")),
    price_min: optionalNumber("Harga minimal tidak valid"),
    price_max: optionalNumber("Harga maksimal tidak valid"),
    currency: optionalString(z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Gunakan kode tiga huruf, misalnya IDR")),
    duration_label: optionalString(z.string().max(80, "Durasi maksimal 80 karakter")),
    is_active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => {
      if (data.price_min !== null && data.price_max !== null) {
        return data.price_max >= data.price_min;
      }
      return true;
    },
    { message: "Harga maksimal harus >= harga minimal", path: ["price_max"] },
  );

export const projectSchema = z.object({
  title: z.string().trim().min(2, "Judul minimal 2 karakter").max(160, "Judul maksimal 160 karakter"),
  description: optionalString(z.string().max(4000, "Deskripsi maksimal 4000 karakter")),
  tech_stack: z
    .array(optionalString(z.string().max(32, "Teknologi maksimal 32 karakter")))
    .transform((items) => items.map((item) => item.trim()).filter((item) => item !== "")),
  image_url: optionalString(webUrl("URL gambar tidak valid")),
  project_url: optionalString(webUrl("URL proyek tidak valid")),
  category: optionalString(z.string().max(80, "Kategori maksimal 80 karakter")),
  duration_label: optionalString(z.string().max(80, "Durasi maksimal 80 karakter")),
  price_label: optionalString(z.string().max(120, "Label harga maksimal 120 karakter")),
  budget_label: optionalString(z.string().max(120, "Label anggaran maksimal 120 karakter")),
  is_featured: z.boolean().optional().default(false),
});

export const leadSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120, "Nama maksimal 120 karakter"),
  email: z.string().trim().min(1, "Email wajib diisi").max(254, "Email terlalu panjang").email("Format email tidak valid"),
  message: z.string().trim().min(10, "Pesan minimal 10 karakter").max(4000, "Pesan maksimal 4000 karakter"),
});

// The API has the final say on new passwords, e.g. about common words.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Password saat ini wajib diisi"),
    newPassword: z.string().min(12, "Minimal 12 karakter").max(72, "Maksimal 72 karakter"),
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: "Tidak sama dengan password baru",
    path: ["confirmPassword"],
  });

const aiModel = z
  .string()
  .trim()
  .min(1, "Model wajib diisi")
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/, "Nama model tidak valid");

export const AI_MAX_TOKENS = { min: 256, max: 32_768 };
const maxTokensMessage = `Isi angka ${AI_MAX_TOKENS.min}–${AI_MAX_TOKENS.max}`;

export const aiChatSchema = z.object({
  provider: z.string().min(1, "Pilih penyedia"),
  model: aiModel,
  fallbacks: z.array(z.string()),
  temperature: optionalNumber("Isi angka 0–2, atau kosongkan").refine((value) => value === null || value <= 2, "Isi angka 0–2, atau kosongkan"),
  maxTokens: z.coerce
    .number(maxTokensMessage)
    .int(maxTokensMessage)
    .min(AI_MAX_TOKENS.min, maxTokensMessage)
    .max(AI_MAX_TOKENS.max, maxTokensMessage),
  effort: z.enum(["", "none", "low", "medium", "high"]),
});

export const aiSettingsSchema = z.object({
  chat: aiChatSchema,
  embeddings: z.object({ provider: z.string().min(1, "Pilih penyedia"), model: aiModel }),
});

export const aiTestSchema = z.object({
  prompt: z.string().trim().min(1, "Pertanyaan wajib diisi").max(2000, "Maksimal 2000 karakter"),
  chat: aiChatSchema,
});

export type AISettingsFormInput = z.input<typeof aiSettingsSchema>;
export type AITestInput = z.input<typeof aiTestSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
export type LeadFormValues = z.infer<typeof leadSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type ProfileFormValues = z.infer<typeof profileSchema>;
export type SkillFormValues = z.infer<typeof skillSchema>;
export type ServiceFormValues = z.infer<typeof serviceSchema>;
export type ServiceFormInput = z.input<typeof serviceSchema>;
export type ProjectFormValues = z.infer<typeof projectSchema>;
export type ProjectFormInput = z.input<typeof projectSchema>;
