import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { getStoredTheme } from "@/lib/auth";
import { SITE_URL } from "@/lib/env";
import { headers } from "next/headers";
import "./globals.css";

const display = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const body = Inter({
  variable: "--font-body",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "tany.ai · Asisten chat untuk calon klien",
  description: "Asisten AI yang menjawab pertanyaan calon klien tentang layanan, harga, dan portofolio.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headersList = await headers();
  const nonce = headersList.get("x-nonce") || "";
  const storedTheme = await getStoredTheme();

  return (
    <html lang="id" suppressHydrationWarning>
      <body
        className={`${display.variable} ${body.variable} min-h-screen bg-background font-sans text-foreground antialiased transition-colors duration-300`}
      >
        <ThemeProvider nonce={nonce || undefined} defaultTheme={storedTheme ?? "system"}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
