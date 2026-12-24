"use server";

import type { ActionResult } from "@/lib/action-result";
import { describeError } from "@/lib/api-messages";
import { clearAccessTokenCookie, setAccessTokenCookie } from "@/lib/auth";
import { loginRequest } from "@/lib/auth-api";
import { applySetCookieHeaders } from "@/lib/auth-cookies";
import { issuesToFieldErrors } from "@/lib/form-errors";
import { getI18n } from "@/lib/i18n/server";
import { loginSchema } from "@/lib/validators";

export async function loginAction(formData: FormData): Promise<ActionResult<null>> {
  const { t } = await getI18n();
  const parsed = loginSchema(t).safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) {
    return {
      success: false,
      error: t("errors.checkInput"),
      fieldErrors: issuesToFieldErrors(parsed.error.issues),
    };
  }

  try {
    const response = await loginRequest(parsed.data.email, parsed.data.password);
    await applySetCookieHeaders(response.setCookies);
    await setAccessTokenCookie(response.data.accessToken);
    return { success: true, data: null };
  } catch (error) {
    await clearAccessTokenCookie();
    return { success: false, error: describeError(t, error, "errors.unreachable") };
  }
}
