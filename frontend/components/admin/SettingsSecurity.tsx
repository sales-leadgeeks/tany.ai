"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { applyFieldErrors } from "@/lib/form-errors";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/validators";
import { useI18n } from "@/lib/i18n/client";

import { Form } from "@/components/ui/Form";
import { Button } from "./ui/button";
import { Section } from "./ui/section";
import { useConfirm } from "./ui/confirm";
import { Field } from "./ui/field";
import { PasswordInput } from "./ui/password-input";
import { StatusMessage, type Status } from "./ui/status-message";

type SettingsSecurityProps = {
  email: string;
  changePassword: (values: ChangePasswordValues) => Promise<ActionResult<null>>;
  logoutAll: () => Promise<ActionResult<null>>;
};

const EMPTY: ChangePasswordValues = { currentPassword: "", newPassword: "", confirmPassword: "" };

export function SettingsSecurity({ email, changePassword, logoutAll }: SettingsSecurityProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>(null);
  const [sessionStatus, setSessionStatus] = useState<Status>(null);
  const [saving, startSaving] = useTransition();
  const [endingSessions, startEndingSessions] = useTransition();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema(t)), defaultValues: EMPTY });

  const save = (values: ChangePasswordValues) => {
    setStatus(null);
    startSaving(async () => {
      const result = await changePassword(values);
      if (result.success) {
        reset(EMPTY);
        setStatus({ type: "success", message: result.message ?? t("admin.settings.password.changed") });
      } else {
        setStatus({ type: "error", message: result.error });
        applyFieldErrors(setError, Object.keys(EMPTY), result.fieldErrors);
      }
    });
  };

  const { confirm, dialog } = useConfirm();
  const endSessions = async () => {
    const yes = await confirm({
      title: t("admin.settings.sessions.confirm"),
      description: t("admin.settings.sessions.confirmHint"),
      action: t("admin.settings.sessions.end"),
      danger: true,
    });
    if (!yes) return;
    startEndingSessions(async () => {
      // On success the action redirects to the login page.
      const result = await logoutAll();
      if (result && !result.success) setSessionStatus({ type: "error", message: result.error });
    });
  };

  return (
    <>
      {dialog}
      <Section layout="side" title={t("admin.settings.password.title")} description={t("admin.settings.password.description")}>
        <Form onSubmit={handleSubmit(save)} className="max-w-[26rem] space-y-5">
          {/* Tells password managers which account this belongs to. */}
          <input type="email" value={email} autoComplete="username" readOnly hidden />
          <Field label={t("admin.settings.password.current")} required error={errors.currentPassword?.message}>
            <PasswordInput autoComplete="current-password" {...register("currentPassword")} />
          </Field>
          <Field
            label={t("admin.settings.password.new")}
            required
            hint={t("admin.settings.password.hint")}
            error={errors.newPassword?.message}
          >
            <PasswordInput autoComplete="new-password" {...register("newPassword")} />
          </Field>
          <Field label={t("admin.settings.password.repeat")} required error={errors.confirmPassword?.message}>
            <PasswordInput autoComplete="new-password" {...register("confirmPassword")} />
          </Field>
          <Button type="submit" pending={saving}>
            {saving ? t("admin.save.saving") : t("admin.settings.password.submit")}
          </Button>
          <StatusMessage status={status} />
        </Form>
      </Section>
      <Section
        layout="side"
        title={t("admin.settings.sessions.title")}
        description={t("admin.settings.sessions.description")}
      >
        <div className="space-y-4">
          <Button variant="secondary" onClick={endSessions} pending={endingSessions}>
            {endingSessions ? t("admin.settings.sessions.ending") : t("admin.settings.sessions.end")}
          </Button>
          <StatusMessage status={sessionStatus} />
        </div>
      </Section>
    </>
  );
}
