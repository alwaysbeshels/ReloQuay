# ReloQuay

[English](README.en.md)

ReloQuay compare deux villes avant un déménagement. On choisit l'origine et la destination au découpage qui compte vraiment : **pays → division de premier niveau** (province, État, émirat, canton, région, préfecture, ce que le pays utilise) **→ ville**. Le tableau montre le coût de la vie, le salaire net après l'impôt de chaque échelon, un compte à rebours, et une liste de démarches qui change avec le pays d'arrivée.

Deux trajets sont dans le jeu de départ : Montréal, Québec, Canada → Dubaï, émirat de Dubaï, Émirats arabes unis ; et Montréal → San José (Silicon Valley), Californie, États-Unis. L'interface est en français par défaut, et en anglais sur `/en`.

Ce n'est pas une déclaration de revenus, ni un avis fiscal, juridique ou d'immigration.

## Lancer en local

Il faut Node.js 22 ou plus récent (SQLite est fourni par Node, sans compilation native).

```bash
npm install && npm run dev
```

L'application écoute sur [http://127.0.0.1:4327](http://127.0.0.1:4327).

| Commande | Rôle |
| --- | --- |
| `npm test` | Moteur d'impôt, hiérarchie des lieux, les deux trajets d'exemple |
| `npm run lint` | ESLint |
| `npm run build` | Build de production |

Aucun compte, aucune clé d'API. Les taux de change viennent d'un flux public ; s'il ne répond pas, le fichier `data/fx/fallback.json` (cours du 29 novembre 2026) prend le relais. Le trajet en cours (villes, salaire, date, cases cochées) reste dans le navigateur, sous la clé `reloquay.plan`. Un autre visiteur a le sien.

## Pile

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, next-intl, Vitest, et SQLite via `node:sqlite`.

Les données de référence restent des fichiers JSON dans `data/`. On les relit, on les diff, on en ajoute un sans migration. SQLite ne garde que le cache de change du jour, dans `data/runtime/reloquay.db`, qui n'est pas versionné. Pas de Docker : `npm install && npm run dev` suffit.

## Architecture

```mermaid
flowchart LR
  subgraph navigateur
    UI[Tableau FR / EN]
  end
  subgraph next [Next.js]
    API["/api/v1"]
    Moteur[Moteur d'impôt]
    Lieux[Lieux]
    Paniers[Coût de la vie]
    FX[Change]
    Liste[Liste de démarches]
  end
  subgraph fichiers [data/]
    Tax[tax/année/*.json]
    Loc[locations/*.json]
    Col[col/*.json]
    Check[checklists/items.json]
    Rates[fx/fallback.json]
  end
  DB[(SQLite local)]
  Live[Flux de change public]

  UI --> API
  API --> Moteur
  API --> Lieux
  API --> Paniers
  API --> FX
  API --> Liste
  Moteur --> Tax
  Lieux --> Loc
  Paniers --> Col
  Liste --> Check
  FX --> Live
  FX --> Rates
  API --> DB
```

Un estimé suit toujours le même chemin.

```mermaid
sequenceDiagram
  participant UI
  participant API as POST /api/v1/estimate
  participant Lieux
  participant FX
  participant Impôt
  participant Panier
  UI->>API: villes, brut, palier de loyer
  API->>Lieux: ville → division → pays
  API->>FX: devise d'origine vers devise d'arrivée
  API->>Impôt: règles du pays, puis de la division
  API->>Panier: instantané de chaque ville
  API-->>UI: net, lignes sourcées, liste, trous de données
```

L'impôt n'est pas codé par pays. Le moteur applique, dans cet ordre, ce que les fichiers déclarent :

