"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import type { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { describeProviderFailure, EFFORT_LABELS, providerLabel, temperatureHint } from "@/lib/ai";
import { applyFieldErrors } from "@/lib/form-errors";
import { formatDateTime, formatDuration, formatNumber, formatUsd } from "@/lib/format";
import type { AIOverview, AIProviderInfo, AITestResult } from "@/lib/types/admin";
import { AI_MAX_TOKENS, aiSettingsSchema, type AISettingsFormInput, type AITestInput } from "@/lib/validators";

import { SaveBar } from "./SaveBar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field } from "./ui/field";
import { Input } from "./ui/input";
import { Select } from "./ui/select";
import { StatusMessage, STATUS_TONES, type Status } from "./ui/status-message";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { useUnsavedChanges } from "./useUnsavedChanges";

type AISettingsFormProps = {
  overview: AIOverview;
  save: (values: AISettingsFormInput) => Promise<ActionResult<AIOverview>>;
  resetToDefaults: () => Promise<ActionResult<AIOverview>>;
  test: (values: AITestInput) => Promise<ActionResult<AITestResult>>;
};

const FIELDS = [
  "chat.provider",
  "chat.model",
  "chat.fallbacks",
  "chat.temperature",
  "chat.maxTokens",
  "chat.effort",
  "embeddings.provider",
  "embeddings.model",
];

