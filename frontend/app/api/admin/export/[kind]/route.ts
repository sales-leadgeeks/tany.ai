import { NextResponse, type NextRequest } from "next/server";

import { adminRequest } from "@/lib/admin-client";
import { getI18n } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

const EXPORTS: Record<string, string> = {
  leads: "/api/admin/leads/export",
  chats: "/api/admin/chats/export",
};

/** Streams a CSV export from the API, adding the admin session on the server. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const path = EXPORTS[(await params).kind];
  if (!path) {
    return NextResponse.json({ error: { message: "unknown export" } }, { status: 404 });
  }

  const { t } = await getI18n();
  const query = request.nextUrl.searchParams.get("q");
  let upstream: Response;
  try {
    upstream = await adminRequest(query ? `${path}?q=${encodeURIComponent(query)}` : path, {
      headers: { Accept: "text/csv" },
    });
  } catch {
    return new NextResponse(t("admin.export.unreachable"), { status: 502 });
  }
  if (!upstream.ok) {
    return new NextResponse(
      upstream.status === 401 ? t("admin.export.ended") : t("admin.export.failed"),
      { status: upstream.status, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }
  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": upstream.headers.get("content-disposition") ?? "attachment",
      "Cache-Control": "no-store",
    },
  });
}
