import { ButtonLink } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";

export default function AdminNotFound() {
  return (
    <Card title="Data tidak ditemukan">
      <div className="space-y-4 text-sm text-muted-foreground">
        <p>Data ini mungkin sudah dihapus atau melewati masa simpan.</p>
        <ButtonLink href="/admin">Ke dasbor</ButtonLink>
      </div>
    </Card>
  );
}
