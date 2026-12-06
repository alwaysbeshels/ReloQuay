import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import "../globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

const assetBase = process.env.PAGES_BASE_PATH ?? "";

export const metadata: Metadata = {
  icons: {
    icon: [
      { url: `${assetBase}/favicon.ico`, sizes: "16x16 32x32 48x48" },
      { url: `${assetBase}/favicon-16.png`, type: "image/png", sizes: "16x16" },
      { url: `${assetBase}/favicon-32.png`, type: "image/png", sizes: "32x32" },
      { url: `${assetBase}/favicon-48.png`, type: "image/png", sizes: "48x48" },
      { url: `${assetBase}/icon-192.png`, type: "image/png", sizes: "192x192" },
      { url: `${assetBase}/icon-512.png`, type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: `${assetBase}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" }],
  },
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} className={`${outfit.variable} ${fraunces.variable}`}>
      <body className="antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
