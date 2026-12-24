"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import type { ActionResult } from "@/lib/action-result";
import { initialsFromName } from "@/lib/format";
import { applyFieldErrors } from "@/lib/form-errors";
import type { Profile } from "@/lib/types/admin";
import { profileSchema, type ProfileFormValues } from "@/lib/validators";

import { ImageUploader } from "./ImageUploader";
import { SaveBar } from "./SaveBar";
import { Card } from "./ui/card";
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
  const [status, setStatus] = useState<Status>(null);
  const [saving, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({ resolver: zodResolver(profileSchema), defaultValues: toFormValues(profile) });
  const name = useWatch({ control, name: "name" });
  useUnsavedChanges(isDirty && !saving);

  const submit = (values: ProfileFormValues) => {
    startTransition(async () => {
      setStatus(null);
      const result = await onSubmit(values);
      if (result.success) {
        setStatus({ type: "success", message: result.message ?? "Profil tersimpan." });
        reset(values);
        return;
      }
      setStatus({ type: "error", message: result.error });
      applyFieldErrors(setError, Object.keys(values), result.fieldErrors);
    });
  };

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      <StatusMessage status={status} className="mb-4" />
      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(280px,340px)]">
        <Card>
          <div className="space-y-4">
            <Field label="Nama" required error={errors.name?.message}>
              <Input autoComplete="name" {...register("name")} />
            </Field>
            <Field label="Jabatan" required error={errors.title?.message}>
              <Input placeholder="Contoh: Desainer produk" {...register("title")} />
            </Field>
            <Field label="Bio" hint="Asisten AI memakai bio ini untuk memperkenalkan Anda." error={errors.bio?.message}>
              <Textarea {...register("bio")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" hint="Tampil di situs publik." error={errors.email?.message}>
                <Input type="email" autoComplete="email" {...register("email")} />
              </Field>
              <Field label="Telepon" hint="Dipakai untuk tombol WhatsApp." error={errors.phone?.message}>
                <Input type="tel" autoComplete="tel" placeholder="+62" {...register("phone")} />
              </Field>
            </div>
            <Field label="Lokasi" error={errors.location?.message}>
              <Input placeholder="Kota, Negara" {...register("location")} />
            </Field>
          </div>
        </Card>
        <Card>
          <Field label="Foto profil" error={errors.avatar_url?.message}>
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
                  round
                />
              )}
            />
          </Field>
        </Card>
      </div>
      <SaveBar dirty={isDirty} saving={saving} onDiscard={() => reset()} discardNeedsChanges />
    </form>
  );
}
