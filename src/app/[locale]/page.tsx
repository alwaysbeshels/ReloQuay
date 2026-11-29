import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { routing } from "@/i18n/routing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (locale === "en") {
    return {
      title: "ReloQuay — two cities, one move",
      description: "Compare cost of living, take-home pay, and the paperwork between two cities.",
    };
  }
  return {
    title: "ReloQuay — deux villes, un départ",
    description: "Comparez le coût de la vie, le salaire net et les démarches entre deux villes.",
  };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <Dashboard />;
}
