# Testing

A complete walkthrough: the automated checks first, then every feature by hand with the values you should see.
All expected values below were read from the running app with the default inputs.

| Part | What you test | Time |
| --- | --- | --- |
| [0. Start](#0-start-everything) | Stack and app running | 2 min |
| [1. Automated checks](#1-automated-checks) | 302 tests, 11 browser tests, Excel reconciliation, LibreOffice | 5 min |
| [2. Scenario list](#2-scenario-list) | 25 reference scenarios, reconcile all | 3 min |
| [3. One scenario](#3-one-scenario) | Results, CAPEX, year 1, live editing, validation, warnings | 10 min |
| [4. Cashflow table](#4-cashflow-table) | All 20 years, the formula behind every value | 3 min |
| [5. Sensitivity](#5-sensitivity) | What moves the IRR | 2 min |
| [6. Excel check and workbook](#6-excel-check-and-workbook) | Reconcile one scenario, open the `.xlsx` | 5 min |
| [7. Compare](#7-compare) | Two scenarios side by side | 2 min |
| [8. Edge cases](#8-edge-cases) | Scenarios that test the tricky parts of the model | 5 min |
| [9. Database](#9-database) | Data really in PostgreSQL | 2 min |
| [10. n8n](#10-n8n-automation) | Automatic check, wrong secret, failure emails | 5 min |
| [11. API](#11-api) | REST endpoints and error handling | 3 min |
| [12. Reset](#12-reset-and-troubleshooting) | Start clean, fix common problems | — |

---

## 0. Start everything

Start Docker Desktop first, then:

```bash
cd ~/Developer/Projects/retrofit-irr-checker
docker compose up -d          # PostgreSQL :5440, n8n :5690, Mailpit :8026
pnpm n8n:setup                # only needed once, or after changing the workflow
pnpm dev                      # app on http://localhost:3000, keep this terminal open
```

Check in a second terminal:

```bash
docker compose ps             # postgres, n8n, mailpit: all "Up"
curl http://localhost:3000/api/health
```

Expected: `{"status":"ok"}`. With `DATABASE_URL` in `.env.local` the app uses the PostgreSQL container; without it,
the embedded PGlite database in `.data/pglite`.

---

## 1. Automated checks

Run these in the second terminal. The app and Docker can keep running.

| Command | What it checks | Expected |
| --- | --- | --- |
| `pnpm typecheck` | Every type in the code | No errors, exit 0 |
| `pnpm lint` | Code style and common mistakes | No errors, exit 0 |
| `pnpm test` | 302 unit and integration tests | `Test Files 21 passed`, `Tests 302 passed` |
| `pnpm check` | All three above in one go | Same as above |
| `pnpm reconcile` | 25 scenarios against the Excel model | Table with `ok: yes` 25 times, then `25/25 scenarios match the Excel model to the cent (20,116 values compared).` |
| `pnpm verify:libreoffice` | Same workbooks recalculated by LibreOffice in Docker | 25/25 match. The first run builds the Docker image and takes a few minutes |
| `pnpm test:e2e` | 11 tests in a real Chrome against a production build | `11 passed` |
| `pnpm test:coverage` | Which code the tests reach | Coverage table, HTML report in `coverage/` |

The end-to-end tests start their own server on port 3200 with a throwaway database, so they never touch your data.
CI (`.github/workflows/ci.yml`) runs all of this on every push.

What each test layer covers:

| Layer | Files | Examples |
| --- | --- | --- |
| Finance maths | `src/domain/finance.test.ts` | IRR with and without a sign change, PMT at 0 % interest, payback between two years |
| 20-year model | `src/domain/model.test.ts` | Energy balance adds up, loan fully repaid, DSCR empty without debt, €1 transfer only in the last year, PV and heat capped by what the building can use |
| Rules for any input | `src/domain/invariants.test.ts` | 500 seeded random inputs: no more PV sold than tenants use, no more heat than the heat pump can deliver, no negative emissions, loan repaid exactly, every IRR is a real root |
| Verdict and owner offer | `verdict.test.ts`, `ownerOffer.test.ts` | Four checks behind the verdict; lease, CO₂ levy and tenant savings; two examples published by re-green reproduced |
| Inputs | `src/domain/inputs.test.ts` | Ranges, whole numbers, loan tenor not longer than the term |
| Warnings, sensitivity | `plausibility.test.ts`, `sensitivity.test.ts` | Unusual JAZ, grid fee, DSCR below 1.2; ±20 % moves the IRR the right way |
| Excel | `src/excel/*.test.ts` | Workbook formulas, `.xlsx` export and read-back, a deliberately broken result is caught, 60 seeded random inputs match as well |
| API and database | `tests/integration/api.test.ts`, `scenarioService.test.ts` | Create, read, update, delete, 400 for bad input and unknown fields, a rename keeps the description, token check, reconcile one and all, an unreadable stored row does not break the list |
| n8n | `notifier.test.ts`, `n8nWorkflow.test.ts`, `faultProxy.test.ts` | Webhook sent with the secret, workflow only calls routes and settings that exist, scenario names escaped in emails, failure-demo proxy |
| Browser | `e2e/scenarios.spec.ts` | Load and reconcile 25 scenarios, create, edit, invalid input, warnings, verdict, owner offer, explain a value, sensitivity, delete, download |

---

## 2. Scenario list

Open http://localhost:3000.

| Step | Do | Expected |
| --- | --- | --- |
| 2.1 | On an empty database, click **Load 25 reference scenarios** (later the button reads **Load reference scenarios**) | 25 rows. Clicking again adds nothing: scenarios are matched by name |
| 2.2 | Click **Reconcile all with Excel** | Every row shows **✓ Matches Excel** |
| 2.3 | Look at the columns | Scenario, Model, Net CAPEX, Project IRR, Equity IRR, Payback, Verdict, Excel check |
| 2.3a | Read the **Verdict** column | Base case: **✓ Viable**. Base case, owner financing: **! Needs work** (IRR below the 5 % target). 100 % debt and Loss-making project: **✕ Not viable** |
| 2.4 | Find rows marked **! 1 plausibility warning** | e.g. "10-year contract", "High grid fees", "Poor heat pump efficiency": intentionally unusual inputs |
| 2.5 | Check two rows | Base case, contracting: €1,138,800 · 5.3 % · 6.0 % · 12.5 years. Large logistics site: €2,620,800 · 6.8 % · 8.7 % · 11.2 years |

---

## 3. One scenario

Click **Base case, contracting**.

### 3.1 Overview tab

At the top, the **verdict**: "✓ Viable: meets the return target, the bank's cover ratio and saves the customer money."
with four checks: Return (IRR 5.3 % against a required 5.0 %), Bank loan (lowest DSCR 1.31, lenders ask for 1.20),
Payback (12.5 of 20 years), Customer (energy bill falls by €41,095 in year 1).

| Card | Value |
| --- | --- |
| Project IRR | **5.31 %** (before financing) |
| Equity IRR | **5.99 %** (after debt service) |
| Project NPV | **€31,827** (at the 5 % discount rate) |
| Payback | **12.5 years** |
| Minimum DSCR | **1.31** (average 1.45) |
| CO₂ reduction | **64.1 %** (5,361 t over the term) |

**CAPEX** box, with the arithmetic to check by hand:

| Item | Value | Check |
| --- | --- | --- |
| PV | €640,000 | 800 kWp × 800 €/kWp |
| Battery | €90,000 | 300 kWh × 300 €/kWh |
| Heat pump | €200,000 | 250 kW × 800 €/kW |
| Technical container | €80,000 | input |
| Installation | €100,000 | input |
| Planning | €88,800 | 8 % of €1,110,000 |
| Gross CAPEX | €1,198,800 | sum |
| Heat pump subsidy | −€60,000 | 30 % of €200,000 |
| **Net CAPEX** | **€1,138,800** | |
| of which debt / equity | €683,280 / €455,520 | 60 % / 40 % |

**Year 1 at a glance**: revenue €147,735 · operating costs −€64,206 · operating result €83,529 · debt service −€63,623
· equity cashflow €19,906 · customer savings €41,095. Below it: 414,000 kWh PV sold to tenants, 765,000 kWh heat.

Charts: the annual cashflow shows the investment as a large negative bar in year 0 and positive bars after; the
cumulative line crosses zero at the **Payback 12.5 y** marker. Hover a bar for its exact value.

### 3.1a Owner offer tab

The same case from the building owner's side. For "Base case, contracting":

| Card | Value | Check |
| --- | --- | --- |
| Your investment | €0 | re-green invests |
| Roof lease per year | €12,000 | €240,000 over 20 years |
| CO₂ levy you avoid in year 1 | €5,126 | 765,000 kWh heat ÷ 0.9 = 850,000 kWh gas × 0.201 t/MWh = 170.85 t × 60 €/t × 50 % |
| Your net benefit | €423,663 | €240,000 + €183,664 − €1 |
| Your tenants save in year 1 | €35,969 | customer savings €41,095 − landlord's €5,126 |
| CO₂ saved per year | 268 t | 64.1 % less than today |
| Plant passes to you | €1 | after 20 years |

Click **Print or save as PDF**: the print preview shows only the offer (no inputs, no navigation), on one page.
Switch to **Owner financing**: investment €1,138,800 (€455,520 own funds), cashflow in year 1 €12,800, return on own
funds 3.89 %, payback 13.7 years.

### 3.2 Live editing

Work on a copy so the reference scenario stays untouched: **New scenario** → name it "Test" → **Save**.

| Step | Do | Expected |
| --- | --- | --- |
| 3.2.1 | Change **PV capacity** from 800 to 1000 | Results update while you type: Net CAPEX **€1,311,600**, Project IRR **6.15 %**, Payback **11.7 years**. The header shows **Unsaved changes** |
| 3.2.2 | Click **Save**, then reload the page | Still 1000 kWp: it is stored in the database. The header shows **All changes saved** |
| 3.2.3 | Switch **Business model** to Owner financing | IRR drops; the roof lease disappears from the costs |

### 3.3 Validation (blocks saving)

| Step | Do | Expected |
| --- | --- | --- |
| 3.3.1 | Clear **PV capacity** | "Enter a number" under the field, **Save** disabled |
| 3.3.2 | Set **Loan tenor** to 25 (contract term is 20) | "Loan tenor cannot be longer than the contract term", **Save** disabled |
| 3.3.3 | Enter 200 for **PV self-consumption ratio** | "Enter a value between 0 and 100 %", **Save** disabled |
| 3.3.4 | Enter 2.5 for **Loan tenor** | "Enter a whole number", **Save** disabled |

### 3.4 Plausibility warnings (allowed, but flagged)

| Step | Do | Expected |
| --- | --- | --- |
| 3.4.1 | Set **Jahresarbeitszahl** to 6 | "A Jahresarbeitszahl of 6 is outside the typical range of 2.5–5 for air-water heat pumps." Saving still works |
| 3.4.2 | Set **Netzentgelt (energy component)** to 40 | Grid fee warning; click **Go to input** and the field gets focus |
| 3.4.3 | Set **Debt share** to 95 % and **Heat supply price** to 8 | Warning that the DSCR falls below 1.2; the verdict turns to **Not viable** |
| 3.4.4 | Set **PV capacity** to 1500 | Warning that the building cannot use 70 % of the PV on site (only 51 %); PV sold to tenants stops at their 600,000 kWh demand and the surplus is exported |
| 3.4.5 | Set **Heat pump thermal capacity** to 0 | Warning that the heat pump has no capacity; heat revenue drops to €0 |

Delete the "Test" scenario afterwards: **Delete** → confirm → back on the list.

---

## 4. Cashflow table

Tab **Cashflow table** on "Base case, contracting".

| Step | Do | Expected |
| --- | --- | --- |
| 4.1 | Read the table | 41 line items in sections (energy balance, prices, revenue, costs, debt, cashflow, customer, CO₂), one column per year 0–20 |
| 4.2 | PV generation, years 1 and 20 | 720,000 kWh → 654,593 kWh (0.5 % ageing per year) |
| 4.3 | Heat price | 9.50 ct in year 1, rising 2 % a year to 13.84 ct in year 20 |
| 4.4 | Closing debt | Falls to €0 in year 15; debt service and DSCR are empty from year 16 |
| 4.5 | Click any value, e.g. **Heat revenue, year 3** | A panel shows the value, its formula (`hpHeat × heatPriceIndexed ÷ 100`) and notes that the same rule is a live formula in the Excel model |

---

## 5. Sensitivity

Tab **Sensitivity**: "What moves the project IRR". Each input is moved ±20 % on its own; base IRR 5.31 %.

| Input | −20 % | +20 % |
| --- | --- | --- |
| PV specific yield | 2.80 % | 7.57 % |
| Heat supply price | 3.12 % | 7.29 % |
| Tenant electricity price | 3.56 % | 6.93 % |
| PV cost | 7.04 % | 3.86 % (costs work the other way round) |

The longest bar is the assumption that matters most, here the solar yield: the number to verify first in a real project.

Hover a row (or reach it with Tab) for the input values behind the two bars, e.g. PV specific yield:
720 kWh/kWp → IRR 2.80 % (−2.51 points) and 1,080 kWh/kWp → IRR 7.57 % (+2.26 points).

---

## 6. Excel check and workbook

Tab **Excel check**.

| Step | Do | Expected |
| --- | --- | --- |
| 6.1 | Click **Reconcile now** | **✓ Matches Excel**, Values compared **844**, Largest difference around 1e-10 (far below half a cent), Formula errors **0**, run tagged `manual` |
| 6.1a | Change any input, **Save**, come back to this tab | Badge **! Out of date** and a note to reconcile again (with n8n running, it re-checks by itself within seconds: reload to see **✓ Matches Excel**) |
| 6.2 | Click **Download .xlsx** | A file named after the scenario |
| 6.3 | Open it in Excel or LibreOffice | Sheets **Inputs**, **Capex**, **Model**, **Summary**. Cells hold formulas, not pasted numbers |
| 6.4 | Compare **Summary** with the app | Same Net CAPEX, IRR (5.31 %), NPV, payback, DSCR |
| 6.5 | On **Inputs**, change PV capacity to 1000 | Summary IRR becomes 6.15 %, the same as the app in step 3.2.1 |

All 25 workbooks at once: `pnpm reconcile --write reference-models` (the folder is git-ignored).

---

## 7. Compare

On the list, tick **Base case, contracting** and **Base case, owner financing** → **Compare**.

| Metric | Contracting | Owner financing |
| --- | --- | --- |
| Net CAPEX | €1,138,800 | €1,138,800 |
| Project IRR | 5.31 % | 4.17 % |
| Equity IRR | 5.99 % | 3.89 % |
| Project NPV | €31,827 | −€82,661 |
| Payback | 12.5 years | 13.7 years |
| Minimum DSCR | 1.31 | 1.20 |
| Customer savings | €1,058,826 | €1,058,826 |
| CO₂ saved | 5,361 t (64.1 %) | 5,361 t (64.1 %) |

Same building, same energy and CO₂ savings; only who invests and who earns changes. Up to 4 scenarios can be compared.

---

## 8. Edge cases

Open these reference scenarios and check that the app handles them sensibly instead of crashing or showing wrong numbers:

| Scenario | What it tests | Expected |
| --- | --- | --- |
| All equity | No loan | DSCR shown as "—"; equity IRR equals project IRR (5.3 %) |
| 100 % debt | No own money | Equity cashflow starts at €0 |
| Zero-interest loan | PMT with 0 % | Equity IRR 9.5 %, no division by zero |
| Loss-making project | Sale prices set to 0 | IRR "—", payback "not paid back": no IRR exists, so none is shown |
| Single year | 1-year term | Project IRR −92.7 %, loan repaid and €1 transfer in year 1 |
| Heat pump only / PV only | Components removed | No tenant revenue / no heat revenue; still matches Excel |
| Small PV | Less PV than the heat pump could use | The `MIN()` cap limits PV to the heat pump to the PV available |
| 25-year contract | Longer term | IRR 6.7 %, same payback (12.5 years) as the base case |
| Steep CO₂ path | CO₂ +15 €/t per year | Project IRR unchanged (5.3 %): CO₂ only raises the *customer's* savings, because re-green's heat price is fixed by contract |
| DSCR below 1 | Heavy debt, low prices | Minimum DSCR below 1 and a warning: a bank would not finance this |

All 25 show **✓ Matches Excel**.

---

## 9. Database

```bash
docker compose exec postgres psql -U retrofit -d retrofit
```

Inside `psql`:

```sql
\dt                                                     -- scenarios, reconciliation_runs
select name, created_at from scenarios order by name;   -- 25 rows, plus your own
select trigger, ok, checked_values, discrepancy_count, created_at
from reconciliation_runs order by created_at desc limit 10;
select input->>'pvKwp' as pv_kwp from scenarios where name = 'Base case, contracting';   -- 800
\q
```

`trigger` tells who ran the check: `manual` (button in the app), `api`, `n8n`, `seed`.
Save a scenario in the app and run the second query again: a new row with trigger `n8n` appears within seconds.

---

## 10. n8n automation

n8n editor: http://localhost:5690 (create the local owner account on first visit). Mailpit: http://localhost:8026.

| Step | Do | Expected |
| --- | --- | --- |
| 10.1 | In the n8n editor, open **Retrofit IRR Checker – Excel reconciliation** | Two flows: webhook → secret check → reconcile → email on failure; weekday 06:00 schedule or **Run daily check now** → reconcile all → email on failure. The workflow is **Active** |
| 10.2 | Save any scenario in the app | n8n **Executions** shows a new run; `reconciliation_runs` gets a row with trigger `n8n`; **no** email, because it matches |
| 10.3 | Send the webhook with a wrong secret (below) | n8n answers 200 but stops at the secret check: no new run in the database |
| 10.4 | In the editor, run **Run daily check now** | Every scenario reconciled with trigger `n8n`; no email |
| 10.5 | Run `pnpm demo:n8n-failure` | Two emails in Mailpit within about 10 s (below) |

```bash
curl -X POST http://localhost:5690/webhook/retrofit-scenario-changed \
  -H "content-type: application/json" -H "x-webhook-secret: wrong" \
  -d '{"event":"scenario.updated","scenarioId":"00000000-0000-0000-0000-000000000000"}'
```

The failure demo simulates an engine bug (heat price +0.3 ct/kWh) for "Base case, contracting" and produces:

- **"Excel reconciliation failed: Base case, contracting (224 differences)"**: a table of differing cells, e.g.
  `Model!E25 heatRevenue (year 1)`: engine 74,970.00, Excel 72,675.00, difference 2,295.00, plus a link that opens the
  scenario at http://localhost:3000.
- **"Daily Excel reconciliation: 1 of 25 scenarios differ"**: the failing scenario with a link.

Afterwards n8n points back at the real app; nothing simulated is stored.

---

## 11. API

```bash
curl -s http://localhost:3000/api/health                                    # {"status":"ok"}
curl -s http://localhost:3000/api/scenarios | head -c 300                   # list
curl -s http://localhost:3000/api/defaults | head -c 300                    # defaults + unit and range per field
curl -s -X POST http://localhost:3000/api/scenarios \
  -H "content-type: application/json" -d '{"name":"Bad","input":{}}'        # 400 with the invalid fields
curl -s -X POST http://localhost:3000/api/scenarios \
  -H "content-type: application/json" -d 'not json'                        # 400
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/scenarios/does-not-exist   # 404
```

Create a valid scenario from the defaults, read its result, reconcile it, delete it:

```bash
ID=$(curl -s http://localhost:3000/api/defaults \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify({name:"API test",input:JSON.parse(s).input})))' \
  | curl -s -X POST http://localhost:3000/api/scenarios -H "content-type: application/json" -d @- \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).scenario.id))')
curl -s http://localhost:3000/api/scenarios/$ID/result | head -c 300       # metrics, 20 years, warnings, verdict, ownerOffer
curl -s -X POST "http://localhost:3000/api/scenarios/$ID/reconcile?trigger=api" | head -c 200   # "ok":true
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE http://localhost:3000/api/scenarios/$ID     # 204
```

Write protection: set `API_TOKEN=secret` in `.env.local` and restart `pnpm dev`. Writes without
`Authorization: Bearer secret` now answer 401; reads stay open. Remove it again afterwards, or start n8n with the same
token (`API_TOKEN=secret docker compose up -d n8n`), otherwise n8n's calls are rejected.

All endpoints are listed in the README under **REST API**.

---

## 12. Reset and troubleshooting

| Situation | Fix |
| --- | --- |
| Start with an empty database | `docker compose exec postgres psql -U retrofit -d retrofit -c "truncate scenarios cascade;"` |
| Port 3000 already in use | Stop the other app, or `pnpm dev --port 3001` and `RETROFIT_APP_URL=http://host.docker.internal:3001 docker compose up -d n8n` |
| n8n stores no runs | `docker compose ps` shows n8n up? Run `pnpm n8n:setup` again. `.env.local` must contain `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET` |
| No email in Mailpit | Correct while everything matches: emails only go out for discrepancies. Use `pnpm demo:n8n-failure` |
| `demo:n8n-failure` stopped halfway | `docker compose up -d --force-recreate n8n` points n8n back at the app |
| Docker errors | Start Docker Desktop and wait until it is running |
| The page reloads itself in a loop in `pnpm dev` | The dev cache is stale after a hard stop: stop `pnpm dev`, run `rm -rf .next`, start it again |
| Stop everything | `Ctrl+C` in the `pnpm dev` terminal, then `docker compose stop` |
