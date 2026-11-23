/**
 * Reconciles the 25 reference scenarios against the Excel reference model
 * from the command line and exits with code 1 if any value differs.
 *
 *   pnpm reconcile                     print a summary table
 *   pnpm reconcile --write <folder>    also write one .xlsx per scenario
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { scenarioToXlsx } from "../src/excel/exportXlsx";
import { reconcileScenario } from "../src/excel/reconcile";
import { RECONCILIATION_SCENARIOS } from "../src/scenarios/reconciliationSet";

async function main() {
  const writeIndex = process.argv.indexOf("--write");
  const outputDir = writeIndex >= 0 ? process.argv[writeIndex + 1] : undefined;
  if (writeIndex >= 0 && !outputDir) throw new Error("--write needs a folder");
  if (outputDir) await mkdir(outputDir, { recursive: true });

  const rows = [];
  for (const scenario of RECONCILIATION_SCENARIOS) {
    const report = reconcileScenario(scenario.input);
    rows.push({
      scenario: scenario.id,
      ok: report.ok ? "yes" : "NO",
      values: report.checkedValues,
      differences: report.discrepancies.length + report.formulaErrors.length,
      maxAbsDifference: report.maxAbsDifference.toExponential(2),
    });
    if (outputDir) await writeFile(path.join(outputDir, `${scenario.id}.xlsx`), await scenarioToXlsx(scenario.input));
  }

  console.table(rows);
  const failed = rows.filter((row) => row.ok !== "yes").length;
  const checked = rows.reduce((sum, row) => sum + row.values, 0);
  console.log(`${rows.length - failed}/${rows.length} scenarios match the Excel model to the cent (${checked.toLocaleString("en-GB")} values compared).`);
  if (outputDir) console.log(`Workbooks written to ${path.resolve(outputDir)}`);
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
