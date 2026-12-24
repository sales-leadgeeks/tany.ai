import type { Metadata } from "next";

import { ButtonLink } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";

export const metadata: Metadata = {
  title: "Akses ditolak · tany.ai",
  description: "Anda tidak memiliki hak akses untuk membuka halaman ini.",
  robots: { index: false },
};

export default function ForbiddenPage() {
  return (
    <StandalonePage
      code="403"
      title="Akses ditolak"
      description="Akun Anda tidak memiliki hak akses admin. Hubungi pengelola situs untuk mendapatkan izin, atau masuk dengan akun lain."
      actions={
        <>
          <ButtonLink href="/login">Masuk sebagai admin</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            Kembali ke beranda
          </ButtonLink>
        </>
      }
    />
  );
}
