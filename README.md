# Retrofit IRR Checker

A 20-year business case for retrofitting commercial buildings with a **heat pump, PV and battery**, for both
**contracting** (the energy company invests, the owner pays nothing) and **owner financing** (the owner invests and
keeps a share of the result).

The point of the project is not only the calculation but **proof that the calculation is right**: every number the app
produces is reconciled against an independent Excel reference model, to the cent, on every test run, and the same
workbooks are recalculated in LibreOffice Calc as a second, real spreadsheet application.

- **Live model**: change an input and CAPEX, cashflows, IRR, NPV, payback, DSCR and CO₂ update instantly.
- **Explainable**: click any value in the cashflow table to see the rule that produced it.
- **Reconciled with Excel**: 25 reference scenarios, 844 values each, 20,116 values in total, all match to the cent,
  both in HyperFormula (an Excel-compatible formula engine) and in LibreOffice Calc.
- **Automated**: an n8n workflow re-runs the reconciliation whenever a scenario changes and emails a discrepancy report.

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

## How it is built

```
src/
  domain/       Pure calculation engine. No framework, no I/O.
    inputs.ts       Input registry: one definition drives validation, the form and the Excel input sheet
    model.ts        CAPEX, 20 yearly rows, metrics
    finance.ts      NPV, IRR (Newton + bisection fallback), annuity, payback, matching Excel conventions
    lineItems.ts    Every yearly line item with its unit and its rule in plain language
    plausibility.ts Soft checks (e.g. Netzentgelt above 20 ct/kWh, DSCR below 1.2)
    sensitivity.ts  One-at-a-time ±20 % sensitivity for the tornado chart
  excel/        Independent Excel reference model
    referenceModel.ts  Builds the workbook: Inputs, Capex, Model (one column per year), Summary
    evaluate.ts        Evaluates the workbook with HyperFormula, an Excel-compatible formula engine
    reconcile.ts       Compares engine and workbook cell by cell
    exportXlsx.ts      Writes the same workbook as .xlsx with live formulas
  scenarios/    The 25 reconciliation scenarios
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
| PV used on site | `PV generation × pvSelfConsumptionRatio` |
| PV exported | PV generation − PV used on site |
| Heat from heat pump | `heatDemandKwh × heatPumpCoverage` (bivalent: the existing boiler covers the peak) |
| Heat pump electricity | heat from heat pump ÷ Jahresarbeitszahl |
| PV to heat pump | `MIN(heat pump electricity × hpPvShare, PV used on site)` |
| PV sold to tenants | PV used on site − PV to heat pump |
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
| IRR | rate at which NPV = 0. Newton's method with a bisection fallback; empty if the cashflows never change sign |
| NPV | `CF₀ + Σ CFₜ ÷ (1 + discountRate)^t`, the same as Excel `=CF0 + NPV(rate, CF1:CFn)` |
| Payback | simple, undiscounted; interpolated inside the year the cumulative cashflow turns non-negative |
| DSCR | minimum and average over the years with debt service |
| Customer savings | energy cost without the retrofit (gas boiler + grid electricity) − energy cost with it (remaining boiler gas + heat bought + PV bought + remaining grid electricity) |
| CO₂ | gas × gas emission factor + grid electricity × grid emission factor, before and after |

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
| GET | `/api/scenarios/:id/result` | Yearly rows, metrics, plausibility warnings |
| GET, POST | `/api/scenarios/:id/reconcile` | Run history, run a reconciliation (`?trigger=n8n`) |
| GET | `/api/scenarios/:id/export` | Excel reference model as `.xlsx` |
| POST | `/api/reconcile` | Reconcile every scenario |
| GET | `/api/health` | Database health check |

Validation errors return `400` with field paths, e.g. `{ "issues": [{ "path": "input.seasonalCop", "message": "..." }] }`.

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

### What was tested end to end

| Case | Result |
| --- | --- |
| Create a scenario in the app | Webhook fires, n8n reconciles it, the run is stored with trigger `n8n`, no email |
| Webhook with a wrong secret | n8n accepts the request but does nothing, no run is stored |
| Reconciliation fails (API stub returning differences) | Email "Excel reconciliation failed: … (2 differences)" with the cell table arrives in Mailpit |
| Daily check with a failing scenario (stub) | Email "Daily Excel reconciliation: 1 of 25 scenarios differ" |
| Daily check against the real app | All 26 scenarios reconciled with trigger `n8n`, all match, no email |

## Assumptions and limits

- Default inputs describe an 8,500 m² office building with 800 kWp PV, a 300 kWh battery and a 250 kW heat pump.
  Tariff components are indicative 2026 values for a commercial customer and must be checked before real use.
- Annual energy balance, not hourly: self-consumption and the heat pump's PV share are inputs. An hourly simulation
  belongs in a separate sizing model whose results feed these inputs.
- Pre-tax cashflows; no depreciation, corporate tax or trade tax.
- Owner financing splits the operating result by `ownerYieldShare`; the operator share is fee income, not a cost line.
- The app is an internal tool: light theme only, no user accounts.

## Tech stack

Next.js 16 (App Router, Cache Components), React 19, TypeScript (strict), Tailwind CSS 4, Zod, Drizzle ORM,
PostgreSQL / PGlite, HyperFormula, ExcelJS, Recharts, Vitest, Playwright, n8n, GitHub Actions.