1. Cotisations salariales, sur le brut, à chaque échelon qui en a.
2. Les cotisations marquées déductibles réduisent l'assiette commune (partie bonifiée du RPC/RRQ).
3. Pour chaque jeu de règles : déductions propres, barème, crédits non remboursables, décote, abattement, surtaxe (sur l'impôt après crédits), réduction, contribution-santé, impôt additionnel.
4. Net = brut − impôt − cotisations.

```mermaid
flowchart TD
  Ville[Ville choisie] --> Pays{Fichier pays pour l'année ?}
  Pays -->|non| TrouPays[Trou : pas d'impôt pays]
  Pays -->|oui| Politique{divisionIncomeTax}
  Politique -->|none| Calcul[Calcul pays seulement]
  Politique -->|required| Division{Fichier de la division ?}
  Division -->|oui| Complet[Pays + division]
  Division -->|non| Partiel[Pays seulement, net trop haut, trou affiché]
```

Un pays sans impôt sur le revenu, comme les Émirats, le dit dans le fichier (`divisionIncomeTax: "none"`). Un État américain sans fichier n'est pas traité comme un impôt à zéro : le tableau le signale. Le Texas, Washington et la Floride ont un fichier explicite à zéro.

## Frontière pour un suivi de candidatures

ReloQuay ne stocke ni candidatures, ni entretiens, ni CV. Le trajet du tableau est dans le navigateur. Un autre projet peut encore lire un plan posé sur la machine par l'API :

- `GET /api/v1/extension` décrit le contrat (version 1, lecture seule).
- `GET /api/v1/relocation-context?planId=` renvoie les villes, la date, les bruts et les nets.

Les types vivent dans `src/lib/extensions/job-tracker.ts`. Le suivi dépend de ce module et de ces routes, pas des composants.

```mermaid
flowchart LR
  ReloQuay[ReloQuay]
  Tracker[Suivi de candidatures, autre dépôt]
  ReloQuay -->|GET /api/v1/relocation-context| Tracker
```

## Modèle de données

### Lieux — `data/locations/{code}.json`

Un fichier par pays. Rien n'est câblé pour une paire de pays.

| Champ | Sens |
| --- | --- |
| `code`, `iso3`, `name`, `currency` | Pays |
| `divisionLabel` | Le mot juste : province, État, émirat, canton… |
| `divisionCoverage` | `complete` ou `partial`, avec une note |
| `divisions[].code`, `iso`, `type` | Premier niveau administratif |
| `divisions[].cities[]` | `id` stable, noms FR/EN, alias, métro, latitude, longitude |

L'identifiant de ville est `{pays}-{division}-{slug}`, par exemple `ca-qc-montreal`, `ae-du-dubai`, `us-ca-sanjose`. San José porte l'alias « Silicon Valley ».

### Coût de la vie — `data/col/{cityId}.json`

Un fournisseur lit ces fichiers (`src/lib/col/load.ts`). On en ajoute un autre en l'enregistrant à côté, sans toucher à l'interface.

Chaque ligne a un `quality` :

| Valeur | Sens |
| --- | --- |
| `official` | Chiffre publié par l'organisme qui le mesure |
| `official_rounded` | Le même, arrondi |
| `published_secondary` | Repris d'une publication qui cite une autre source, datée |
| `sample` | Exemple. Le tableau le badge. Ce n'est pas une mesure |

Les loyers utilisent des identifiants stables : `rent_1br_typical`, `rent_1br_asking`, `rent_3br_typical`. Le reste du panier est `basket: "baseline"`. Une ligne absente reste absente : Dubaï a un total hors loyer publié, pas une épicerie inventée pour remplir la colonne.

Le modèle est `data/col/_template.json`. Les fichiers qui commencent par `_` ne sont pas chargés comme des villes.

### Impôt — `data/tax/{année}/{id}.json`

L'année active est `data/tax/index.json` (`defaultTaxYear`, 2026). Un fichier = un échelon (pays, ou division). Le profil `profiles.single` décrit une personne seule avec un seul revenu d'emploi. Un profil `married` pourra s'ajouter plus tard sans changer le moteur.

Les cotisations, déductions, tranches, crédits, abattement, décote, surtaxe et contribution-santé sont des données. Les sources (titre, URL, date de consultation) sont dans le fichier.

### Change — `data/fx/fallback.json`

Unités de devise pour 1 USD. Le dirham est au cours officiel de 3,6725 pour 1 dollar. Le flux vivant est [fawazahmed0/currency-api](https://github.com/fawazahmed0/currency-api), sans clé.

### Démarches — `data/checklists/items.json`

Chaque entrée a un `when` : toujours, international, même pays, changement de division, pays ou division d'origine, pays ou division d'arrivée. Les conditions présentes s'additionnent. Ejari n'apparaît que pour l'émirat de Dubaï ; Abou Dhabi a sa propre ligne.

### Trajet — navigateur

Villes, date, bruts, palier de loyer et cases cochées sont dans `localStorage` (`reloquay.plan`). Chaque navigateur a son trajet. Rien de tout cela n'est envoyé au serveur.

## Ajouter une ville

1. Ajouter la ville dans `data/locations/{pays}.json`, sous la bonne division. Créer le pays s'il n'existe pas : le chargeur lit tous les JSON du dossier.
2. Optionnel : `data/col/{id}.json` à partir du modèle. Sans ce fichier, le tableau dit qu'il n'y a pas de panier et indique le chemin.
3. Si le pays impose un impôt de division (`divisionIncomeTax: "required"`) et que la division n'a pas de fichier, le net est calculé sans cet échelon et le trou est affiché. Pour dire « zéro », il faut un fichier `noIncomeTax`, comme le Texas.

## Ajouter une année d'impôt

Copier `data/tax/2026/` vers `data/tax/2027/`, corriger les montants et les sources, pointer `defaultTaxYear`, et ajouter un cas dans `tests/tax-engine.test.ts`. Le moteur ne change pas.

## Ce que les chiffres couvrent, et les trous

Couvert pour 2026, personne seule, revenu d'emploi, crédits de base :

- Canada fédéral, avec l'abattement du Québec de 16,5 %. Québec, Ontario (surtaxe, réduction, contribution-santé), Colombie-Britannique, Alberta.
- RPC hors Québec, RRQ au Québec, assurance-emploi (taux réduit au Québec), RQAP.
- États-Unis fédéral (déduction forfaitaire, Social Security, Medicare, Additional Medicare Tax). Californie (barème, SDI). Texas, Washington et Floride à zéro, explicitement.
- Émirats : pas d'impôt sur le revenu, prime ILOE de 5 ou 10 AED par mois. Le palier utilise le brut ÷ 12 comme approximation du salaire de base.
- France : barème, abattement de 10 % et décote officiels de l'impôt payé en 2026 sur les revenus de 2025 (dernier barème voté au 29 novembre 2026). Les cotisations salariales sont un taux forfaitaire de 22 %, marqué « simplifié ». Les régions ne lèvent pas d'impôt sur le revenu.

Trous assumés :

- Pas de conjoint, pas d'enfant, pas de crédits remboursables (solidarité, TPS, allocation canadienne pour les travailleurs, Trillium, crédit de loyer californien).
- La réduction d'impôt de la Colombie-Britannique n'est pas modélisée : les revenus modestes y sont trop imposés.
- Le taux combiné du RRQ (6,30 %, maximum 4 479,30 $) est officiel. Le partage 5,30 / 1,00 entre la base (crédit) et la première cotisation supplémentaire (déduction) est une hypothèse de planification, calquée sur le RPC. Le fichier québécois le dit.
- L'assurance-emploi 2026 (1,63 % et 1,30 %, plafond 68 900 $) est reprise des paramètres de paie de l'ARC tels que compilés le 23 novembre 2026. Les maximums qui en découlent sont testés.
- Beaucoup de villes n'ont pas de panier, et beaucoup de divisions n'ont pas de fichier d'impôt (New York, Halifax, Berlin, Londres…). L'interface le montre au lieu d'inventer un taux.
- Montréal : loyers SCHL d'octobre 2025 et loyer demandé expérimental de Statistique Canada (1er avril 2026), titre STM au 1er juillet 2026. Épicerie, électricité et internet sont des exemples.
- San José : instantané Numbeo du 1er juin 2026 publié par Expatica. Source secondaire, participative.
- Dubaï : chiffres Numbeo publiés par DMCC le 24 août 2026. Le hors-loyer n'est pas découpé.
- Toronto et Paris sont entièrement des exemples, pour que le badge soit visible.
- Les taux de change du fichier de secours datent du 29 novembre 2026.

## Sources principales

- [ARC, taux fédéraux 2026](https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html)
- [ARC, formules de retenue T4127, édition du 1er janvier 2026](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/payroll-deductions-t4127-payroll-deductions-formulas/t4127-jan-122nd-edition-effective-january-1-2026/t4127-jan-payroll-deductions-formulas-computer-programs.html)
- [Revenu Québec, taux 2026](https://www.revenuquebec.ca/fr/citoyens/declaration-de-revenus/produire-votre-declaration-de-revenus/taux-dimposition/)
- [IRS, Revenue Procedure 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf)
- [FTB California, indexation 2026](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)
- [Portail du gouvernement des Émirats, fiscalité](https://u.ae/en/information-and-services/finance-and-investment/taxation)
- [Service-Public, barème 2026](https://www.service-public.gouv.fr/particuliers/actualites/A18045)

Chaque fichier de `data/tax` et de `data/col` porte ses propres URL et sa date de consultation.

## Licence

MIT. Voir [LICENSE](LICENSE).
