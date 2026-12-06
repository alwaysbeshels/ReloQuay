"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationField } from "@/components/location-field";
import { Link } from "@/i18n/navigation";
import { clearBrowserPlan, readBrowserPlan, writeBrowserPlan, type BrowserPlan } from "@/lib/browser-plan";
import { formatDay, formatMoney, formatNumber, formatPercent, intlLocale } from "@/lib/format";
import { BEDROOM_COUNTS, HOUSING_FORMS, parseRentTier, type RentTier } from "@/lib/housing";
import { encodeMovePlan, moveCountdown, parseMovePlan, SEASONS, type MovePrecision, type Season } from "@/lib/move";
import type {
  ChecklistView,
  ColQuality,
  Country,
  EstimateResponse,
  ExampleMove,
  FxQuote,
  Gap,
  Locale,
  Localized,
  PlaceClimate,
  PlaceTaxResult,
  SeasonTemperatures,
  TaxLine,
} from "@/lib/types";

const CATEGORIES = ["documents", "status", "housing", "money", "health", "admin", "arrival", "work"];
const MOVE_YEARS = Array.from({ length: 8 }, (_, index) => new Date().getFullYear() + index);

function text(value: Localized, locale: Locale) {
  return value[locale];
}

function currencyOf(countries: Country[], cityId: string | null): string | null {
  if (!cityId) return null;
  for (const country of countries) {
    for (const division of country.divisions) {
      if (division.cities.some((city) => city.id === cityId)) return country.currency;
    }
  }
  return null;
}

function QualityBadge({ quality }: { quality: ColQuality | "simplified" }) {
  const t = useTranslations("quality");
  const tone =
    quality === "sample" || quality === "simplified"
      ? "border-warn/40 bg-warn/10 text-warn"
      : quality === "published_secondary"
        ? "border-dest/30 bg-dest/10 text-dest"
        : "border-good/30 bg-good/10 text-good";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {t(quality)}
    </span>
  );
}

function GapList({ gaps }: { gaps: Gap[] }) {
  const t = useTranslations("gaps");
  if (gaps.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {gaps.map((gap) => (
        <li key={`${gap.code}-${JSON.stringify(gap.params)}`} className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-foreground">
          {t(gap.code, gap.params)}
        </li>
      ))}
    </ul>
  );
}

function ledgerSign(kind: TaxLine["kind"]) {
  if (kind === "credit" || kind === "abatement" || kind === "reduction" || kind === "decote" || kind === "deduction") {
    return "−";
  }
  return "";
}

