"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { initialsFromName } from "@/lib/format";
import { applyFieldErrors } from "@/lib/form-errors";
import type { Profile } from "@/lib/types/admin";
import { profileSchema, type ProfileFormValues } from "@/lib/validators";
import { useI18n } from "@/lib/i18n/client";

import { Form } from "@/components/ui/Form";
import { ImageUploader } from "./ImageUploader";
import { SaveBar } from "./SaveBar";
import { Step, Steps } from "./ui/steps";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { StatusMessage, type Status } from "./ui/status-message";
import { Textarea } from "./ui/textarea";
import { useUnsavedChanges } from "./useUnsavedChanges";

type ProfileFormProps = {
  profile: Profile | null;
  onSubmit: (values: ProfileFormValues) => Promise<ActionResult<Profile>>;
};

function toFormValues(profile: Profile | null): ProfileFormValues {
  return {
    name: profile?.name ?? "",
    title: profile?.title ?? "",
    bio: profile?.bio ?? "",
    email: profile?.email ?? "",
    phone: profile?.phone ?? "",
    location: profile?.location ?? "",
    avatar_url: profile?.avatar_url ?? "",
  };
}

export function ProfileForm({ profile, onSubmit }: ProfileFormProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>(null);
  const [saving, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({ resolver: zodResolver(profileSchema(t)), defaultValues: toFormValues(profile) });
  const [name, title, email, phone] = useWatch({ control, name: ["name", "title", "email", "phone"] });
  const leave = useUnsavedChanges(isDirty && !saving);

  const submit = (values: ProfileFormValues) => {
    startTransition(async () => {
      setStatus(null);
      const result = await onSubmit(values);
      if (result.success) {
        setStatus({ type: "success", message: result.message ?? t("content.profile.saved") });
        reset(values);
        return;
      }
      setStatus({ type: "error", message: result.error });
      applyFieldErrors(setError, Object.keys(values), result.fieldErrors);
    });
  };

  return (
    <Form onSubmit={handleSubmit(submit)}>
      <StatusMessage status={status} className="mb-4" />
      {leave.dialog}
      <Steps>
        <Step heading="h2" title={t("content.profile.about")} done={Boolean(name?.trim() && title?.trim())}>
          <div className="max-w-[40rem] space-y-5">
            <Field label={t("content.profile.name")} required error={errors.name?.message}>
              <Input autoComplete="name" {...register("name")} />
            </Field>
            <Field label={t("content.profile.jobTitle")} required error={errors.title?.message}>
              <Input placeholder={t("content.profile.jobTitleExample")} {...register("title")} />
            </Field>
            <Field label={t("content.profile.bio")} hint={t("content.profile.bioHint")} error={errors.bio?.message}>
              <Textarea {...register("bio")} />
            </Field>
            <Field label={t("content.profile.location")} error={errors.location?.message}>
              <Input placeholder={t("content.profile.locationExample")} {...register("location")} />
            </Field>
            <Field label={t("content.profile.photo")} error={errors.avatar_url?.message}>
              <Controller
                name="avatar_url"
                control={control}
                render={({ field }) => (
                  <ImageUploader
                    value={field.value ?? ""}
                    onChange={(url) => field.onChange(url)}
                    onBlur={field.onBlur}
                    disabled={saving}
                    fallback={initialsFromName(name ?? "")}
                    portrait
                  />
                )}
              />
            </Field>
          </div>
        </Step>
        <Step heading="h2" title={t("content.profile.contact")} description={t("content.profile.contactHint")} done={Boolean(email?.trim() || phone?.trim())}>
          <div className="grid max-w-[40rem] gap-5 sm:grid-cols-2">
            <Field label={t("content.profile.email")} hint={t("content.profile.emailHint")} error={errors.email?.message}>
              <Input type="email" autoComplete="email" {...register("email")} />
            </Field>
            <Field label={t("content.profile.phone")} hint={t("content.profile.phoneHint")} error={errors.phone?.message}>
              <Input type="tel" autoComplete="tel" placeholder="+62" {...register("phone")} />
            </Field>
          </div>
        </Step>
      </Steps>
      <SaveBar dirty={isDirty} saving={saving} onDiscard={() => reset()} discardNeedsChanges />
    </Form>
  );
}