export function AISettingsForm({ overview: initial, save, resetToDefaults, test }: AISettingsFormProps) {
  const [overview, setOverview] = useState(initial);
  const [status, setStatus] = useState<Status>(null);
  const [saving, startSaving] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    getValues,
    trigger,
    setError,
    formState: { errors, isDirty },
  } = useForm<AISettingsFormInput, unknown, z.output<typeof aiSettingsSchema>>({
    resolver: zodResolver(aiSettingsSchema),
    defaultValues: overview.settings,
  });
  const chatProvider = useWatch({ control, name: "chat.provider" });
  const embeddingModel = useWatch({ control, name: "embeddings" });
  useUnsavedChanges(isDirty && !saving);

  const { providers } = overview;
  const backups = providers.filter(
    (provider) => provider.configured && provider.chatModel && provider.name !== chatProvider && provider.name !== "mock",
  );
  const embeddingChanged =
    embeddingModel.provider !== overview.settings.embeddings.provider || embeddingModel.model !== overview.settings.embeddings.model;

  const apply = (result: ActionResult<AIOverview>) => {
    if (result.success) {
      setOverview(result.data);
      reset(result.data.settings);
      setStatus({ type: "success", message: result.message ?? "Pengaturan AI tersimpan." });
    } else {
      setStatus({ type: "error", message: result.error });
      applyFieldErrors(setError, FIELDS, result.fieldErrors);
    }
  };

  const submit = () => {
    setStatus(null);
    // The action validates again, so it gets the values as entered.
    startSaving(async () => apply(await save(getValues())));
  };

  const restoreServerSettings = () => {
    if (!window.confirm("Hapus pengaturan ini dan pakai pengaturan dari server?")) return;
    setStatus(null);
    startSaving(async () => apply(await resetToDefaults()));
  };

  const defaultModel = (name: string, kind: "chatModel" | "embeddingModel") =>
    providers.find((provider) => provider.name === name)?.[kind] ?? "";

  // Each provider has its own models, and it cannot stand in for itself.
  const chooseChatProvider = (name: string) => {
    setValue("chat.model", defaultModel(name, "chatModel"), { shouldDirty: true, shouldValidate: true });
    setValue("chat.fallbacks", getValues("chat.fallbacks").filter((backup) => backup !== name), { shouldDirty: true });
  };

  const runTest = async (prompt: string): Promise<ActionResult<AITestResult> | null> => {
    if (!(await trigger("chat"))) return null;
    return test({ prompt, chat: getValues("chat") });
  };

  return (
    <form noValidate onSubmit={handleSubmit(submit)}>
      <StatusMessage status={status} className="mb-4" />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card
          title="Model untuk chat"
          description={
            overview.updatedAt
              ? `Disimpan ${formatDateTime(overview.updatedAt)}. Menggantikan pengaturan dari server.`
              : "Saat ini memakai pengaturan dari server."
          }
          actions={
            overview.updatedAt ? (
              <Button variant="secondary" size="sm" onClick={restoreServerSettings} disabled={saving}>
                Kembalikan ke bawaan
              </Button>
            ) : null
          }
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Penyedia" required error={errors.chat?.provider?.message}>
                <ProviderSelect
                  providers={providers.filter((provider) => provider.chatModel)}
                  {...register("chat.provider", { onChange: (event) => chooseChatProvider(event.target.value) })}
                />
              </Field>
              <Field label="Model" required error={errors.chat?.model?.message}>
                <Input spellCheck={false} autoComplete="off" {...register("chat.model")} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Batas token jawaban"
                required
                hint="Termasuk token untuk bernalar. Terlalu kecil membuat jawaban terpotong."
                error={errors.chat?.maxTokens?.message}
              >
                <Input type="number" inputMode="numeric" step={1} min={AI_MAX_TOKENS.min} max={AI_MAX_TOKENS.max} {...register("chat.maxTokens")} />
              </Field>
              <Field label="Temperature" hint={temperatureHint(chatProvider)} error={errors.chat?.temperature?.message}>
                <Input type="number" inputMode="decimal" step={0.1} min={0} max={2} placeholder="Bawaan model" {...register("chat.temperature")} />
              </Field>
            </div>
            <Field
              label="Penalaran"
              hint="Pilih bawaan untuk model yang tidak bisa bernalar. Model seperti itu menolak pilihan lain."
              error={errors.chat?.effort?.message}
            >
              <Select {...register("chat.effort")}>
                {Object.entries(EFFORT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>

            <fieldset className="space-y-3 border-t border-border pt-4">
              <legend className="float-left mb-1 w-full text-sm font-medium text-foreground">Cadangan kalau penyedia utama gagal</legend>
              {backups.length === 0 ? (
                <p className="clear-both text-sm text-muted-foreground">
                  Tidak ada penyedia lain yang terkonfigurasi. Kalau penyedia utama gagal, jawaban disusun dari basis pengetahuan.
                </p>
              ) : (
                <Controller
                  name="chat.fallbacks"
                  control={control}
                  render={({ field }) => (
                    <div className="clear-both space-y-3">
                      {backups.map((provider) => (
                        <Field key={provider.name} label={`${providerLabel(provider.name)} (${provider.chatModel})`} inline className="[&>div]:justify-between">
                          <Switch
                            checked={field.value.includes(provider.name)}
                            onChange={(event) =>
                              field.onChange(
                                // Keeps the order in which the server asks them.
                                backups
                                  .map(({ name }) => name)
                                  .filter((name) => (name === provider.name ? event.target.checked : field.value.includes(name))),
                              )
                            }
                          />
                        </Field>
                      ))}
                      <p className="text-xs text-muted-foreground">
                        Pertanyaan pengunjung bisa terkirim ke penyedia yang aktif di sini. Sebutkan di kebijakan privasi Anda.
                      </p>
                    </div>
                  )}
                />
              )}
              {errors.chat?.fallbacks ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {errors.chat.fallbacks.message}
                </p>
              ) : null}
            </fieldset>
          </div>
        </Card>

        <div className="space-y-6">
          <TestCard run={runTest} />
          <Card
            title="Model untuk personalisasi"
            description={
              overview.personalization
                ? "Mencari bagian basis pengetahuan yang paling dekat dengan pertanyaan."
                : "Belum dipakai, karena personalisasi sedang nonaktif di server."
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Penyedia embedding" required error={errors.embeddings?.provider?.message}>
                <ProviderSelect
                  providers={providers.filter((provider) => provider.embeddingModel)}
                  {...register("embeddings.provider", {
                    onChange: (event) =>
                      setValue("embeddings.model", defaultModel(event.target.value, "embeddingModel"), { shouldDirty: true, shouldValidate: true }),
                  })}
                />
              </Field>
              <Field label="Model embedding" required error={errors.embeddings?.model?.message}>
                <Input spellCheck={false} autoComplete="off" {...register("embeddings.model")} />
              </Field>
            </div>
            {embeddingChanged ? (
              <p className="mt-3 text-sm text-muted-foreground" role="note">
                Setelah menyimpan, perbarui data di halaman{" "}
                <Link href="/admin/personalization" className="font-medium text-primary underline underline-offset-4">
                  Personalisasi
                </Link>
                . Data dari model lama tidak bisa dipakai model baru.
              </p>
            ) : null}
          </Card>
          <ProviderStatus providers={providers} />
        </div>
      </div>
      <SaveBar dirty={isDirty} saving={saving} onDiscard={() => reset()} discardNeedsChanges />
    </form>
  );
}

function ProviderSelect({
  providers,
  ref,
  ...props
}: { providers: AIProviderInfo[]; ref?: React.Ref<HTMLSelectElement> } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Select ref={ref} {...props}>
      {providers.map((provider) => (
        <option key={provider.name} value={provider.name} disabled={!provider.configured}>
          {providerLabel(provider.name)}
          {provider.configured ? "" : " (belum dikonfigurasi)"}
        </option>
      ))}
    </Select>
  );
}

