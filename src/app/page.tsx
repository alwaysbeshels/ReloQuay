import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = {
  title: "ReloQuay — two cities, one move",
  description: "Compare cost of living, take-home pay, and the paperwork between two cities.",
};

export default async function Page() {
  setRequestLocale("en");
  const messages = await getMessages();
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <Dashboard />
    </NextIntlClientProvider>
  );
}
