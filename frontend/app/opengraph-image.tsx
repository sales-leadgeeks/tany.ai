import { ImageResponse } from "next/og";
import { connection } from "next/server";

import { fetchKnowledgeBase, type KnowledgeProfile } from "@/lib/knowledge";

export const alt = "Kartu nama digital dengan asisten chat AI";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  // The profile can change at any time and the API is not reachable during a build.
  await connection();
  const profile: Partial<KnowledgeProfile> = await fetchKnowledgeBase().then(
    (base) => base.profile,
    () => ({}),
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 28,
          padding: 88,
          color: "#f1f5f9",
          backgroundColor: "#0d101c",
          backgroundImage: "radial-gradient(circle at 85% 10%, #3b3a8f, transparent 55%)",
        }}
      >
        <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.1 }}>{(profile.name || "tany.ai").slice(0, 60)}</div>
        {profile.title ? (
          <div style={{ fontSize: 40, color: "#a5b4fc" }}>{profile.title.slice(0, 90)}</div>
        ) : null}
        <div style={{ fontSize: 32, color: "#94a3b8" }}>Tanya layanan, harga, dan portofolio lewat chat</div>
      </div>
    ),
    size,
  );
}