function TestCard({ run }: { run: (prompt: string) => Promise<ActionResult<AITestResult> | null> }) {
  const [prompt, setPrompt] = useState("Halo! Perkenalkan dirimu dalam satu kalimat.");
  const [result, setResult] = useState<ActionResult<AITestResult> | null>(null);
  const [testing, startTesting] = useTransition();

  const start = () => {
    setResult(null);
    startTesting(async () => {
      try {
        setResult(await run(prompt));
      } catch {
        setResult({ success: false, error: describeProviderFailure(null) });
      }
    });
  };

  return (
    <Card title="Uji coba" description="Memakai pengaturan di halaman ini, termasuk yang belum disimpan. Penyedia mengenakan biaya seperti biasa.">
      <div className="space-y-4">
        <Field label="Pertanyaan uji coba">
          <Textarea rows={2} maxLength={2000} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </Field>
        <Button variant="secondary" onClick={start} disabled={testing || prompt.trim() === ""}>
          {testing ? "Menunggu jawaban…" : "Kirim uji coba"}
        </Button>
        <div role="status" aria-live="polite" className="text-sm">
          {result && !result.success ? <p className={`rounded-md border px-3 py-2 ${STATUS_TONES.error}`}>{result.error}</p> : null}
          {result?.success ? <TestAnswer result={result.data} /> : null}
        </div>
      </div>
    </Card>
  );
}

function TestAnswer({ result }: { result: AITestResult }) {
  const facts = [
    `${providerLabel(result.provider)} · ${result.model}`,
    formatDuration(result.latencyMs),
    `${formatNumber(result.promptTokens + result.completionTokens + result.thoughtTokens)} token`,
    result.costUsd === null ? "biaya tidak diketahui" : `sekitar ${formatUsd(result.costUsd)}`,
  ];
  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted p-4 text-sm text-foreground">
      <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words" tabIndex={0} role="region" aria-label="Jawaban uji coba">
        {result.answer}
      </p>
      {result.finishReason === "length" ? <p className="font-medium">Jawaban terpotong. Naikkan batas token.</p> : null}
      <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
    </div>
  );
}

function ProviderStatus({ providers }: { providers: AIProviderInfo[] }) {
  return (
    <Card title="Penyedia di server" description="API key hanya bisa diisi lewat environment API, tidak lewat halaman ini.">
      <ul className="divide-y divide-border">
        {providers
          .filter((provider) => provider.setting)
          .map((provider) => (
            <li key={provider.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0">
              <div>
                <p className="font-medium text-foreground">{providerLabel(provider.name)}</p>
                <p className="break-all font-mono text-xs text-muted-foreground">{provider.setting}</p>
              </div>
              <Badge tone={provider.configured ? "success" : "info"}>{provider.configured ? "Terkonfigurasi" : "Belum diisi"}</Badge>
            </li>
          ))}
      </ul>
    </Card>
  );
}
