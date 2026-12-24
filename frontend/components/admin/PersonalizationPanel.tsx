"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { ActionResult } from "@/lib/action-result";
import type { BackgroundJob, Job } from "@/lib/admin-api";
import { providerLabel } from "@/lib/ai";
import { translateApiMessage } from "@/lib/api-messages";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { PersonalizationSummary } from "@/lib/types/admin";

import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field } from "./ui/field";
import { StatusMessage, STATUS_TONES, type Status } from "./ui/status-message";
import { useJobPolling, type JobOutcome } from "./useJobPolling";

export type PersonalizationPanelProps = {
  summary: PersonalizationSummary;
  updateWeight: (weight: number) => Promise<ActionResult<number>>;
  reindex: () => Promise<ActionResult<BackgroundJob>>;
  reset: () => Promise<ActionResult<null>>;
  getJobStatus: (id: string) => Promise<ActionResult<Job | null>>;
};

const toPercent = (value: number) => Math.round((value ?? 0) * 100);

function describeOutcome(outcome: JobOutcome): Status {
  switch (outcome.kind) {
    case "succeeded":
      return { type: "success", message: "Data gaya bicara sudah diperbarui." };
    case "failed":
      return { type: "error", message: `Pembaruan gagal: ${outcome.error ? translateApiMessage(outcome.error) : "penyebab tidak diketahui"}` };
    case "timeout":
      return { type: "info", message: "Pembaruan masih berjalan. Muat ulang halaman ini beberapa saat lagi." };
    case "gone":
      return { type: "info", message: "Status pembaruan tidak tersedia lagi. Muat ulang untuk melihat hasil." };
    case "unknown":
      return { type: "error", message: outcome.error ?? "Gagal memeriksa status pembaruan." };
  }
}

export function PersonalizationPanel({ summary, updateWeight, reindex, reset, getJobStatus }: PersonalizationPanelProps) {
  const router = useRouter();
  const [savedPercent, setSavedPercent] = useState(toPercent(summary.weight));
  const [draftPercent, setDraftPercent] = useState(savedPercent);
  const [status, setStatus] = useState<Status>(null);
  const [isPending, startTransition] = useTransition();
  const { polling, follow } = useJobPolling(getJobStatus, (outcome) => {
    setStatus(describeOutcome(outcome));
    router.refresh();
  });
  const disabled = !summary.enabled;
  const busy = isPending || polling;

  const handleSaveWeight = () => {
    startTransition(async () => {
      const result = await updateWeight(draftPercent / 100);
      if (result.success) {
        const next = toPercent(result.data);
        setSavedPercent(next);
        setDraftPercent(next);
        setStatus({ type: "success", message: "Bobot personalisasi tersimpan." });
      } else {
        setDraftPercent(savedPercent);
        setStatus({ type: "error", message: result.error });
      }
    });
  };

  const handleReindex = () => {
    startTransition(async () => {
      const result = await reindex();
      if (!result.success) {
        setStatus({ type: "error", message: result.error });
        return;
      }
      setStatus({ type: "info", message: "Data gaya bicara sedang diperbarui…" });
      follow(result.data.jobId);
    });
  };

  const handleReset = () => {
    if (!window.confirm("Hapus semua data gaya bicara? Asisten AI memakai gaya umum sampai data diperbarui lagi.")) return;
    startTransition(async () => {
      const result = await reset();
      setStatus(
        result.success ? { type: "success", message: "Data gaya bicara dihapus." } : { type: "error", message: result.error },
      );
    });
  };

  return (
    <div className="space-y-6">
      <StatusMessage status={status} />
      {disabled ? (
        <div role="note" className={`space-y-2 rounded-2xl border p-4 text-sm ${STATUS_TONES.warning}`}>
          <p className="font-semibold">Personalisasi sedang nonaktif.</p>
          <p>
            Untuk mengaktifkannya, set <code className="font-mono">ENABLE_PERSONALIZATION=true</code> dan API key penyedia
            embedding di environment API, lalu restart API.
          </p>
        </div>
      ) : null}

      {summary.needsReindex && !polling ? (
        <div role="note" className={`space-y-2 rounded-2xl border p-4 text-sm ${STATUS_TONES.warning}`}>
          <p className="font-semibold">Data gaya bicara perlu diperbarui.</p>
          <p>Model embedding yang dipilih belum memproses basis pengetahuan, jadi jawaban belum dipersonalisasi.</p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Bobot gaya bicara">
          <Field label="Bobot personalisasi" hint="0% memakai gaya umum. 100% meniru gaya di profil dan tulisan Anda sekuat mungkin.">
            <WeightSlider value={draftPercent} onChange={setDraftPercent} disabled={disabled || busy} />
          </Field>
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>Nilai tersimpan: {savedPercent}%</span>
            <Button onClick={handleSaveWeight} disabled={disabled || busy || draftPercent === savedPercent}>
              Simpan
            </Button>
          </div>
        </Card>

        <Card
          title="Data gaya bicara"
          description="Disusun dari profil, layanan, proyek, dan artikel. Perbarui setelah isinya banyak berubah."
          actions={<Badge tone={summary.enabled ? "success" : "warning"}>{summary.enabled ? "Aktif" : "Nonaktif"}</Badge>}
        >
          <dl className="space-y-2 text-sm">
            <Row label="Jumlah potongan data" value={formatNumber(summary.count)} />
            <Row label="Terakhir diperbarui" value={formatDateTime(summary.lastReindexedAt, "Belum pernah")} />
            <Row label="Terakhir dihapus" value={formatDateTime(summary.lastResetAt, "Belum pernah")} />
            <Row label="Penyedia embedding" value={summary.provider ? providerLabel(summary.provider) : "–"} />
            <Row label="Model embedding" value={summary.model || "–"} />
          </dl>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={handleReindex} disabled={disabled || busy}>
              {polling ? "Memperbarui…" : "Perbarui data"}
            </Button>
            <Button variant="danger" onClick={handleReset} disabled={disabled || busy}>
              Hapus data
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

type WeightSliderProps = { value: number; onChange: (value: number) => void; disabled: boolean };

function WeightSlider({ value, onChange, disabled }: WeightSliderProps) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="Bobot personalisasi"
        aria-valuetext={`${value} persen`}
        disabled={disabled}
        className="h-11 flex-1 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <output className="w-12 text-right text-sm font-semibold text-foreground">{value}%</output>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}
