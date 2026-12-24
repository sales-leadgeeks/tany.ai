"use client";

import { useEffect } from "react";

import { Button, ButtonLink } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";

type ErrorPageProps = { error: Error & { digest?: string }; retry: () => void };

/** Keeps the menu usable when one admin page fails to load. */
export default function AdminError({ error, retry }: ErrorPageProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Card title="Halaman ini gagal dimuat">
      <div role="alert" className="space-y-4 text-sm text-muted-foreground">
        <p>Server mungkin sedang bermasalah atau sesi Anda sudah berakhir. Data yang sudah tersimpan tidak terpengaruh.</p>
        {error.digest ? <p>Kode kesalahan: {error.digest}</p> : null}
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => retry()}>Coba lagi</Button>
          <ButtonLink href="/admin" variant="secondary">
            Ke dasbor
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}
