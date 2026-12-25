import type { Metadata } from "next";
import { Special_Gothic } from "next/font/google";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n, getMessages } from "@/lib/i18n/server";
import { ThemeProvider } from "@/components/theme-provider";
import { getStoredTheme } from "@/lib/auth";
import { siteOrigin } from "@/lib/site";
import { headers } from "next/headers";
import "./globals.css";

// One variable file for both voices: narrow for questions, normal for answers.
const gothic = Special_Gothic({
  variable: "--font-gothic",
  subsets: ["latin"],
  axes: ["wdth"],
  // globals.css has a fallback for each of the two widths.
  adjustFontFallback: false,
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
      <body className={gothic.variable}>
        <ThemeProvider nonce={nonce || undefined} defaultTheme={storedTheme ?? "system"}>
          <I18nProvider locale={locale} messages={await getMessages("common")}>
            {children}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
