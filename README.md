# Retrofit IRR Checker

A 20-year business case for retrofitting commercial buildings with a **heat pump, PV and battery**, for both
**contracting** (the energy company invests, the owner pays nothing) and **owner financing** (the owner invests and
keeps a share of the result).

The point of the project is not only the calculation but **proof that the calculation is right**: every number the app
produces is reconciled against an independent Excel reference model, to the cent, on every test run, and the same
workbooks are recalculated in LibreOffice Calc as a second, real spreadsheet application.

- **Live model**: change an input and CAPEX, cashflows, IRR, NPV, payback, DSCR and CO₂ update instantly.
- **Answer first**: a verdict says whether the project is viable, from four checks: return, bank cover ratio (DSCR),
  payback within the term and a lower energy bill for the customer.
- **Owner offer**: the same case from the building owner's side (investment, roof lease, CO₂ levy avoided, tenant
  savings, plant transfer), printable as a one-page offer.
- **Explainable**: click any value in the cashflow table to see the rule that produced it.
- **Reconciled with Excel**: 25 reference scenarios, 844 values for a 20-year scenario, 20,116 values in total, all
  match to the cent, both in HyperFormula (an Excel-compatible formula engine) and in LibreOffice Calc.
- **Checked beyond the examples**: 500 random valid inputs must obey physical and financial rules (no more solar sold
  than the tenants use, no more heat than the heat pump can deliver, the loan repaid exactly), and 60 random inputs
  must match Excel as well.
- **Automated**: an n8n workflow re-runs the reconciliation whenever a scenario changes and emails a discrepancy report.

![Scenario workspace: verdict, key figures and cashflow charts](docs/screenshots/overview.png)

