import type { Metadata } from "next";

import { ButtonLink } from "@/components/admin/ui/button";
import { StandalonePage } from "@/components/StandalonePage";

export const metadata: Metadata = {
  title: "Halaman tidak ditemukan · tany.ai",
  description: "Halaman yang Anda cari tidak ada atau sudah dipindahkan.",
};

export default function NotFound() {
  return (
    <StandalonePage
      code="404"
      title="Halaman tidak ditemukan"
      description="Halaman yang Anda cari tidak ada atau sudah dipindahkan. Periksa kembali alamatnya atau kembali ke beranda."
      actions={<ButtonLink href="/">Kembali ke beranda</ButtonLink>}
    />
  );
}
