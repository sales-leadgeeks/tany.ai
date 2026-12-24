import { NextResponse, type NextRequest } from "next/server";

import { adminFetch } from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: { message: "file field is required" } }, { status: 400 });
  }

  const proxyForm = new FormData();
  proxyForm.append("file", file);

  try {
    const payload = await adminFetch("/api/admin/uploads", {
      method: "POST",
      body: proxyForm,
    });
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message, details: error.details } },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: { message: "gagal terhubung ke server upload" } }, { status: 502 });
  }
}
