"use client";

import { useEffect } from "react";

import { Button } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";

type ErrorPageProps = { error: Error & { digest?: string }; retry: () => void };

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StandalonePage
      title="Halaman ini gagal dimuat"
      description={`Server sedang bermasalah. Coba lagi sebentar lagi.${error.digest ? ` Kode kesalahan: ${error.digest}` : ""}`}
      actions={<Button onClick={() => retry()}>Coba lagi</Button>}
    />
  );
}
