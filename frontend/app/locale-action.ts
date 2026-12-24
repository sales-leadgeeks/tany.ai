"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";

const ONE_YEAR = 365 * 24 * 60 * 60;

/** Remembers the language for the login page and the admin panel. */
export async function setLocaleAction(form: FormData): Promise<void> {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set({
    name: LOCALE_COOKIE,
    value: locale,
    maxAge: ONE_YEAR,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_AUTH_COOKIE !== "true",
  });
  revalidatePath("/", "layout");
}
