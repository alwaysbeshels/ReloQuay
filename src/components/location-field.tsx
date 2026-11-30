"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { stripAccents } from "@/lib/format";
import type { Country, Locale } from "@/lib/types";

type Flat = {
  id: string;
  city: Country["divisions"][number]["cities"][number];
  division: Country["divisions"][number];
  country: Country;
};

function flatten(countries: Country[]): Flat[] {
  const rows: Flat[] = [];
  for (const country of countries) {
    for (const division of country.divisions) {
      for (const city of division.cities) {
        rows.push({ id: city.id, city, division, country });
      }
    }
  }
  return rows;
}

export function LocationField({
  tone,
  countries,
  cityId,
  onChange,
}: {
  tone: "origin" | "destination";
  countries: Country[];
  cityId: string | null;
  onChange: (cityId: string) => void;
}) {
  const t = useTranslations("places");
  const locale = useLocale() as Locale;
  const rows = useMemo(() => flatten(countries), [countries]);
  const orderedCountries = useMemo(
    () => [...countries].sort((a, b) => a.name[locale].localeCompare(b.name[locale], locale)),
    [countries, locale],
  );
  const selected = rows.find((row) => row.id === cityId) ?? null;
  const [countryCode, setCountryCode] = useState(selected?.country.code ?? "");
  const [divisionCode, setDivisionCode] = useState(selected?.division.code ?? "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!selected) return;
    setCountryCode(selected.country.code);
    setDivisionCode(selected.division.code);
  }, [selected]);

  const country = countries.find((item) => item.code === countryCode) ?? null;
  const division = country?.divisions.find((item) => item.code === divisionCode) ?? null;
  const needle = stripAccents(query.trim());
  const matches =
    needle.length < 2
      ? []
      : rows
          .filter((row) => {
            const haystack = stripAccents(
              [
                row.city.name.en,
                row.city.name.fr,
                row.city.metro?.en ?? "",
                row.city.metro?.fr ?? "",
                ...row.city.aliases,
                row.division.name.en,
                row.division.name.fr,
                row.country.name.en,
                row.country.name.fr,
              ].join(" "),
            );
            return haystack.includes(needle);
          })
          .slice(0, 8);

  const label = tone === "origin" ? t("origin") : t("destination");

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_0_rgba(28,25,21,0.04)]">
      <div className={`h-1.5 ${tone === "origin" ? "bg-origin" : "bg-dest"}`} />
      <div className="p-4 md:p-5">
      <p className="font-display text-2xl tracking-tight text-foreground">{label}</p>
      {selected ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {selected.city.name[locale]}
          <span aria-hidden="true"> · </span>
          {selected.division.name[locale]}
          <span aria-hidden="true"> · </span>
          {selected.country.name[locale]}
          {selected.city.metro ? (
            <span className="mt-1 block text-xs uppercase tracking-[0.14em]">
              {t("metro")} · {selected.city.metro[locale]}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t("searchPlaceholder")}</p>
      )}

      <div className="relative mt-4">
        <Label htmlFor={`${tone}-search`} className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
          {t("search")}
        </Label>
        <Input
          id={`${tone}-search`}
          value={query}
          placeholder={t("searchPlaceholder")}
          className="mt-1.5 h-11 bg-background"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150);
          }}
        />
        {open && matches.length > 0 ? (
          <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-card p-1 shadow-lg">
            {matches.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(row.id);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <span className="font-medium">{row.city.name[locale]}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {row.division.name[locale]} · {row.country.name[locale]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3">
        <div>
          <Label htmlFor={`${tone}-country`} className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {t("country")}
          </Label>
          <select
            id={`${tone}-country`}
            className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-2 text-sm"
            value={countryCode}
            onChange={(event) => {
              const next = event.target.value;
              setCountryCode(next);
              setDivisionCode("");
              if (selected && selected.country.code !== next) onChange("");
            }}
          >
            <option value="">{t("emptyOption")}</option>
            {orderedCountries.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name[locale]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${tone}-division`} className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {country ? country.divisionLabel[locale] : t("division")}
          </Label>
          <select
            id={`${tone}-division`}
            className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-2 text-sm"
            value={divisionCode}
            disabled={!country}
            onChange={(event) => {
              const next = event.target.value;
              setDivisionCode(next);
              if (selected && selected.division.code !== next) onChange("");
            }}
          >
            <option value="">{t("emptyOption")}</option>
            {country?.divisions.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name[locale]}
              </option>
            ))}
          </select>
          {country?.divisionCoverage === "partial" && country.coverageNote ? (
            <p className="mt-1 text-xs text-warn">
              {t("partial")}. {country.coverageNote[locale]}
            </p>
          ) : null}
        </div>
        <div>
          <Label htmlFor={`${tone}-city`} className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {t("city")}
          </Label>
          <select
            id={`${tone}-city`}
            className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-2 text-sm"
            value={selected && selected.division.code === divisionCode ? selected.city.id : ""}
            disabled={!division}
            onChange={(event) => {
              if (event.target.value) onChange(event.target.value);
            }}
          >
            <option value="">{t("emptyOption")}</option>
            {division?.cities.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name[locale]}
              </option>
            ))}
          </select>
          {division && division.cities.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">{t("noCity")}</p> : null}
        </div>
      </div>
      </div>
    </section>
  );
}
