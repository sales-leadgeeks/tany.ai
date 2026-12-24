import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n, getMessages } from "@/lib/i18n/server";
import { ThemeProvider } from "@/components/theme-provider";
import { getStoredTheme } from "@/lib/auth";
import { siteOrigin } from "@/lib/site";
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

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { metadataBase: new URL(await siteOrigin()), title: t("site.title"), description: t("site.description") };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headersList = await headers();
  const nonce = headersList.get("x-nonce") || "";
  const storedTheme = await getStoredTheme();
  const { locale } = await getI18n();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${display.variable} ${body.variable} min-h-screen bg-background font-sans text-foreground antialiased transition-colors duration-300`}
      >
        <ThemeProvider nonce={nonce || undefined} defaultTheme={storedTheme ?? "system"}>
          <I18nProvider locale={locale} messages={await getMessages("common")}>
            {children}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
