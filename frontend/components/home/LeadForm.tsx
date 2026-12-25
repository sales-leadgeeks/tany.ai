"use client";

import { type FormEvent, useRef, useState } from "react";
import { clsx } from "clsx";

import { Button } from "@/components/admin/ui/button";
import { Field } from "@/components/admin/ui/field";
import { Input } from "@/components/admin/ui/input";
import { StatusMessage, type Status } from "@/components/admin/ui/status-message";
import { Textarea } from "@/components/admin/ui/textarea";
import { Lottie, prepareLottie } from "@/components/ui/Lottie";
import { apiFetch, isApiError } from "@/lib/api-client";
import { describeError, translateFieldErrors } from "@/lib/api-messages";
import { createFieldErrors } from "@/lib/action-result";
import { useI18n } from "@/lib/i18n/client";
import { useHydrated } from "@/lib/use-hydrated";

type FieldErrors = Record<string, string>;

const messageSent = () => import("@/assets/lottie/message-sent.json");

export function LeadForm() {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const hydrated = useHydrated();
  const [isSending, setIsSending] = useState(false);
  /** The confirmation lies over the form, which keeps its place. */
  const [isSent, setIsSent] = useState(false);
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
      const parsed = leadSchema(t).safeParse(values);
      if (!parsed.success) {
        showErrors(issuesToFieldErrors(parsed.error.issues));
        return;
      }
      setErrors({});
      prepareLottie(messageSent);
      // Sent from the browser, like the chat, so the API limits each visitor
      // instead of the web server.
      await apiFetch("/api/v1/leads", {
        method: "POST",
        body: { ...parsed.data, website: values.website },
      });
      form.reset();
      setIsSent(true);
    } catch (error) {
      const details = isApiError(error) ? createFieldErrors({ details: error.details }) : undefined;
      if (details) {
        showErrors(translateFieldErrors(t, details));
      }
      setStatus({
        type: "error",
        message: describeError(t, error, "site.contact.failed"),
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form ref={formRef} method="post" onSubmit={handleSubmit} noValidate className="relative">
      <div inert={isSent} className={clsx("space-y-5 transition-opacity duration-(--t-press)", isSent && "opacity-0")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("site.contact.name")} required error={errors.name}>
            <Input name="name" autoComplete="name" required maxLength={120} />
          </Field>
          <Field label={t("site.contact.email")} required error={errors.email}>
            <Input name="email" type="email" autoComplete="email" required maxLength={254} />
          </Field>
        </div>
        <Field label={t("site.contact.message")} required error={errors.message} hint={t("site.contact.messageHint")}>
          <Textarea name="message" rows={5} required maxLength={4000} />
        </Field>
        {/* Honeypot: people never see it, simple bots fill it in. */}
        <div aria-hidden="true" className="absolute -left-[9999px]">
          <label>
            Website
            <input name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        {/* Locked until the submit handler works; the browser would put the message into the address. */}
        <Button type="submit" variant="secondary" disabled={!hydrated} pending={isSending} className="w-full sm:w-auto">
          {isSending ? t("site.contact.sending") : t("site.contact.send")}
        </Button>
        <StatusMessage status={status} />
      </div>
      <div role="status" className={clsx("absolute inset-0 flex-col items-center justify-center gap-4 bg-sheet text-center", isSent ? "flex" : "hidden")}>
        {isSent ? (
          <>
            <Lottie source={messageSent} />
            <p className="max-w-[26em] text-lead text-balance">{t("site.contact.sent")}</p>
            <Button
              variant="secondary"
              autoFocus
              onClick={() => {
                setIsSent(false);
                // The field can take the focus once the form is no longer inert.
                requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[name="name"]')?.focus());
              }}
            >
              {t("site.contact.another")}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
