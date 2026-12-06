# ReloQuay

[Français](README.md)

ReloQuay compares two cities before a move. You pick origin and destination at the level that matters: **country → first-level division** (province, state, emirate, canton, region, prefecture — whatever that country uses) **→ city**. The dashboard shows cost of living, take-home pay after tax at every level that has rules, a move countdown, and a checklist that changes with the destination country.

The seed includes two moves: Montreal, Quebec, Canada → Dubai, Dubai emirate, United Arab Emirates; and Montreal → San Jose (Silicon Valley), California, United States. The interface defaults to French. English is at `/en`.

This is not a tax return, and it is not tax, legal, or immigration advice.

## Run it locally

Node.js 22 or newer. SQLite ships with Node, so nothing native has to compile.

```bash
npm install && npm run dev
```

The app listens on [http://127.0.0.1:4327](http://127.0.0.1:4327).

| Command | What it does |
| --- | --- |
| `npm test` | Tax engine, the place hierarchy, and both example moves |
| `npm run lint` | ESLint |
| `npm run build` | Production build |

No account and no API key. Exchange rates come from a public feed; if it does not answer, `data/fx/fallback.json` (rates of 29 November 2026) is used. The current move (cities, salary, date, checked boxes) stays in the browser, under the key `reloquay.plan`. Another visitor has their own.

## Stack

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, next-intl, Vitest, and SQLite through `node:sqlite`.

Reference data stays as JSON under `data/`. It can be read, diffed, and extended without a migration. SQLite only holds today's FX cache, in `data/runtime/reloquay.db`, which is not committed. No Docker. `npm install && npm run dev` is the setup.

## Architecture

```mermaid
flowchart LR
  subgraph browser
    UI[Dashboard FR / EN]
  end
  subgraph next [Next.js]
    API["/api/v1"]
    Engine[Tax engine]
    Places[Places]
    Baskets[Cost of living]
    FX[FX]
    List[Checklist]
  end
  subgraph files [data/]
    Tax[tax/year/*.json]
    Loc[locations/*.json]
    Col[col/*.json]
    Check[checklists/items.json]
    Rates[fx/fallback.json]
  end
  DB[(Local SQLite)]
  Live[Public FX feed]

  UI --> API
  API --> Engine
  API --> Places
  API --> Baskets
  API --> FX
  API --> List
  Engine --> Tax
  Places --> Loc
  Baskets --> Col
  List --> Check
  FX --> Live
  FX --> Rates
  API --> DB
```

An estimate always takes the same path.

```mermaid
sequenceDiagram
  participant UI
  participant API as POST /api/v1/estimate
  participant Places
  participant FX
  participant Tax
  participant Basket
  UI->>API: cities, gross, rent tier
  API->>Places: city → division → country
  API->>FX: origin currency to destination currency
  API->>Tax: country rules, then division rules
  API->>Basket: snapshot for each city
  API-->>UI: take-home, sourced lines, checklist, data gaps
```

Tax is not hardcoded per country. The engine applies, in this order, whatever the files declare:

1. Employee contributions on gross, at every level that defines them.
2. Contributions flagged as deductible reduce the shared income base (the enhanced CPP/QPP slice).
3. For each ruleset: its own deductions, brackets, non-refundable credits, décote, abatement, surtax (on tax after credits), reduction, health premium, extra tax.
4. Take-home = gross − income tax − contributions.

```mermaid
flowchart TD
  City[Chosen city] --> Country{Country file for the year?}
  Country -->|no| GapCountry[Gap: no country tax]
  Country -->|yes| Policy{divisionIncomeTax}
  Policy -->|none| CountryOnly[Country calculation only]
  Policy -->|required| Division{Division file?}
  Division -->|yes| Full[Country + division]
  Division -->|no| Partial[Country only, take-home too high, gap shown]
```

A country with no personal income tax, such as the UAE, says so in the file (`divisionIncomeTax: "none"`). A US state with no file is not treated as a zero rate: the dashboard says the level is missing. Texas, Washington, and Florida have an explicit zero file.

## Boundary for a job-application tracker

ReloQuay does not store applications, interviews, or resumes. The dashboard move lives in the browser. Another project can still read a plan stored on the machine through the API:

- `GET /api/v1/extension` describes the contract (version 1, read-only).
- `GET /api/v1/relocation-context?planId=` returns the cities, the date, the gross amounts, and take-home.

The types live in `src/lib/extensions/job-tracker.ts`. A tracker should depend on that module and these routes, not on the UI.

```mermaid
flowchart LR
  ReloQuay[ReloQuay]
  Tracker[Job tracker, separate repository]
  ReloQuay -->|GET /api/v1/relocation-context| Tracker
```

## Data model

### Places — `data/locations/{code}.json`

One file per country. No country pair is hardcoded.

| Field | Meaning |
| --- | --- |
| `code`, `iso3`, `name`, `currency` | Country |
| `divisionLabel` | The right word: province, state, emirate, canton… |
| `divisionCoverage` | `complete` or `partial`, plus a note |
| `divisions[].code`, `iso`, `type` | First-level division |
| `divisions[].cities[]` | Stable `id`, FR/EN names, aliases, metro, latitude, longitude |

City ids look like `{country}-{division}-{slug}`: `ca-qc-montreal`, `ae-du-dubai`, `us-ca-sanjose`. San Jose carries the alias "Silicon Valley".

### Cost of living — `data/col/{cityId}.json`

A provider reads these files (`src/lib/col/load.ts`). Add another provider beside it; the UI does not change.

Each line has a `quality`:

| Value | Meaning |
| --- | --- |
| `official` | Published by the office that measures it |
| `official_rounded` | The same figure, rounded |
| `published_secondary` | Taken from a dated publication that cites another source |
| `sample` | A placeholder. The UI badges it. It is not a measurement |

Rent ids are stable: `rent_1br_typical`, `rent_1br_asking`, `rent_3br_typical`. Other lines use `basket: "baseline"`. A missing line stays missing. Dubai keeps a published ex-rent total instead of an invented grocery split.

Copy `data/col/_template.json`. Files whose names start with `_` are not loaded as cities.

### Tax — `data/tax/{year}/{id}.json`

The active year is `data/tax/index.json` (`defaultTaxYear`, 2026). One file is one level (country, or division). `profiles.single` is one person, one employment income. A `married` profile can be added later without changing the engine.

Contributions, deductions, brackets, credits, abatement, décote, surtax, and the health premium are data. Sources (title, URL, retrieval date) sit in the file.

### FX — `data/fx/fallback.json`

Currency units per 1 USD. The dirham is at the official peg of 3.6725 per dollar. The live feed is [fawazahmed0/currency-api](https://github.com/fawazahmed0/currency-api), with no key.

### Checklist — `data/checklists/items.json`

Each item has a `when`: always, international, same country, division change, origin country or division, destination country or division. Present conditions are combined. Ejari appears only for the emirate of Dubai. Abu Dhabi has its own line.

### Move — browser

Cities, date, gross amounts, rent tier, and checked boxes live in `localStorage` (`reloquay.plan`). Each browser has its own move. None of that is sent to the server.

## Add a city

1. Add the city in `data/locations/{country}.json`, under the right division. Add the country file if it does not exist: the loader reads every JSON in the folder.
2. Optionally add `data/col/{id}.json` from the template. Without it, the dashboard says there is no basket and prints the path.
3. If the country requires division tax (`divisionIncomeTax: "required"`) and the division has no file, take-home is computed without that level and the gap is shown. To say "zero", add a `noIncomeTax` file, as Texas does.

## Add a tax year

Copy `data/tax/2026/` to `data/tax/2027/`, correct the amounts and the sources, point `defaultTaxYear` at it, and add a case in `tests/tax-engine.test.ts`. The engine stays as it is.

## What the figures cover, and the gaps

Covered for 2026, single filer, employment income, basic credits:

- Canadian federal tax, including the 16.5% Quebec abatement. Quebec, Ontario (surtax, reduction, health premium), British Columbia, Alberta.
- CPP outside Quebec, QPP in Quebec, Employment Insurance (reduced rate in Quebec), QPIP.
- US federal tax (standard deduction, Social Security, Medicare, Additional Medicare Tax). California (brackets, SDI). Texas, Washington, and Florida at an explicit zero.
- UAE: no personal income tax, ILOE premium of AED 5 or AED 10 a month. The tier uses gross ÷ 12 as a stand-in for basic salary.
- France: official 2026 income-tax scale, 10% expense deduction, and single-filer décote, which tax 2025 income (the latest enacted scale as of 29 November 2026). Employee social contributions are a flat 22% marked simplified. Regions do not levy personal income tax.

Known gaps:

- No spouse, no children, no refundable credits (Quebec solidarity, GST, Canada workers benefit, Ontario Trillium, California renter's credit).
- The British Columbia tax reduction is not modelled, so modest incomes there are overtaxed.
- The combined QPP rate (6.30%, maximum $4,479.30) is official. The 5.30 / 1.00 split between the creditable base and the deductible first additional contribution is a planning assumption parallel to the CPP. The Quebec file says so.
- 2026 EI (1.63% and 1.30%, ceiling $68,900) is taken from CRA payroll parameters as compiled on 23 November 2026. The resulting maximums are tested.
- Many cities have no basket, and many divisions have no tax file (New York, Halifax, Berlin, London…). The UI shows that instead of inventing a rate.
- Montreal: CMHC rents for October 2025 and the Statistics Canada experimental asking rent (1 April 2026), STM fare as of 1 July 2026. Groceries, utilities, and internet are samples.
- San Jose: Numbeo snapshot of 1 June 2026 as published by Expatica. Secondary, crowdsourced.
- Dubai: Numbeo figures published by DMCC on 24 August 2026. The ex-rent total is not split.
- Toronto and Paris are entirely sample data, so the badge is visible.
- Fallback exchange rates are from 29 November 2026.

## Main sources

- [CRA, 2026 federal rates](https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html)
- [CRA, T4127 payroll formulas, 1 January 2026 edition](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/payroll-deductions-t4127-payroll-deductions-formulas/t4127-jan-122nd-edition-effective-january-1-2026/t4127-jan-payroll-deductions-formulas-computer-programs.html)
- [Revenu Québec, 2026 rates](https://www.revenuquebec.ca/fr/citoyens/declaration-de-revenus/produire-votre-declaration-de-revenus/taux-dimposition/)
- [IRS Revenue Procedure 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf)
- [California FTB, 2026 indexing](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)
- [UAE government portal, taxation](https://u.ae/en/information-and-services/finance-and-investment/taxation)
- [Service-Public, 2026 scale](https://www.service-public.gouv.fr/particuliers/actualites/A18045)

Every file under `data/tax` and `data/col` carries its own URLs and retrieval date.

## License

MIT. See [LICENSE](LICENSE).
