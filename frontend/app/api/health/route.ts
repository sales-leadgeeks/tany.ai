export const dynamic = "force-dynamic";

/** For load balancers and container health checks. The API has its own probes. */
export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