export function Dashboard() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [currencies, setCurrencies] = useState<string[]>(["USD", "CAD", "AED", "EUR"]);
  const [examples, setExamples] = useState<ExampleMove[]>([]);
  const [hasPlan, setHasPlan] = useState(false);
  const [originId, setOriginId] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [moveDate, setMoveDate] = useState("");
  const [gross, setGross] = useState("");
  const [grossCurrency, setGrossCurrency] = useState("USD");
  const [currencyReady, setCurrencyReady] = useState(false);
  const [offer, setOffer] = useState("");
  const [useOffer, setUseOffer] = useState(false);
  const [rentTier, setRentTier] = useState<RentTier>("rent_condo_1");
  const [movePrecision, setMovePrecision] = useState<MovePrecision>("season");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [bootError, setBootError] = useState(false);
  const [estimateError, setEstimateError] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [saved, setSaved] = useState(false);
  const hydrated = useRef(false);
  const dirty = useRef(false);
  const currencyTouched = useRef(false);
  const currencyDefaulted = useRef(false);
  const checksRef = useRef<Record<string, boolean>>({});

  function applyPlan(plan: BrowserPlan) {
    setHasPlan(true);
    setOriginId(plan.originCityId);
    setDestinationId(plan.destinationCityId);
    setMoveDate(plan.moveDate ?? "");
    setMovePrecision(plan.moveDate ? (parseMovePlan(plan.moveDate)?.precision ?? "date") : "season");
    setGross(plan.grossAnnual == null ? "" : String(plan.grossAnnual));
    if (plan.grossCurrency) {
      currencyTouched.current = true;
      setGrossCurrency(plan.grossCurrency);
    }
    setOffer(plan.destinationGrossAnnual == null ? "" : String(plan.destinationGrossAnnual));
    setUseOffer(plan.useDestinationGross);
    setRentTier(parseRentTier(plan.rentTier).tier);
    checksRef.current = plan.checklist;
    setChecks(plan.checklist);
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [locationResponse, exampleResponse] = await Promise.all([
          fetch("/api/v1/locations"),
          fetch("/api/v1/examples"),
        ]);
        if (!locationResponse.ok || !exampleResponse.ok) throw new Error("boot");
        const locationBody = (await locationResponse.json()) as { countries: Country[]; currencies?: string[] };
        const exampleBody = (await exampleResponse.json()) as { examples: ExampleMove[] };
        if (cancelled) return;
        setCountries(locationBody.countries);
        if (locationBody.currencies?.length) setCurrencies(locationBody.currencies);
        setExamples(exampleBody.examples);
        const stored = readBrowserPlan();
        if (stored) applyPlan(stored);
        else await adoptServerPlan();
        hydrated.current = true;
      } catch {
        if (!cancelled) setBootError(true);
      }
    }
    async function adoptServerPlan() {
      const response = await fetch("/api/v1/plans");
      if (!response.ok) return;
      const body = (await response.json()) as {
        plans: Array<BrowserPlan & { id: string }>;
      };
      const plan = body.plans[0];
      if (!plan || cancelled) return;
      const copied: BrowserPlan = {
        originCityId: plan.originCityId,
        destinationCityId: plan.destinationCityId,
        moveDate: plan.moveDate,
        grossAnnual: plan.grossAnnual,
        grossCurrency: plan.grossCurrency,
        destinationGrossAnnual: plan.destinationGrossAnnual,
        useDestinationGross: plan.useDestinationGross,
        rentTier: plan.rentTier,
        checklist: plan.checklist ?? {},
      };
      writeBrowserPlan(copied);
      applyPlan(copied);
      await fetch(`/api/v1/plans/${plan.id}`, { method: "DELETE" });
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!countries) return;
    if (!currencyTouched.current && !currencyDefaulted.current && originId) {
      const next = currencyOf(countries, originId);
      if (next) setGrossCurrency(next);
      currencyDefaulted.current = true;
    }
    setCurrencyReady(true);
  }, [countries, originId]);

  useEffect(() => {
    if (!originId || !destinationId) {
      setEstimate(null);
      return;
    }
    if (!currencyReady) return;
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setEstimating(true);
      setEstimateError(false);
      try {
        const grossAnnual = gross.trim() === "" ? null : Number(gross);
        const destinationGrossAnnual = offer.trim() === "" ? null : Number(offer);
        const response = await fetch("/api/v1/estimate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            originCityId: originId,
            destinationCityId: destinationId,
            grossCurrency,
            grossAnnual: grossAnnual != null && Number.isFinite(grossAnnual) ? grossAnnual : null,
            destinationGrossAnnual:
              destinationGrossAnnual != null && Number.isFinite(destinationGrossAnnual) ? destinationGrossAnnual : null,
            useDestinationGross: useOffer,
            rentTier,
          }),
        });
        if (!response.ok) throw new Error("estimate");
        if (cancelled) return;
        setEstimate((await response.json()) as EstimateResponse);
      } catch {
        if (!cancelled) setEstimateError(true);
      } finally {
        if (!cancelled) setEstimating(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [originId, destinationId, gross, grossCurrency, currencyReady, offer, useOffer, rentTier]);

  useEffect(() => {
    if (!hydrated.current || !dirty.current) return;
    const handle = window.setTimeout(() => {
      const grossAnnual = gross.trim() === "" ? null : Number(gross);
      const destinationGrossAnnual = offer.trim() === "" ? null : Number(offer);
      const wrote = writeBrowserPlan({
        originCityId: originId,
        destinationCityId: destinationId,
        moveDate: moveDate || null,
        grossAnnual: grossAnnual != null && Number.isFinite(grossAnnual) ? grossAnnual : null,
        grossCurrency,
        destinationGrossAnnual:
          destinationGrossAnnual != null && Number.isFinite(destinationGrossAnnual) ? destinationGrossAnnual : null,
        useDestinationGross: useOffer,
        rentTier,
        checklist: checksRef.current,
      });
      if (!wrote) return;
      setHasPlan(true);
      setSaved(true);
    }, 400);
    return () => window.clearTimeout(handle);
  }, [originId, destinationId, moveDate, gross, grossCurrency, offer, useOffer, rentTier]);

  function mark(next: () => void) {
    dirty.current = true;
    setSaved(false);
    next();
  }

  function choosePrecision(next: MovePrecision) {
    const current = parseMovePlan(moveDate);
    const year = current?.year ?? new Date().getFullYear() + 1;
    mark(() => {
      setMovePrecision(next);
      setMoveDate(
        encodeMovePlan({
          precision: next,
          year,
          season: current?.season ?? "summer",
          date: current?.precision === "date" ? moveDate : null,
        }),
      );
    });
  }

  function chooseYear(year: number) {
    const current = parseMovePlan(moveDate);
    const monthDay = current?.precision === "date" ? current.anchor.slice(5) : "06-01";
    mark(() => {
      setMoveDate(
        encodeMovePlan({
          precision: movePrecision,
          year,
          season: current?.season ?? "summer",
          date: `${year}-${monthDay}`,
        }),
      );
    });
  }

  function chooseSeason(season: Season) {
    const year = parseMovePlan(moveDate)?.year ?? new Date().getFullYear() + 1;
    mark(() => setMoveDate(encodeMovePlan({ precision: "season", year, season })));
  }

  function applyExample(example: ExampleMove) {
    mark(() => {
      setOriginId(example.originCityId);
      setDestinationId(example.destinationCityId);
      setGross(String(example.grossAnnual));
      const nextCurrency = currencyOf(countries ?? [], example.originCityId);
      if (nextCurrency) {
        currencyTouched.current = true;
        setGrossCurrency(nextCurrency);
      }
      setMoveDate(example.moveDate);
      setMovePrecision("date");
      setUseOffer(false);
      setOffer("");
      setRentTier("rent_condo_1");
    });
  }

  function resetPlan() {
    clearBrowserPlan();
    setHasPlan(false);
    setOriginId(null);
    setDestinationId(null);
    setMoveDate("");
    setGross("");
    currencyTouched.current = false;
    currencyDefaulted.current = false;
    setOffer("");
    setUseOffer(false);
    setRentTier("rent_condo_1");
    checksRef.current = {};
    setChecks({});
    setEstimate(null);
    setSaved(false);
    dirty.current = false;
  }

  function toggleItem(item: ChecklistView, done: boolean) {
    const checklist = { ...checksRef.current, [item.id]: done };
    if (!done) delete checklist[item.id];
    checksRef.current = checklist;
    setChecks(checklist);
    const grossAnnual = gross.trim() === "" ? null : Number(gross);
    const destinationGrossAnnual = offer.trim() === "" ? null : Number(offer);
    const wrote = writeBrowserPlan({
      originCityId: originId,
      destinationCityId: destinationId,
      moveDate: moveDate || null,
      grossAnnual: grossAnnual != null && Number.isFinite(grossAnnual) ? grossAnnual : null,
      grossCurrency,
      destinationGrossAnnual:
        destinationGrossAnnual != null && Number.isFinite(destinationGrossAnnual) ? destinationGrossAnnual : null,
      useDestinationGross: useOffer,
      rentTier,
      checklist,
    });
    if (wrote) setHasPlan(true);
  }

  const countdown = moveCountdown(moveDate);
  const phase = countdown?.phase ?? null
  const grouped = useMemo(() => {
    const items = estimate?.checklist ?? [];
    return CATEGORIES.map((category) => ({
      category,
      items: items.filter((item) => item.category === category),
    })).filter((group) => group.items.length > 0);
  }, [estimate]);
  const doneCount = (estimate?.checklist ?? []).filter((item) => checks[item.id]).length;

  if (bootError) {
    return (
      <main className="mx-auto max-w-lg px-4 py-24 text-center">
        <p className="font-display text-3xl">{t("states.error")}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          {t("states.retry")}
        </Button>
      </main>
    );
  }

  if (!countries) {
    return (
      <main className="mx-auto max-w-lg px-4 py-24">
        <p className="text-sm uppercase tracking-[0.16em] text-muted-foreground">{t("states.loading")}</p>
        <div className="mt-6 h-3 w-40 animate-pulse rounded-full bg-muted" />
        <div className="mt-3 h-3 w-64 animate-pulse rounded-full bg-muted" />
      </main>
    );
  }

  const currency = estimate?.origin.currency ?? "CAD";
  const offerCurrency = currencyOf(countries, destinationId) ?? estimate?.destination.currency ?? null;
  const phaseCopy =
    phase === "later"
      ? t("move.phaseLater")
      : phase === "quarter"
        ? t("move.phaseQuarter")
        : phase === "month"
          ? t("move.phaseMonth")
          : phase === "week"
            ? t("move.phaseWeek")
            : phase === "done"
              ? t("move.phaseDone")
              : null;

  return (
    <>
      <header className="border-b border-border/80 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-6">
          <div className="min-w-0">
            <BrandLogo tone="on-light" priority className="h-10 sm:h-12" />
            <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{t("tagline")}</p>
          </div>
          <div className="flex items-center gap-2">
            {saved ? <span className="text-xs text-muted-foreground">{t("states.saved")}</span> : null}
            <div className="flex rounded-full border border-border bg-background p-0.5 text-sm">
              <Link
                href="/"
                locale="en"
                className={`rounded-full px-3 py-1 ${locale === "en" ? "bg-foreground text-background" : ""}`}
                hrefLang="en"
              >
                {t("locale.en")}
              </Link>
              <Link
                href="/"
                locale="fr"
                className={`rounded-full px-3 py-1 ${locale === "fr" ? "bg-foreground text-background" : ""}`}
                hrefLang="fr"
              >
                {t("locale.fr")}
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-12">
        <section className="mb-10">
          <p className="text-xs uppercase tracking-[0.18em] text-origin">{t("examples.kicker")}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {examples.map((example) => (
              <button
                key={example.id}
                type="button"
                onClick={() => applyExample(example)}
                className="rounded-2xl border border-border bg-card px-4 py-4 text-left transition hover:border-foreground/30"
              >
                <span className="font-display text-2xl tracking-tight">{text(example.title, locale)}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{text(example.blurb, locale)}</span>
                <span className="mt-3 inline-block text-xs uppercase tracking-[0.14em] text-dest">{t("examples.use")}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("places.kicker")}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-4xl tracking-tight">{t("places.title")}</h2>
            {hasPlan ? (
              <Button variant="outline" onClick={resetPlan}>
                {t("states.reset")}
              </Button>
            ) : null}
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <LocationField
              tone="origin"
              countries={countries}
              cityId={originId}
              onChange={(id) => mark(() => setOriginId(id || null))}
            />
            <LocationField
              tone="destination"
              countries={countries}
              cityId={destinationId}
              onChange={(id) => mark(() => setDestinationId(id || null))}
            />
          </div>
          {originId && originId === destinationId ? <p className="mt-3 text-sm text-muted-foreground">{t("sameCity")}</p> : null}
          {estimate ? (
            <PlaceClock
              originLabel={text(estimate.origin.label, locale).split(",")[0] ?? text(estimate.origin.label, locale)}
              destinationLabel={text(estimate.destination.label, locale).split(",")[0] ?? text(estimate.destination.label, locale)}
              origin={estimate.places.origin}
              destination={estimate.places.destination}
              locale={locale}
            />
          ) : null}
        </section>

        <section className="mt-14">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("move.kicker")}</p>
          <h2 className="mt-2 font-display text-4xl tracking-tight">{t("move.title")}</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-[18rem_1fr]">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(["season", "year", "date"] as const).map((precision) => (
                  <Button
                    key={precision}
                    variant={movePrecision === precision ? "default" : "outline"}
                    onClick={() => choosePrecision(precision)}
                  >
                    {precision === "season"
                      ? t("move.precisionSeason")
                      : precision === "year"
                        ? t("move.precisionYear")
                        : t("move.precisionDate")}
                  </Button>
                ))}
              </div>
              {movePrecision === "date" ? (
                <div>
                  <Label htmlFor="move-date">{t("move.date")}</Label>
                  <Input
                    id="move-date"
                    type="date"
                    className="mt-1.5 h-11 bg-card"
                    value={countdown?.plan.precision === "date" ? countdown.plan.anchor : ""}
                    onChange={(event) => mark(() => setMoveDate(event.target.value))}
                  />
                </div>
              ) : (
                <div className="grid gap-3">
                  <div>
                    <Label htmlFor="move-year">{t("move.year")}</Label>
                    <select
                      id="move-year"
                      className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-2 text-sm"
                      value={countdown?.plan.year ?? ""}
                      onChange={(event) => {
                        if (event.target.value) chooseYear(Number(event.target.value));
                      }}
                    >
                      <option value="">{t("places.emptyOption")}</option>
                      {MOVE_YEARS.map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>
                  {movePrecision === "season" ? (
                    <div>
                      <Label htmlFor="move-season">{t("move.season")}</Label>
                      <select
                        id="move-season"
                        className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-2 text-sm"
                        value={countdown?.plan.season ?? ""}
                        onChange={(event) => {
                          if (event.target.value) chooseSeason(event.target.value as Season);
                        }}
                      >
                        <option value="">{t("places.emptyOption")}</option>
                        {SEASONS.map((season) => (
                          <option key={season} value={season}>
                            {t(`move.${season}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              {countdown == null ? (
                <p className="text-sm text-muted-foreground">{t("move.empty")}</p>
              ) : (
                <>
                  <p className="font-display text-5xl tabular-nums tracking-tight">
                    {countdown.mode === "past"
                      ? t("move.past", { count: Math.abs(countdown.days) })
                      : t("move.days", { count: countdown.days })}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{moveCaption(countdown, t, locale)}</p>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed">{phaseCopy}</p>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="mt-14">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("money.kicker")}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-4xl tracking-tight">{t("money.title")}</h2>
            {estimate ? (
              <p className="text-sm text-muted-foreground">{t("money.filing", { year: estimate.taxYear })}</p>
            ) : null}
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-[18rem_1fr]">
            <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
              <div>
                <Label htmlFor="gross">{t("money.gross")}</Label>
                <Input
                  id="gross"
                  inputMode="decimal"
                  className="mt-1.5 h-11 bg-background tabular-nums"
                  value={gross}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next.trim() !== "" && Number(next) > 10_000_000) return;
                    mark(() => setGross(next));
                  }}
                />
              </div>
              <div>
                <Label htmlFor="gross-currency">{t("money.currency")}</Label>
                <select
                  id="gross-currency"
                  className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-2 text-sm"
                  value={grossCurrency}
                  onChange={(event) => {
                    currencyTouched.current = true;
                    mark(() => setGrossCurrency(event.target.value));
                  }}
                >
                  {currencies.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={useOffer}
                  onCheckedChange={(checked) => mark(() => setUseOffer(checked === true))}
                />
                <span>{t("money.offerToggle")}</span>
              </label>
              {useOffer ? (
                <div>
                  <Label htmlFor="offer">{offerCurrency ? t("money.offerIn", { currency: offerCurrency }) : t("money.offer")}</Label>
                  <Input
                    id="offer"
                    inputMode="decimal"
                    className="mt-1.5 h-11 bg-background tabular-nums"
                    value={offer}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (next.trim() !== "" && Number(next) > 10_000_000) return;
                      mark(() => setOffer(next));
                    }}
                  />
                </div>
              ) : null}
              {estimating ? <p className="text-xs text-muted-foreground">{t("states.calculating")}</p> : null}
            </div>
            <div>
              {!originId || !destinationId ? <p className="text-sm text-muted-foreground">{t("money.needCities")}</p> : null}
              {estimateError ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm">{t("states.error")}</p>
              ) : null}
              {estimate && !estimate.tax ? <p className="text-sm text-muted-foreground">{t("money.needSalary")}</p> : null}
              {estimate?.tax ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <PayCard
                    title={text(estimate.origin.label, locale)}
                    tone="origin"
                    result={estimate.tax.origin}
                    quote={estimate.tax.originFx}
                    locale={locale}
                  />
                  <PayCard
                    title={text(estimate.destination.label, locale)}
                    tone="destination"
                    result={estimate.tax.destination}
                    quote={estimate.tax.destinationFx}
                    locale={locale}
                  />
                </div>
              ) : null}
              {estimate?.tax ? (
                <div className="mt-4 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
                  <p>{estimate.tax.destinationGrossIsConverted ? t("money.converted") : t("money.offerUsed")}</p>
                  {estimate.tax.origin.netKnown &&
                  estimate.tax.destination.netKnown &&
                  (!estimate.tax.origin.complete || !estimate.tax.destination.complete) ? (
                    <p className="mt-2 text-warn">{t("money.incomplete")}</p>
                  ) : null}
                  <GapList gaps={[...estimate.tax.origin.gaps, ...estimate.tax.destination.gaps]} />
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <section className="mt-14">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("col.kicker")}</p>
          <h2 className="mt-2 font-display text-4xl tracking-tight">{t("col.title")}</h2>
          <div className="mt-4 space-y-3">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{t("col.home")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {HOUSING_FORMS.map((form) => (
                  <Button
                    key={form}
                    variant={parseRentTier(rentTier).form === form ? "default" : "outline"}
                    onClick={() => mark(() => setRentTier(`rent_${form}_${parseRentTier(rentTier).bedrooms}`))}
                  >
                    {t(`col.form.${form}`)}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{t("col.size")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {BEDROOM_COUNTS.map((count) => (
                  <Button
                    key={count}
                    variant={parseRentTier(rentTier).bedrooms === count ? "default" : "outline"}
                    onClick={() => mark(() => setRentTier(`rent_${parseRentTier(rentTier).form}_${count}`))}
                  >
                    {t(`col.bedrooms.${count}`)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {!estimate ? <p className="mt-4 text-sm text-muted-foreground">{t("money.needCities")}</p> : null}
          {estimate ? (
            <>
              {(estimate.col.containsSample || !estimate.col.basketsMatch) && (
                <div className="mt-4 space-y-2">
                  {estimate.col.containsSample ? (
                    <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm">{t("col.sampleWarn")}</p>
                  ) : null}
                  {!estimate.col.basketsMatch ? (
                    <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm">{t("col.mismatch")}</p>
                  ) : null}
                </div>
              )}
              <GapList gaps={[...estimate.col.origin.gaps, ...estimate.col.destination.gaps]} />
              {estimate.col.origin.asOf == null ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t("col.noSnapshot")} {t("col.add", { city: estimate.origin.cityId })}
                </p>
              ) : null}
              {estimate.col.destination.asOf == null ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t("col.noSnapshot")} {t("col.add", { city: estimate.destination.cityId })}
                </p>
              ) : null}
              <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <caption className="sr-only">{t("col.title")}</caption>
                  <thead className="border-b border-border text-xs uppercase tracking-[0.14em] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">{t("col.line")}</th>
                      <th className="px-4 py-3 font-medium">{t("col.origin")}</th>
                      <th className="px-4 py-3 font-medium">{t("col.destination")}</th>
                      <th className="px-4 py-3 font-medium">{t("col.delta", { currency: estimate.origin.currency })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.col.lines.map((line) => {
                      const delta =
                        line.originInOriginCurrency != null && line.destinationInOriginCurrency != null
                          ? line.destinationInOriginCurrency - line.originInOriginCurrency
                          : null;
                      return (
                        <tr key={line.id} className="border-b border-border/70 last:border-0">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{text(line.label, locale)}</span>
                              {line.quality ? <QualityBadge quality={line.quality} /> : null}
                            </div>
                            {line.note ? <p className="mt-1 max-w-sm text-xs text-muted-foreground">{text(line.note, locale)}</p> : null}
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {line.originMonthly == null
                              ? "—"
                              : formatMoney(line.originMonthly, estimate.col.origin.currency, locale)}
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {line.destinationMonthly == null
                              ? "—"
                              : formatMoney(line.destinationMonthly, estimate.col.destination.currency, locale)}
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {delta == null ? "—" : formatMoney(delta, currency, locale)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
                <BasketNote
                  label={text(estimate.origin.label, locale)}
                  monthly={estimate.col.origin.knownMonthly}
                  rent={estimate.col.origin.selectedRentMonthly}
                  takeHome={estimate.tax?.monthlyTakeHomeOrigin ?? null}
                  currency={estimate.col.origin.currency}
                  asOf={estimate.col.origin.asOf}
                  locale={locale}
                />
                <BasketNote
                  label={text(estimate.destination.label, locale)}
                  monthly={estimate.col.destination.knownMonthly}
                  rent={estimate.col.destination.selectedRentMonthly}
                  takeHome={estimate.tax?.monthlyTakeHomeDestination ?? null}
                  currency={estimate.col.destination.currency}
                  asOf={estimate.col.destination.asOf}
                  locale={locale}
                />
              </div>
            </>
          ) : null}
        </section>

        <section className="mt-14">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("check.kicker")}</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-4xl tracking-tight">{t("check.title")}</h2>
            {estimate ? (
              <p className="text-sm tabular-nums text-muted-foreground">
                {t("check.progress", { done: doneCount, total: estimate.checklist.length })}
              </p>
            ) : null}
          </div>
          {!estimate ? <p className="mt-4 text-sm text-muted-foreground">{t("check.empty")}</p> : null}
          {estimate ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("check.adapted", {
                origin: text(estimate.origin.label, locale),
                destination: text(estimate.destination.label, locale),
              })}
            </p>
          ) : null}
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {grouped.map((group) => (
              <section key={group.category} className="rounded-2xl border border-border bg-card p-4">
                <h3 className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                  {t(`check.categories.${group.category}`)}
                </h3>
                <ul className="mt-3 space-y-3">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex gap-3">
                      <Checkbox
                        className="mt-1"
                        checked={Boolean(checks[item.id])}
                        onCheckedChange={(checked) => void toggleItem(item, checked === true)}
                        aria-labelledby={`check-${item.id}`}
                      />
                      <div>
                        <p id={`check-${item.id}`} className="text-sm font-medium">
                          {text(item.title, locale)}
                        </p>
                        <p className="text-sm text-muted-foreground">{text(item.detail, locale)}</p>
                        {item.links.length > 0 ? (
                          <ul className="mt-1 space-y-1">
                            {item.links.map((link) => (
                              <li key={link.url}>
                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-sm underline decoration-border underline-offset-4"
                                >
                                  {text(link.label, locale)}
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>

        <footer className="mt-16 space-y-2 border-t border-border pt-6 text-sm text-muted-foreground">
          <p>{estimate ? text(estimate.model.disclaimer, locale) : t("footer.disclaimer")}</p>
          <p>{t("footer.local")}</p>
          <p>{t("footer.extension")}</p>
        </footer>
      </main>
    </>
  );
}

function moveCaption(
  countdown: NonNullable<ReturnType<typeof moveCountdown>>,
  t: ReturnType<typeof useTranslations>,
  locale: Locale,
) {
  const plan = countdown.plan;
  const season = plan.season ? t(`move.${plan.season}`) : "";
  if (plan.precision === "date") {
    const weeks =
      countdown.days > 0 ? ` · ${t("move.weeks", { count: Math.max(1, Math.round(countdown.days / 7)) })}` : "";
    return `${formatDay(plan.anchor, locale)}${weeks}`;
  }
  if (countdown.mode === "during" && plan.precision === "season") {
    return t("move.duringSeason", { season, year: String(plan.year), count: countdown.days });
  }
  if (countdown.mode === "during") {
    return t("move.duringYear", { year: String(plan.year), count: countdown.days });
  }
  if (plan.precision === "season") {
    return t("move.seasonStarts", {
      season,
      year: String(plan.year),
      date: formatDay(plan.anchor, locale),
    });
  }
  return t("move.yearStarts", { year: String(plan.year), date: formatDay(plan.anchor, locale) });
}

function zoneOffsetMinutes(timeZone: string, date: Date): number | null {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset", hour: "2-digit" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value;
    if (!name || /^(GMT|UTC)$/.test(name)) return 0;
    const match = name.match(/([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!match) return null;
    const sign = match[1] === "-" ? -1 : 1;
    return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
  } catch {
    return null;
  }
}

function zoneLabel(timeZone: string, date: Date, locale: Locale): string {
  try {
    const generic = new Intl.DateTimeFormat(intlLocale(locale), { timeZone, timeZoneName: "longGeneric" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value;
    const offset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset", hour: "2-digit" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value;
    if (generic && offset) return `${generic} (${offset})`;
    return generic || timeZone;
  } catch {
    return timeZone;
  }
}

function localClock(timeZone: string, date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
}

function formatGap(minutes: number): string {
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}

function formatTemp(value: number, locale: Locale): string {
  return `${formatNumber(value, locale, 1)} °C`;
}

function PlaceClock({
  originLabel,
  destinationLabel,
  origin,
  destination,
  locale,
}: {
  originLabel: string;
  destinationLabel: string;
  origin: PlaceClimate;
  destination: PlaceClimate;
  locale: Locale;
}) {
  const t = useTranslations();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const handle = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(handle);
  }, []);
  const originOffset = origin.timezone ? zoneOffsetMinutes(origin.timezone, now) : null;
  const destinationOffset = destination.timezone ? zoneOffsetMinutes(destination.timezone, now) : null;
  const gap = originOffset == null || destinationOffset == null ? null : destinationOffset - originOffset;
  const seasons: (keyof SeasonTemperatures)[] = ["spring", "summer", "autumn", "winter"];
  return (
    <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="px-4 py-3 text-left font-display text-2xl tracking-tight">{t("clock.title")}</caption>
        <thead className="border-b border-border text-xs uppercase tracking-[0.14em] text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium" />
            <th className="px-4 py-2 font-medium">{originLabel}</th>
            <th className="px-4 py-2 font-medium">{destinationLabel}</th>
            <th className="px-4 py-2 font-medium">{t("clock.difference")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border/70">
            <th className="px-4 py-3 text-left font-medium">{t("clock.zone")}</th>
            <td className="px-4 py-3">{origin.timezone ? zoneLabel(origin.timezone, now, locale) : t("clock.noZone")}</td>
            <td className="px-4 py-3">{destination.timezone ? zoneLabel(destination.timezone, now, locale) : t("clock.noZone")}</td>
            <td className="px-4 py-3 tabular-nums">
              {gap == null
                ? "—"
                : gap === 0
                  ? t("clock.same")
                  : gap > 0
                    ? t("clock.ahead", { gap: formatGap(gap), place: destinationLabel })
                    : t("clock.behind", { gap: formatGap(gap), place: destinationLabel })}
            </td>
          </tr>
          <tr className="border-b border-border/70">
            <th className="px-4 py-3 text-left font-medium">{t("clock.local")}</th>
            <td className="px-4 py-3 tabular-nums">{origin.timezone ? localClock(origin.timezone, now, locale) : "—"}</td>
            <td className="px-4 py-3 tabular-nums">{destination.timezone ? localClock(destination.timezone, now, locale) : "—"}</td>
            <td className="px-4 py-3 text-muted-foreground">—</td>
          </tr>
          {seasons.map((season) => {
            const left = origin.temperatureC?.[season];
            const right = destination.temperatureC?.[season];
            const delta = left == null || right == null ? null : right - left;
            return (
              <tr key={season} className="border-b border-border/70 last:border-0">
                <th className="px-4 py-3 text-left font-medium">{t(`move.${season}`)}</th>
                <td className="px-4 py-3 tabular-nums">{left == null ? "—" : formatTemp(left, locale)}</td>
                <td className="px-4 py-3 tabular-nums">{right == null ? "—" : formatTemp(right, locale)}</td>
                <td className="px-4 py-3 tabular-nums">
                  {delta == null ? "—" : `${delta > 0 ? "+" : ""}${formatNumber(delta, locale, 1)} °C`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-4 py-3 text-xs text-muted-foreground">{t("clock.source")}</p>
    </div>
  );
}

function PayCard({
  title,
  tone,
  result,
  quote,
  locale,
}: {
  title: string;
  tone: "origin" | "destination";
  result: PlaceTaxResult;
  quote: FxQuote;
  locale: Locale;
}) {
  const t = useTranslations("money");
  const place = result;
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className={`h-1.5 ${tone === "origin" ? "bg-origin" : "bg-dest"}`} />
      <div className="p-4">
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      <dl className="mt-3 space-y-3">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{t("grossRow")}</dt>
          <dd className="font-display text-3xl tabular-nums tracking-tight break-words sm:text-4xl">
            {formatMoney(place.grossAnnual, place.currency, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{t("netRow")}</dt>
          <dd className={place.netKnown ? "font-display text-3xl tabular-nums tracking-tight break-words sm:text-4xl" : "mt-1 text-sm text-warn"}>
            {place.netKnown ? formatMoney(place.takeHome, place.currency, locale) : t("netUnavailable")}
          </dd>
        </div>
      </dl>
      <div className="mt-4 border-t border-border pt-3">
        <p className="text-sm tabular-nums">
          {t("rate", { from: quote.from, to: quote.to, rate: formatNumber(quote.rate, locale, 4) })}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {quote.source === "live"
            ? t("live")
            : quote.source === "cache"
              ? t("cache")
              : quote.source === "fallback"
                ? t("fallback")
                : t("identity")}
          {" · "}
          {t("asOf", { date: formatDay(quote.asOf, locale) })}
        </p>
      </div>
      {place.rulesets.some((ruleset) => ruleset.noIncomeTax) ? (
        <p className="mt-2 text-sm">{t("none")}</p>
      ) : null}
      {place.netKnown ? (
        <p className="text-sm text-muted-foreground">
          {t("monthly")} {formatMoney(place.monthlyTakeHome, place.currency, locale)} · {t("effective")}{" "}
          {formatPercent(place.effectiveRate, locale)}
        </p>
      ) : null}
      {place.netKnown ? (
      <dl className="mt-4 space-y-1 text-sm tabular-nums">
        <div className="flex justify-between gap-3">
          <dt>{t("incomeTax")}</dt>
          <dd>{formatMoney(place.incomeTax, place.currency, locale, 2)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{t("social")}</dt>
          <dd>{formatMoney(place.social, place.currency, locale, 2)}</dd>
        </div>
      </dl>
      ) : null}
      {place.netKnown && !place.complete ? <p className="mt-3 text-xs text-warn">{t("incomplete")}</p> : null}
      {place.netKnown ? (
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t("details")}</summary>
        <ul className="mt-3 space-y-2">
          {place.socialLines.map((line) => (
            <li key={line.id} className="flex items-start justify-between gap-3">
              <span>
                {text(line.label, locale)} {line.quality === "simplified" ? <QualityBadge quality="simplified" /> : null}
              </span>
              <span className="tabular-nums">{formatMoney(line.amount, place.currency, locale, 2)}</span>
            </li>
          ))}
          {place.rulesets.map((ruleset) => (
            <li key={ruleset.id} className="border-t border-border pt-2">
              <div className="flex justify-between gap-3 font-medium">
                <span>{text(ruleset.name, locale)}</span>
                <span className="tabular-nums">{formatMoney(ruleset.payable, place.currency, locale, 2)}</span>
              </div>
              {ruleset.noIncomeTax ? <p className="text-xs text-muted-foreground">{t("none")}</p> : null}
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {ruleset.lines
                  .filter((line) => line.kind !== "income_tax")
                  .map((line) => (
                    <li key={line.id} className="flex justify-between gap-3">
                      <span>
                        {ledgerSign(line.kind)} {text(line.label, locale)}
                      </span>
                      <span className="tabular-nums">{formatMoney(line.amount, place.currency, locale, 2)}</span>
                    </li>
                  ))}
                {!ruleset.noIncomeTax ? (
                  <li className="flex justify-between gap-3">
                    <span>{t("taxable")}</span>
                    <span className="tabular-nums">{formatMoney(ruleset.taxableIncome, place.currency, locale, 2)}</span>
                  </li>
                ) : null}
              </ul>
            </li>
          ))}
        </ul>
        {place.limitations.length > 0 ? (
          <div className="mt-3">
            <p className="text-xs uppercase tracking-[0.14em]">{t("limitations")}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              {place.limitations.map((item, index) => (
                <li key={index}>{text(item, locale)}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </details>
      ) : null}
      </div>
    </article>
  );
}

function BasketNote({
  label,
  monthly,
  rent,
  takeHome,
  currency,
  asOf,
  locale,
}: {
  label: string;
  monthly: number | null;
  rent: number | null;
  takeHome: number | null;
  currency: string;
  asOf: string | null;
  locale: Locale;
}) {
  const t = useTranslations("col");
  const share = rent != null && takeHome != null && takeHome > 0 ? formatPercent(rent / takeHome, locale) : null;
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums">
        {monthly == null ? "—" : formatMoney(monthly, currency, locale)}
      </p>
      <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{t("known")}</p>
      {asOf ? <p className="mt-2 text-xs text-muted-foreground">{t("asOf", { date: formatDay(asOf, locale) })}</p> : null}
      {share ? <p className="mt-2 text-sm">{t("rentShare", { share })}</p> : null}
    </div>
  );
}
