import type { ReactNode } from "react";
import { Fraunces, Outfit } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

export default async function RootLayout({ children }: { children: ReactNode }) {
  const headerList = await headers();
  const locale = headerList.get("x-next-intl-locale") ?? "en";

  return (
    <html lang={locale} className={`${outfit.variable} ${fraunces.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
