"use server";

import { redirect } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import { clearAccessTokenCookie, getAccessToken, setAccessTokenCookie } from "@/lib/auth";
import { changePasswordRequest, logoutAllRequest } from "@/lib/auth-api";
import { applySetCookieHeaders } from "@/lib/auth-cookies";
import { runAction, runValidatedAction } from "@/lib/server-action";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/validators";

export async function changePasswordAction(values: ChangePasswordValues): Promise<ActionResult<null>> {
  const token = (await getAccessToken()) ?? "";
  return runValidatedAction(
    changePasswordSchema,
    values,
    "Periksa kembali data yang diisi.",
    async ({ currentPassword, newPassword }) => {
      const { data, setCookies } = await changePasswordRequest(token, currentPassword, newPassword);
      await applySetCookieHeaders(setCookies);
      await setAccessTokenCookie(data.accessToken);
      return null;
    },
    {
      fallback: "Password gagal diganti. Coba lagi sebentar lagi.",
      message: "Password diganti. Sesi di perangkat lain sudah diakhiri.",
    },
  );
}

export async function logoutAllAction(): Promise<ActionResult<null>> {
  const token = (await getAccessToken()) ?? "";
  const result = await runAction(
    async () => {
      const { setCookies } = await logoutAllRequest(token);
      await applySetCookieHeaders(setCookies);
      return null;
    },
    { fallback: "Sesi gagal diakhiri. Coba lagi sebentar lagi." },
  );
  if (!result.success) return result;
  await clearAccessTokenCookie();
  redirect("/login");
}
