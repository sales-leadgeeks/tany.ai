import type { NextConfig } from "next";

function configuredImageHosts(): string[] {
  const rawHosts = [
    process.env.AVATAR_ALLOWED_HOSTS,
    process.env.NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS,
  ]
    .filter(Boolean)
    .flatMap((value) => value!.split(","));
  const rawURLs = [
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLIC_URL,
    process.env.S3_PUBLIC_BASE_URL,
    process.env.S3_BUCKET && process.env.S3_REGION
      ? `https://${process.env.S3_BUCKET}.s3.${process.env.S3_REGION}.amazonaws.com`
      : undefined,
  ].filter(Boolean) as string[];
  const hosts = [...rawHosts, ...rawURLs]
    .map((value) => {
      try {
        const normalized = value.trim();
        return new URL(normalized.includes("://") ? normalized : `https://${normalized}`).hostname;
      } catch {
        return "";
      }
    })
    .map((value) => value.toLowerCase().replace(/\.$/, ""))
    .filter(Boolean);
  return Array.from(new Set(hosts));
}

const avatarImagePatterns = configuredImageHosts().map((hostname) => ({
  protocol: "https" as const,
  hostname,
}));

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // The Content Security Policy needs a nonce per request, so proxy.ts sets it.
];

const nextConfig: NextConfig = {
  // The container image needs a self-contained server; `next start` cannot use one.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  images: {
    remotePatterns: avatarImagePatterns,
  },
  env: {
    NEXT_PUBLIC_API_BASE_URL:
      process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.API_BASE_URL ?? "http://localhost:8080",
  },
  allowedDevOrigins: [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:4000",
    "http://127.0.0.1:4000",
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
