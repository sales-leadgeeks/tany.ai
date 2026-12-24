"use client";

import { type FormEvent, useRef, useState } from "react";

import { Button } from "@/components/admin/ui/button";
import { Field } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { StatusMessage, type Status } from "@/components/admin/ui/status-message";
import { Textarea } from "@/components/admin/ui/textarea";
import { apiFetch, isApiError } from "@/lib/api-client";
import { describeError, translateFieldMessage } from "@/lib/api-messages";
import { createFieldErrors } from "@/lib/action-result";

type FieldErrors = Record<string, string>;

export function LeadForm() {
  const [status, setStatus] = useState<Status>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSending, setIsSending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const showErrors = (next: FieldErrors) => {
    setErrors(next);
    const first = Object.keys(next)[0];
    formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setIsSending(true);
    setStatus(null);
    try {
      // Loaded on the first submit: most visitors never need the validation library.
      const [{ leadSchema }, { issuesToFieldErrors }] = await Promise.all([
        import("@/lib/validators"),
        import("@/lib/form-errors"),
      ]);
      const parsed = leadSchema.safeParse(values);
      if (!parsed.success) {
        showErrors(issuesToFieldErrors(parsed.error.issues));
        return;
      }
      setErrors({});
      // Sent from the browser, like the chat, so the API limits each visitor
      // instead of the web server.
      await apiFetch("/api/v1/leads", {
        method: "POST",
        body: { ...parsed.data, website: values.website },
        withAuth: false,
      });
      form.reset();
      setStatus({ type: "success", message: "Terima kasih! Pesan Anda sudah kami terima dan akan segera dibalas." });
    } catch (error) {
      const details = isApiError(error) ? createFieldErrors({ details: error.details }) : undefined;
      if (details) {
        showErrors(
          Object.fromEntries(Object.entries(details).map(([field, text]) => [field, translateFieldMessage(text)])),
        );
      }
      setStatus({
        type: "error",
        message: describeError(error, "Pesan gagal terkirim. Periksa koneksi Anda, lalu coba lagi."),
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama" required error={errors.name}>
          <Input name="name" autoComplete="name" required maxLength={120} />
        </Field>
        <Field label="Email" required error={errors.email}>
          <Input name="email" type="email" autoComplete="email" required maxLength={254} />
        </Field>
      </div>
      <Field label="Pesan" required error={errors.message} hint="Ceritakan kebutuhan, target waktu, dan kisaran anggaran Anda.">
        <Textarea name="message" rows={5} required maxLength={4000} />
      </Field>
      {/* Honeypot: people never see it, simple bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <Button type="submit" disabled={isSending} className="w-full sm:w-auto">
        {isSending ? "Mengirim…" : "Kirim pesan"}
      </Button>
      <StatusMessage status={status} />
    </form>
  );
}