| | |
| --- | --- |
| ![Scenario list with verdict and Excel status](docs/screenshots/scenarios.png) | ![Offer from the building owner's side](docs/screenshots/owner-offer.png) |
| ![Cashflow table with the rule behind a value](docs/screenshots/cashflow-table.png) | ![Excel reconciliation result](docs/screenshots/excel-check.png) |

## Quick start

```bash
pnpm install
pnpm dev            # http://localhost:3000, no database setup needed
```

On first start the app creates an embedded PostgreSQL database (PGlite) in `.data/`. On the start page, click
**Load reference scenarios**, then **Reconcile all with Excel**.

```bash
pnpm reconcile                          # reconcile the 25 scenarios from the command line
pnpm reconcile --write reference-models # also write one .xlsx per scenario, open them in Excel
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Unit and integration tests (Vitest) |
| `pnpm test:e2e` | End-to-end tests (Playwright, production build, throwaway database) |
| `pnpm test:coverage` | Tests with coverage report |
| `pnpm check` | Type check, lint and all Vitest tests |
| `pnpm reconcile` | Reconcile the 25 scenarios against the reference workbook (HyperFormula) |
| `pnpm verify:libreoffice` | Recalculate the 25 workbooks in LibreOffice Calc (Docker) and compare every value |
| `pnpm n8n:setup` | Import and activate the n8n workflow in the local Docker n8n |
| `pnpm demo:n8n-failure` | Make n8n send a discrepancy email and a daily summary email (simulated engine bug, see below) |

## Testing

`pnpm check` runs the type check, lint and 302 unit and integration tests; `pnpm test:e2e` runs 11 browser tests.
[docs/TESTING.md](docs/TESTING.md) is a full walkthrough: every command, and every screen with the values to expect.

## How it is built

```
src/
  domain/       Pure calculation engine. No framework, no I/O.
    inputs.ts       Input registry: one definition drives validation, the form and the Excel input sheet
    model.ts        CAPEX, 20 yearly rows, metrics
    finance.ts      NPV, IRR (Newton + bisection fallback), annuity, payback, matching Excel conventions
    lineItems.ts    Every yearly line item with its unit and its rule in plain language
    plausibility.ts Soft checks (e.g. Netzentgelt above 20 ct/kWh, DSCR below 1.2)
    verdict.ts      Viable / needs work / not viable, from four checks
    ownerOffer.ts   The case from the building owner's side, derived from the model rows
    sensitivity.ts  One-at-a-time ±20 % sensitivity for the tornado chart
  excel/        Independent Excel reference model
    referenceModel.ts  Builds the workbook: Inputs, Capex, Model (one column per year), Summary
    evaluate.ts        Evaluates the workbook with HyperFormula, an Excel-compatible formula engine
    reconcile.ts       Compares engine and workbook cell by cell
    exportXlsx.ts      Writes the same workbook as .xlsx with live formulas
  scenarios/    The 25 reconciliation scenarios
  testing/      Seeded random inputs for the invariant and fuzz tests
  server/       Persistence (Drizzle + PostgreSQL), service layer, n8n notifier, HTTP helpers
  app/          Next.js pages, server actions and REST API
  components/   UI
n8n/            Exported n8n workflow, local SMTP credential, setup helper
tools/          LibreOffice Calc image used to recalculate the workbooks
tests/          Integration tests (real Postgres via PGlite, route handlers, webhook)
e2e/            Playwright tests
```

Design decisions:

- **The engine is pure TypeScript.** The same code runs in the browser (instant feedback while typing) and on the
  server (API, reconciliation). The UI never holds its own copy of a formula.
- **The Excel model is written separately from the engine.** Its formulas are spreadsheet formulas
  (`=in_pvKwp*in_pvSpecificYield*(1-in_pvDegradation)^E3`), not generated from the TypeScript code, so reconciling
  the two is a real cross-check. The exported `.xlsx` and the evaluated sheet are built from the same spec, so the
  file you open in Excel is exactly the one that was checked.
- **Validation at the edges.** Every write goes through one Zod schema; stored inputs are re-validated on read.
- **Thin route handlers.** Handlers parse the request, call the service and map errors to status codes in one place.
- **Zero-setup local database.** Without `DATABASE_URL` the app uses PGlite, which is real PostgreSQL compiled to
  WebAssembly. Integration tests use it in memory with the real migrations. With
  `docker compose up -d postgres` and `DATABASE_URL=postgres://retrofit:retrofit@localhost:5440/retrofit` the same
  migrations run against a PostgreSQL 16 server.

## Calculation rules

All money values are nominal euros, before tax. Year 0 is the investment; years 1–N are operation. `t = year − 1`.
Prices quoted in ct/kWh are divided by 100 to get euros.

### CAPEX

| Item | Rule |
| --- | --- |
| PV | `pvKwp × pvCostPerKwp` |
| Battery | `batteryKwh × batteryCostPerKwh` |
| Heat pump | `heatPumpKw × heatPumpCostPerKw` |
| Hardware subtotal | PV + battery + heat pump + container + installation |
| Planning | `hardware subtotal × planningRate` |
| Gross CAPEX | hardware subtotal + planning |
| Subsidy | `heat pump × heatPumpSubsidyRate` (BEG funding applies to the heat pump only) |
| Net CAPEX | gross CAPEX − subsidy |
| Debt / equity | `net CAPEX × debtShare` / the rest |
| Annuity | `−PMT(interestRate, loanTenorYears, debt)` |

### Energy balance (per year)

| Item | Rule |
| --- | --- |
| PV generation | `pvKwp × pvSpecificYield × (1 − pvDegradation)^t` |
| Heat from heat pump | `MIN(heatDemandKwh × heatPumpCoverage, heatPumpKw × 8,760 h)` (bivalent: the existing boiler covers the peak; a heat pump cannot deliver more than its rated output all year) |
| Heat pump electricity | heat from heat pump ÷ Jahresarbeitszahl |
| PV to heat pump | `MIN(heat pump electricity × hpPvShare, PV generation × pvSelfConsumptionRatio)` |
| PV sold to tenants | `MIN(PV generation × pvSelfConsumptionRatio − PV to heat pump, tenant demand)`: tenants cannot buy more than they use |
| PV used on site | PV to heat pump + PV sold to tenants |
| PV exported | PV generation − PV used on site (so any surplus the building cannot use is exported) |
| Heat pump grid electricity | heat pump electricity − PV to heat pump |

### Prices

| Item | Rule |
| --- | --- |
| Grid electricity | (energy price + Netzentgelt + Konzessionsabgabe + Stromsteuer + KWKG-Umlage + Offshore-Netzumlage + §19 StromNEV-Umlage) × (1 + escalation)^t |
| CO₂ price | `co2PriceStart + co2PriceStep × t` (€/t) |
| Gas incl. CO₂ | `gasPrice × (1 + gasEscalation)^t + CO₂ price × gasEmissionFactor ÷ 10` (€/t × t/MWh ÷ 10 = ct/kWh) |
| Tenant electricity, heat | sale price × (1 + inflation)^t (indexed every year) |
| Feed-in tariff | fixed for the whole term |

### Revenue, costs and result

| Item | Rule |
| --- | --- |
| Revenue | PV to tenants × tenant price + PV exported × feed-in tariff + heat × heat price, plus the transfer price (1 €) in the last contracting year |
| Operating costs | heat pump grid electricity × grid price + gross CAPEX × maintenanceRate × inflation factor + insurance and metering × inflation factor + roof lease (fixed, contracting only) |
| Operating result | revenue − operating costs |
| Operator share | owner financing: operating result × (1 − ownerYieldShare); contracting: 0 |
| CFADS | operating result − operator share |
| Interest | opening debt × interest rate, within the tenor |
| DSCR | CFADS ÷ debt service; empty after the loan is repaid |
| Project cashflow | year 0: −net CAPEX; then CFADS |
| Equity cashflow | year 0: −equity; then CFADS − debt service |

### Metrics

| Metric | Rule |
| --- | --- |
| IRR | rate at which NPV = 0. Newton's method; if it fails, the NPV is sampled from −99.99 % upwards and the root nearest the guess is refined, which also handles very high returns and cashflows with several sign changes. Empty if the cashflows never change sign |
| NPV | `CF₀ + Σ CFₜ ÷ (1 + discountRate)^t`, the same as Excel `=CF0 + NPV(rate, CF1:CFn)` |
| Payback | simple, undiscounted; interpolated inside the year the cumulative cashflow turns non-negative |
| DSCR | minimum and average over the years with debt service |
| Customer savings | energy cost without the retrofit (gas boiler + grid electricity) − energy cost with it (remaining boiler gas + heat bought + PV bought + remaining grid electricity) |
| CO₂ | gas × gas emission factor + grid electricity × grid emission factor, before and after |

## The offer this model follows

The two business models and their defaults follow what re-green publishes on [re-green.tech](https://www.re-green.tech/)
(read 25 November 2026):

| Published by re-green | In the model |
| --- | --- |
| Contracting: re-green invests, the owner invests €0 | `model = contracting`; the owner offer shows an investment of €0 |
| Fixed yearly lease (Pacht), independent of yield | `roofLease`, a fixed nominal cost line, not indexed |
| Lease, heat and electricity contracts run 20 years | `horizonYears = 20` (1–30 allowed) |
| At the end the plant passes to the owner for €1 | `transferPrice = 1`, booked in the last year |
| Owner financing: owner pays the CAPEX, 80 % of the returns | `model = ownerFinancing`, `ownerYieldShare = 0.8` |
| Bivalent heat pump covers about 90 % of the annual heat, the boiler stays | `heatPumpCoverage = 0.9`; the boiler's gas stays in the customer's bill |
| Tenant electricity at 15 ct/kWh, adjusted yearly for inflation | `tenantPrice = 15`, indexed with `inflationRate` |
| Prefabricated technical container | `containerCost` in the CAPEX |
| CO₂ factors: gas 0.201, electricity 0.380 t/MWh | `gasEmissionFactor = 0.201`, `gridEmissionFactor = 0.38` |
| CO₂ cost split 50/50 between landlord and tenant | `LANDLORD_CO2_COST_SHARE = 0.5` in the owner offer |

Two examples re-green publishes with inputs and result are automated tests (`src/domain/ownerOffer.test.ts`), so the
model is checked against figures it did not produce itself:

| Published example | Published result | Model |
| --- | --- | --- |
| Musterhaus office: 124 t CO₂ a year at 55 €/t, landlord's half | about €3,410 a year | €3,411 (within 1 %) |
| Office tenant: 50,000 kWh at 15 ct instead of 22 ct | about €3,500 a year | €3,500 |

Not modelled: the buy-out payment (Ablösebetrag) on early termination and the property value uplift, because
re-green does not publish how it calculates them.

## Excel reconciliation

For every scenario, `reconcileScenario` builds the reference workbook, evaluates it and compares:

- all 13 CAPEX items,
- all 41 yearly line items for every year,
- all 11 summary metrics.

Money and energy values must agree within half a cent; ratios (IRR, DSCR, CO₂ share) within 10⁻⁸. Formula errors
(`#NAME?`, `#DIV/0!`) fail the check too. The 25 scenarios in `src/scenarios/reconciliationSet.ts` are chosen to hit
every branch: both business models, no debt, 100 % debt, zero interest, one-year and 25-year terms, no PV, no heat
pump, the `MIN()` cap, falling prices, DSCR below 1 and a loss-making project without an IRR.

### Three engines, one answer

| Engine | Where it runs | How |
| --- | --- | --- |
| TypeScript engine | App, API, tests | `src/domain/model.ts` |
| HyperFormula | Every test run, `pnpm reconcile`, the Excel check in the app | Evaluates the workbook spec in-process |
| LibreOffice Calc | `pnpm verify:libreoffice`, CI | Opens each exported `.xlsx` with formulas only, recalculates, saves; results read back and compared |

For the LibreOffice run the workbooks are exported **without** cached values and LibreOffice is configured to always
recalculate on load (`tools/libreoffice/`), so every number it returns is its own. All 25 scenarios agree with the engine
to the cent; the largest difference is about 5 × 10⁻⁹ €.

Findings along the way:

- **Excel/LibreOffice `IRR()` gives up on strongly negative returns.** It starts Newton's method at 10 % and returns
  `#NUM!` for equity during a loss-making loan period (−28 %) or a one-year term (−93 %). The engine found the correct
  root in both cases, so the workbook retries with lower guesses (0, −30 %, −60 %, −90 %). LibreOffice needed the −90 %
  guess, HyperFormula did not.
- **ExcelJS drops formula results of `0`, `""` and `false`.** Its formula value copy uses `if (value)`, so a cached `0`
  disappears both when writing and when reading through `cell.value`. The exporter sets the result on the cell model and
  the reader uses `cell.result`; a round-trip test guards it.

Tests also prove that the check catches problems: a value shifted by one cent, a value present on one side only, a
broken formula and a workbook that was never calculated all fail it.

The exported `.xlsx` files keep live formulas and recalculate when opened, so the same numbers can be confirmed in
Microsoft Excel. HyperFormula is used under its GPLv3 licence.

## REST API

Write endpoints require `Authorization: Bearer <API_TOKEN>` when `API_TOKEN` is set.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/api/scenarios` | List, create |
| GET, PATCH, DELETE | `/api/scenarios/:id` | Read, update, delete |
| GET | `/api/scenarios/:id/result` | Yearly rows, metrics, plausibility warnings, verdict and owner offer |
| GET, POST | `/api/scenarios/:id/reconcile` | Run history, run a reconciliation (`?trigger=n8n`) |
| GET | `/api/scenarios/:id/export` | Excel reference model as `.xlsx` |
| POST | `/api/reconcile` | Reconcile every scenario |
| GET | `/api/defaults` | Default scenario input plus unit and allowed range of every field |
| GET | `/api/health` | Database health check |

Validation errors return `400` with field paths, e.g. `{ "issues": [{ "path": "input.seasonalCop", "message": "..." }] }`.
Unknown fields are rejected rather than ignored, and `PATCH` changes only the fields it is given. A stored scenario
that no longer passes validation answers `422` and is left out of lists and batch runs instead of failing them.

## n8n workflow

`n8n/retrofit-reconciliation.workflow.json` has two flows:

1. **On change**: the app posts `scenario.created` / `scenario.updated` to the n8n webhook with an `x-webhook-secret`
   header. n8n checks the secret, calls `POST /api/scenarios/:id/reconcile?trigger=n8n` and, if the run fails, emails a
   discrepancy report listing the differing cells with engine value, Excel value and difference.
2. **Daily**: every weekday at 06:00 (Europe/Berlin) n8n calls `POST /api/reconcile?trigger=n8n` and emails a summary
   if any scenario fails. A manual trigger ("Run daily check now") starts the same branch on demand.

A failing or unreachable webhook never blocks saving a scenario.

### Run it locally

```bash
docker compose up -d n8n mailpit   # n8n on :5690, Mailpit inbox on :8026
pnpm n8n:setup                     # import the SMTP credential and the workflow, activate it
pnpm dev                           # app on :3000; .env.local points it at the n8n webhook
```

`.env.local` (not committed):

```bash
N8N_WEBHOOK_URL=http://localhost:5690/webhook/retrofit-scenario-changed
N8N_WEBHOOK_SECRET=local-dev-secret
```

Ports are offset from the defaults (5678, 5432, 8025) so they do not clash with other local projects. Emails land in
Mailpit at http://localhost:8026. To look at the workflow in the n8n editor, open http://localhost:5690 and create
the local owner account on first visit.

`pnpm n8n:setup` uses the n8n CLI, so no n8n account or API key is needed. n8n 1.123's `import:workflow` does not
write the `workflow_history` row that activation requires, so the script adds it (`n8n/scripts/ensure-workflow-history.cjs`)
before activating.

n8n calls the API at `RETROFIT_APP_URL` (default `http://host.docker.internal:3000`, the host as seen from inside
Docker), while links in the emails use `RETROFIT_PUBLIC_URL` (default `http://localhost:3000`, what your browser opens).

### See a failure email

The app always matches Excel, so normally n8n has nothing to report. To show the failure path live:

```bash
pnpm demo:n8n-failure                  # needs the stack and `pnpm dev` running
```

The script starts a small proxy on :3300 (`scripts/demo/faultProxy.ts`) that forwards every request to the app,
except the two reconcile endpoints: for one scenario (default "Base case, contracting") it feeds the engine a heat price
0.3 ct/kWh too high while the Excel workbook keeps the real input. The mismatch is computed by the same comparison code
the app uses, so the report holds real cell addresses. The script points n8n at the proxy, sends the webhook, runs the
daily check, waits for both emails in Mailpit and points n8n back at the app. Simulated runs are never stored.
Pass another scenario name as an argument to fault that one instead.

### What was tested end to end

| Case | Result |
| --- | --- |
| Create a scenario in the app | Webhook fires, n8n reconciles it, the run is stored with trigger `n8n`, no email |
| Webhook with a wrong secret | n8n accepts the request but does nothing, no run is stored |
| Reconciliation fails (`pnpm demo:n8n-failure`) | Email "Excel reconciliation failed: Base case, contracting (224 differences)" with the cell table and a working link arrives in Mailpit |
| Daily check with a failing scenario (same demo) | Email "Daily Excel reconciliation: 1 of 25 scenarios differ" |
| Daily check against the real app | All 26 scenarios reconciled with trigger `n8n`, all match, no email |

## Deploy (Vercel + Neon)

The app is ready for Vercel with a hosted PostgreSQL database; nothing is deployed yet.

1. Create a PostgreSQL database, e.g. a free [Neon](https://neon.tech) project, and copy its connection string
   (pooled or direct both work).
2. Push the repository to GitHub and import it in [Vercel](https://vercel.com/new). The defaults (`pnpm install`,
   `next build`) need no changes.
3. In the Vercel project settings, add the environment variables:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | the Neon connection string (required; without it the app stops with a clear error) |
   | `API_TOKEN` | a long random string, so only you can write through the REST API |

4. Deploy. Migrations run automatically on the first request (the `drizzle/` folder ships with every server route).
5. Open the app and click **Load reference scenarios**, then **Reconcile all with Excel**.

Notes:

- The web UI has no login, so anyone with the link can edit scenarios. That is fine for a portfolio demo; add
  authentication before using it with real data.
- `N8N_WEBHOOK_URL` must point to an n8n instance reachable from the internet; the local Docker n8n is not. Leave it
  empty on Vercel unless you host n8n.

## Assumptions and limits

- Default inputs describe an 8,500 m² office building with 800 kWp PV, a 300 kWh battery and a 250 kW heat pump.
  Tariff components are indicative 2026 values for a commercial customer and must be checked before real use.
- Annual energy balance, not hourly: self-consumption and the heat pump's PV share are inputs. An hourly simulation
  belongs in a separate sizing model whose results feed these inputs.
- Pre-tax cashflows; no depreciation, corporate tax or trade tax.
- Owner financing splits a positive operating result by `ownerYieldShare`; the operator earns no fee in a loss year.
- The battery enters the result through its cost and the self-consumption ratio you set; it has no dispatch model.
- Customer savings treat owner and tenants as one energy customer; the owner offer splits out the landlord's CO₂ share.
- No replacement of battery or inverters during the term, and no buy-out value on early termination.
- The app is an internal tool: light theme only, no user accounts.

## Tech stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript (strict), Tailwind CSS 4, Zod, Drizzle ORM,
PostgreSQL / PGlite, HyperFormula, ExcelJS, Recharts, Vitest, Playwright, n8n, GitHub Actions.
