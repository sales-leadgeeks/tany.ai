import type { Metadata } from "next";
import Link from "next/link";

import { LogoMark } from "@/components/LogoMark";
import { safeAdminPath } from "@/lib/safe-path";

import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Masuk · Admin tany.ai",
  description: "Masuk ke panel admin tany.ai.",
  robots: { index: false },
};

type LoginPageProps = { searchParams: Promise<{ next?: string | string[]; ended?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next, ended } = await searchParams;
  const requested = Array.isArray(next) ? next[0] : next;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-100">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <LogoMark className="h-10 w-10" />
          <div>
            <h1 className="text-xl font-semibold text-white">Masuk ke panel admin</h1>
            <p className="mt-2 text-sm text-slate-300">
              Kelola profil, layanan, proyek, dan data yang dipakai asisten AI.
            </p>
          </div>
        </div>

        <div className="space-y-6 rounded-3xl border border-white/10 bg-slate-900 p-8 shadow-xl shadow-black/40">
          {requested ? (
            <p role="status" className="rounded-md border border-indigo-400/40 bg-indigo-950 px-3 py-2 text-sm text-indigo-100">
              {ended ? "Sesi Anda sudah berakhir. Silakan masuk lagi." : "Silakan masuk dulu untuk membuka halaman itu."}
            </p>
          ) : null}
          <LoginForm nextPath={safeAdminPath(requested)} />
        </div>

        <p className="text-center text-sm text-slate-300">
          <Link href="/" className="font-medium text-indigo-200 underline underline-offset-2">
            Kembali ke situs publik
          </Link>
        </p>
      </div>
    </main>
  );
}
