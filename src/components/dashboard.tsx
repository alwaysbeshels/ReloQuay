"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationField } from "@/components/location-field";
import { Link } from "@/i18n/navigation";
import { daysUntil, formatDay, formatMoney, formatNumber, formatPercent, movePhase } from "@/lib/format";
import type {
  ChecklistView,
  ColQuality,
  Country,
  EstimateResponse,
  ExampleMove,
  Gap,
  Locale,
  Localized,
  PlaceTaxResult,
  RentTier,
  TaxLine,
} from "@/lib/types";

type SavedPlan = {
  id: string;
  originCityId: string | null;
  destinationCityId: string | null;
  moveDate: string | null;
  grossAnnual: number | null;
  destinationGrossAnnual: number | null;
  useDestinationGross: boolean;
  rentTier: string;
  checklist: Record<string, boolean>;
};

const RENT_TIERS: RentTier[] = ["rent_1br_typical", "rent_1br_asking", "rent_3br_typical"];
const CATEGORIES = ["documents", "status", "housing", "money", "health", "admin", "arrival", "work"];

function text(value: Localized, locale: Locale) {
  return value[locale];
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
  const [examples, setExamples] = useState<ExampleMove[]>([]);
  const [planId, setPlanId] = useState<string | null>(null);
  const [originId, setOriginId] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [moveDate, setMoveDate] = useState("");
  const [gross, setGross] = useState("");
  const [offer, setOffer] = useState("");
  const [useOffer, setUseOffer] = useState(false);
  const [rentTier, setRentTier] = useState<RentTier>("rent_1br_typical");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [bootError, setBootError] = useState(false);
  const [estimateError, setEstimateError] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [saved, setSaved] = useState(false);
  const hydrated = useRef(false);
  const dirty = useRef(false);
  const planRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [locationResponse, exampleResponse, planResponse] = await Promise.all([
          fetch("/api/v1/locations"),
          fetch("/api/v1/examples"),
          fetch("/api/v1/plans"),
        ]);
        if (!locationResponse.ok || !exampleResponse.ok || !planResponse.ok) throw new Error("boot");
        const locationBody = (await locationResponse.json()) as { countries: Country[] };
        const exampleBody = (await exampleResponse.json()) as { examples: ExampleMove[] };
        const planBody = (await planResponse.json()) as { plans: SavedPlan[] };
        if (cancelled) return;
        setCountries(locationBody.countries);
        setExamples(exampleBody.examples);
        const plan = planBody.plans[0];
        if (plan) {
          planRef.current = plan.id;
          setPlanId(plan.id);
          setOriginId(plan.originCityId);
          setDestinationId(plan.destinationCityId);
          setMoveDate(plan.moveDate ?? "");
          setGross(plan.grossAnnual == null ? "" : String(plan.grossAnnual));
          setOffer(plan.destinationGrossAnnual == null ? "" : String(plan.destinationGrossAnnual));
          setUseOffer(plan.useDestinationGross);
          if (RENT_TIERS.includes(plan.rentTier as RentTier)) setRentTier(plan.rentTier as RentTier);
          setChecks(plan.checklist ?? {});
        }
        hydrated.current = true;
      } catch {
        if (!cancelled) setBootError(true);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!originId || !destinationId) {
      setEstimate(null);
      return;
    }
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
            grossAnnual: grossAnnual != null && Number.isFinite(grossAnnual) ? grossAnnual : null,
            destinationGrossAnnual:
              destinationGrossAnnual != null && Number.isFinite(destinationGrossAnnual) ? destinationGrossAnnual : null,
            useDestinationGross: useOffer,
            rentTier,
          }),
        });
        if (!response.ok) throw new Error("estimate");
        setEstimate((await response.json()) as EstimateResponse);
      } catch {
        setEstimateError(true);
      } finally {
        setEstimating(false);
      }
    }, 250);
    return () => window.clearTimeout(handle);
  }, [originId, destinationId, gross, offer, useOffer, rentTier]);

  useEffect(() => {
    if (!hydrated.current || !dirty.current) return;
    const handle = window.setTimeout(async () => {
      const payload = {
        originCityId: originId || null,
        destinationCityId: destinationId || null,
        moveDate: moveDate || null,
        grossAnnual: gross.trim() === "" ? null : Number(gross),
        destinationGrossAnnual: offer.trim() === "" ? null : Number(offer),
        useDestinationGross: useOffer,
        rentTier,
      };
      const current = planRef.current;
      const response = await fetch(current ? `/api/v1/plans/${current}` : "/api/v1/plans", {
        method: current ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) return;
      const body = (await response.json()) as { plan: SavedPlan };
      planRef.current = body.plan.id;
      setPlanId(body.plan.id);
      setSaved(true);
    }, 400);
    return () => window.clearTimeout(handle);
  }, [originId, destinationId, moveDate, gross, offer, useOffer, rentTier]);

  function mark(next: () => void) {
    dirty.current = true;
    setSaved(false);
    next();
  }

  function applyExample(example: ExampleMove) {
    mark(() => {
      setOriginId(example.originCityId);
      setDestinationId(example.destinationCityId);
      setGross(String(example.grossAnnual));
      setMoveDate(example.moveDate);
      setUseOffer(false);
      setOffer("");
      setRentTier("rent_1br_typical");
    });
  }

  async function resetPlan() {
    if (planRef.current) {
      await fetch(`/api/v1/plans/${planRef.current}`, { method: "DELETE" });
    }
    planRef.current = null;
    setPlanId(null);
    setOriginId(null);
    setDestinationId(null);
    setMoveDate("");
    setGross("");
    setOffer("");
    setUseOffer(false);
    setRentTier("rent_1br_typical");
    setChecks({});
    setEstimate(null);
    setSaved(false);
    dirty.current = false;
  }

  async function toggleItem(item: ChecklistView, done: boolean) {
    setChecks((current) => ({ ...current, [item.id]: done }));
    let id = planRef.current;
    if (!id) {
      dirty.current = true;
      const response = await fetch("/api/v1/plans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          originCityId: originId,
          destinationCityId: destinationId,
          moveDate: moveDate || null,
          grossAnnual: gross.trim() === "" ? null : Number(gross),
          rentTier,
        }),
      });
      if (!response.ok) return;
      const body = (await response.json()) as { plan: SavedPlan };
      id = body.plan.id;
      planRef.current = id;
      setPlanId(id);
    }
    await fetch(`/api/v1/plans/${id}/checklist`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId: item.id, done }),
    });
  }

  const days = moveDate ? daysUntil(moveDate) : null;
  const phase = days == null ? null : movePhase(days);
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
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-md bg-foreground font-display text-[11px] font-semibold tracking-tight text-background">RQ</span>
            <div>
              <p className="font-display text-xl leading-none tracking-tight">{t("brand")}</p>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("tagline")}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {saved ? <span className="text-xs text-muted-foreground">{t("states.saved")}</span> : null}
            <div className="flex rounded-full border border-border bg-background p-0.5 text-sm">
              <Link
                href="/"
                locale="fr"
                className={`rounded-full px-3 py-1 ${locale === "fr" ? "bg-foreground text-background" : ""}`}
                hrefLang="fr"
              >
                {t("locale.fr")}
              </Link>
              <Link
                href="/"
                locale="en"
                className={`rounded-full px-3 py-1 ${locale === "en" ? "bg-foreground text-background" : ""}`}
                hrefLang="en"
              >
                {t("locale.en")}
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
            {planId ? (
              <Button variant="outline" onClick={() => void resetPlan()}>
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
        </section>

        <section className="mt-14">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{t("move.kicker")}</p>
          <h2 className="mt-2 font-display text-4xl tracking-tight">{t("move.title")}</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-[16rem_1fr]">
            <div>
              <Label htmlFor="move-date">{t("move.date")}</Label>
              <Input
                id="move-date"
                type="date"
                className="mt-1.5 h-11 bg-card"
                value={moveDate}
                onChange={(event) => mark(() => setMoveDate(event.target.value))}
              />
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              {days == null ? (
                <p className="text-sm text-muted-foreground">{t("move.empty")}</p>
              ) : (
                <>
                  <p className="font-display text-5xl tabular-nums tracking-tight">
                    {days >= 0 ? t("move.days", { count: days }) : t("move.past", { count: Math.abs(days) })}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatDay(moveDate, locale)}
                    {days > 0 ? ` · ${t("move.weeks", { count: Math.max(1, Math.round(days / 7)) })}` : ""}
                  </p>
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
                  <Label htmlFor="offer">{t("money.offer")}</Label>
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
                    locale={locale}
                  />
                  <PayCard
                    title={text(estimate.destination.label, locale)}
                    tone="destination"
                    result={estimate.tax.destination}
                    locale={locale}
                  />
                </div>
              ) : null}
              {estimate?.tax ? (
                <div className="mt-4 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
                  <p className="tabular-nums">
                    {t("money.rate", {
                      from: estimate.fx.from,
                      to: estimate.fx.to,
                      rate: formatNumber(estimate.fx.rate, locale, 4),
                    })}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {fxSourceLabel(estimate.fx.source, t)} · {t("money.asOf", { date: formatDay(estimate.fx.asOf, locale) })}
                  </p>
                  <p className="mt-2">{estimate.tax.destinationGrossIsConverted ? t("money.converted") : t("money.offerUsed")}</p>
                  {estimate.tax.origin.gaps.length + estimate.tax.destination.gaps.length > 0 ? (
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
          <div className="mt-4 flex flex-wrap gap-2">
            {RENT_TIERS.map((tier) => (
              <Button
                key={tier}
                variant={rentTier === tier ? "default" : "outline"}
                onClick={() => mark(() => setRentTier(tier))}
              >
                {tier === "rent_1br_typical" ? t("col.typical") : tier === "rent_1br_asking" ? t("col.asking") : t("col.three")}
              </Button>
            ))}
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

function fxSourceLabel(source: EstimateResponse["fx"]["source"], t: ReturnType<typeof useTranslations>) {
  if (source === "live") return t("money.live");
  if (source === "cache") return t("money.cache");
  if (source === "fallback") return t("money.fallback");
  return t("money.identity");
}

function PayCard({
  title,
  tone,
  result,
  locale,
}: {
  title: string;
  tone: "origin" | "destination";
  result: PlaceTaxResult;
  locale: Locale;
}) {
  const t = useTranslations("money");
  const place = result;
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className={`h-1.5 ${tone === "origin" ? "bg-origin" : "bg-dest"}`} />
      <div className="p-4">
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      <p className="mt-2 font-display text-3xl tabular-nums tracking-tight break-words sm:text-4xl">
        {formatMoney(place.takeHome, place.currency, locale)}
      </p>
      {place.rulesets.some((ruleset) => ruleset.noIncomeTax) ? (
        <p className="mt-2 text-sm">{t("none")}</p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t("monthly")} {formatMoney(place.monthlyTakeHome, place.currency, locale)} · {t("effective")}{" "}
        {formatPercent(place.effectiveRate, locale)}
      </p>
      <dl className="mt-4 space-y-1 text-sm tabular-nums">
        <div className="flex justify-between gap-3">
          <dt>{t("grossRow")}</dt>
          <dd>{formatMoney(place.grossAnnual, place.currency, locale, 2)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{t("incomeTax")}</dt>
          <dd>{formatMoney(place.incomeTax, place.currency, locale, 2)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{t("social")}</dt>
          <dd>{formatMoney(place.social, place.currency, locale, 2)}</dd>
        </div>
      </dl>
      {!place.complete ? <p className="mt-3 text-xs text-warn">{t("incomplete")}</p> : null}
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
