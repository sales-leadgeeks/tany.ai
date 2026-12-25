"use client";

import { useActionState } from "react";

import { Button } from "@/components/admin/ui/button";
import { Field } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { PasswordInput } from "@/components/admin/ui/password-input";
import { StatusMessage } from "@/components/admin/ui/status-message";
import { useI18n } from "@/lib/i18n/client";

import { loginAction } from "./actions";

export function LoginForm({ nextPath = "/admin" }: { nextPath?: string }) {
  const { t } = useI18n();
  // The form works before JavaScript has loaded, and without it.
  const [state, action, isPending] = useActionState(loginAction, null);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={nextPath} />
      <Field label={t("login.email")} error={errors.email}>
        <Input name="email" defaultValue={state?.email} type="email" autoComplete="username" />
      </Field>
      <Field label={t("login.password")} error={errors.password}>
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
      <StatusMessage status={state ? { type: "error", message: state.error } : null} />
      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? t("login.submitting") : t("login.submit")}
      </Button>
    </form>
  );
}
