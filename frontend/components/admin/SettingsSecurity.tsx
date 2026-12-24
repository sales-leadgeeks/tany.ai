"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { applyFieldErrors } from "@/lib/form-errors";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/validators";

import { Button } from "./ui/button";
import { Card } from "./ui/card";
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
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: EMPTY });

  const save = (values: ChangePasswordValues) => {
    setStatus(null);
    startSaving(async () => {
      const result = await changePassword(values);
      if (result.success) {
        reset(EMPTY);
        setStatus({ type: "success", message: result.message ?? "Password diganti." });
      } else {
        setStatus({ type: "error", message: result.error });
        applyFieldErrors(setError, Object.keys(EMPTY), result.fieldErrors);
      }
    });
  };

  const endSessions = () => {
    if (!window.confirm("Keluar dari semua perangkat, termasuk yang ini?")) return;
    startEndingSessions(async () => {
      // On success the action redirects to the login page.
      const result = await logoutAll();
      if (result && !result.success) setSessionStatus({ type: "error", message: result.error });
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Ganti password" description="Semua perangkat lain otomatis keluar setelah password diganti.">
        <form noValidate onSubmit={handleSubmit(save)} className="space-y-4">
          {/* Tells password managers which account this belongs to. */}
          <input type="email" value={email} autoComplete="username" readOnly hidden />
          <Field label="Password saat ini" required error={errors.currentPassword?.message}>
            <PasswordInput autoComplete="current-password" {...register("currentPassword")} />
          </Field>
          <Field
            label="Password baru"
            required
            hint="Minimal 12 karakter. Beberapa kata acak lebih kuat dan lebih mudah diingat."
            error={errors.newPassword?.message}
          >
            <PasswordInput autoComplete="new-password" {...register("newPassword")} />
          </Field>
          <Field label="Ulangi password baru" required error={errors.confirmPassword?.message}>
            <PasswordInput autoComplete="new-password" {...register("confirmPassword")} />
          </Field>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan…" : "Ganti password"}
          </Button>
          <StatusMessage status={status} />
        </form>
      </Card>
      <Card
        title="Sesi"
        description="Pakai ini kalau perangkat Anda hilang atau Anda lupa keluar di komputer lain. Anda perlu masuk lagi di semua perangkat."
      >
        <div className="space-y-4">
          <Button variant="secondary" onClick={endSessions} disabled={endingSessions}>
            {endingSessions ? "Memproses…" : "Keluar dari semua perangkat"}
          </Button>
          <StatusMessage status={sessionStatus} />
        </div>
      </Card>
    </div>
  );
}
