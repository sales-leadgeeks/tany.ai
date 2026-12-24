"use server";

import { redirect } from "next/navigation";

import { describeError } from "@/lib/api-messages";
import { clearAccessTokenCookie, setAccessTokenCookie } from "@/lib/auth";
import { loginRequest } from "@/lib/auth-api";
import { applySetCookieHeaders } from "@/lib/auth-cookies";
import { issuesToFieldErrors } from "@/lib/form-errors";
import { getI18n } from "@/lib/i18n/server";
import { safeAdminPath } from "@/lib/safe-path";
import { loginSchema } from "@/lib/validators";

export type LoginState = {
  error: string;
  fieldErrors?: Record<string, string>;
  /** Goes back into the form, which React empties after every submission. */
  email: string;
} | null;

export async function loginAction(_previous: LoginState, form: FormData): Promise<LoginState> {
  const { t } = await getI18n();
  const text = (name: string) => String(form.get(name) ?? "");
  const email = text("email");
  const parsed = loginSchema(t).safeParse({ email, password: text("password") });
  if (!parsed.success) {
    return { error: t("errors.checkInput"), fieldErrors: issuesToFieldErrors(parsed.error.issues), email };
  }

  try {
    const response = await loginRequest(parsed.data.email, parsed.data.password);
    await applySetCookieHeaders(response.setCookies);
    await setAccessTokenCookie(response.data.accessToken);
  } catch (error) {
    await clearAccessTokenCookie();
    return { error: describeError(t, error, "errors.unreachable"), email };
  }
  redirect(safeAdminPath(text("next")));
}
