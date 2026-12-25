import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminFetch, adminRequest } from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";

import { GET } from "./export/[kind]/route";
import { POST } from "./uploads/route";

vi.mock("@/lib/admin-client", () => ({ adminFetch: vi.fn(), adminRequest: vi.fn() }));
const request = vi.mocked(adminRequest);
const upload = vi.mocked(adminFetch);

beforeEach(() => void vi.clearAllMocks());

describe("exports", () => {
  const get = (kind: string, query = "") => GET(new NextRequest(`https://site.example/api/admin/export/${kind}${query}`), { params: Promise.resolve({ kind }) });

  it("pass the file on without keeping a copy", async () => {
    request.mockResolvedValue(new Response("name\nSari\n", { headers: { "content-disposition": 'attachment; filename="leads.csv"' } }));
    const response = await get("leads", "?q=a%26limit%3D1");
    expect(request.mock.calls[0][0]).toBe("/api/admin/leads/export?q=a%26limit%3D1");
    expect(await response.text()).toBe("name\nSari\n");
    expect(response.headers.get("content-disposition")).toContain("leads.csv");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("exist only for leads and chats", async () => {
    for (const kind of ["users", "toString", "../skills"]) expect((await get(kind)).status, kind).toBe(404);
    expect(request).not.toHaveBeenCalled();
  });

  it("explain a failure instead of saving it as a file", async () => {
    request.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const ended = await get("chats");
    expect([ended.status, ended.headers.get("content-disposition")]).toEqual([401, null]);
    expect(await ended.text()).toContain("Sesi berakhir");
    request.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await get("chats")).status).toBe(502);
  });
});

describe("uploads", () => {
  const post = (value: File | string | null) => {
    const formData = new FormData();
    if (value !== null) formData.append("file", value);
    formData.append("extra", "x");
    return POST({ formData: async () => formData } as unknown as NextRequest);
  };
  const file = new File(["x"], "a.png", { type: "image/png" });

  it("send the file and nothing else", async () => {
    upload.mockResolvedValue({ data: { url: "https://cdn.example/a.png" } });
    expect(await (await post(file)).json()).toEqual({ data: { url: "https://cdn.example/a.png" } });
    const [path, init] = upload.mock.calls[0];
    expect(path).toBe("/api/admin/uploads");
    expect([...(init?.body as FormData).keys()]).toEqual(["file"]);
  });

  it("need a file", async () => {
    expect((await post(null)).status).toBe(400);
    expect((await post("text")).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });

  it("pass on why the API refused", async () => {
    upload.mockRejectedValueOnce(new ApiError("file too large", 413, { message: "file too large", code: "TOO_LARGE" }));
    const refused = await post(file);
    expect([refused.status, await refused.json()]).toEqual([413, { error: { code: "TOO_LARGE", message: "file too large" } }]);
    upload.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await post(file)).status).toBe(502);
  });
});
