import {
  BarChart3,
  Bot,
  Brain,
  BriefcaseBusiness,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  MessagesSquare,
  Plug,
  Settings,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = {
  href: string;
  /** Used in the menu, as the page heading and in the browser tab. */
  label: string;
  /** One line under the page heading. */
  description: string;
  icon: LucideIcon;
};

/** Single source for the admin menu, page headings and page titles. */
export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", label: "Dasbor", description: "Ringkasan data yang dipakai asisten AI Anda.", icon: LayoutDashboard },
  { href: "/admin/profile", label: "Profil", description: "Informasi publik dan kontak yang dilihat pengunjung.", icon: UserRound },
  { href: "/admin/skills", label: "Keahlian", description: "Urutkan dari yang paling penting. Asisten AI memakai urutan ini.", icon: Sparkles },
  { href: "/admin/services", label: "Layanan", description: "Kelola layanan, harga, dan durasi. Hanya layanan aktif yang tampil ke publik.", icon: BriefcaseBusiness },
  { href: "/admin/projects", label: "Proyek", description: "Portofolio yang tampil di situs dan dipakai asisten AI.", icon: FolderKanban },
  { href: "/admin/leads", label: "Lead", description: "Pesan dari pengunjung yang ingin dihubungi.", icon: Inbox },
  { href: "/admin/chats", label: "Percakapan", description: "Apa yang ditanyakan pengunjung dan jawaban asisten AI.", icon: MessagesSquare },
  { href: "/admin/integrations", label: "Integrasi", description: "Sinkronkan proyek dan artikel dari situs lain ke jawaban asisten AI.", icon: Plug },
  { href: "/admin/ai", label: "Pengaturan AI", description: "Pilih model yang menjawab pengunjung, atur batasnya, dan uji coba.", icon: Bot },
  { href: "/admin/personalization", label: "Personalisasi", description: "Atur seberapa kuat gaya bicara Anda dipakai dalam jawaban.", icon: Brain },
  { href: "/admin/analytics", label: "Analitik", description: "Volume chat, waktu respons, konversi, dan biaya AI.", icon: BarChart3 },
  { href: "/admin/settings", label: "Pengaturan", description: "Password, sesi, dan tampilan.", icon: Settings },
];

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin") {
    return pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function findNavItem(pathname: string): AdminNavItem {
  return ADMIN_NAV_ITEMS.find((item) => isNavItemActive(pathname, item.href)) ?? ADMIN_NAV_ITEMS[0];
}

/** Page metadata for an admin route, e.g. `export const metadata = adminMetadata("/admin/skills")`. */
export function adminMetadata(href: string) {
  const item = findNavItem(href);
  return { title: `${item.label} · Admin tany.ai`, description: item.description };
}
