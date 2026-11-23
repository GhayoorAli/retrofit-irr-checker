/**
 * Recalculates the 25 reference workbooks in LibreOffice Calc (Docker) and
 * compares LibreOffice's results with the TypeScript engine, cell by cell.
 *
 * The workbooks are exported with formulas only (no cached values) and
 * LibreOffice is configured to always recalculate on load, so every number
 * compared here was computed by LibreOffice itself.
 *
 *   pnpm verify:libreoffice
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runModel } from "../src/domain/model";
import { scenarioToXlsx } from "../src/excel/exportXlsx";
import { readXlsxValues } from "../src/excel/readXlsx";
import { compareWithWorkbook } from "../src/excel/reconcile";
import { buildReferenceWorkbook } from "../src/excel/referenceModel";
import { RECONCILIATION_SCENARIOS } from "../src/scenarios/reconciliationSet";

const IMAGE = "retrofit-irr-libreoffice";
const DOCKERFILE_DIR = path.join(import.meta.dirname, "..", "tools", "libreoffice");

function docker(args: string[], options: { quiet?: boolean } = {}) {
  return execFileSync("docker", args, { stdio: options.quiet ? "pipe" : "inherit" });
}

function ensureImage() {
  try {
    docker(["image", "inspect", IMAGE], { quiet: true });
  } catch {
    console.log(`Building ${IMAGE} (first run only)…`);
    docker(["build", "-t", IMAGE, DOCKERFILE_DIR]);
  }
}

async function main() {
  ensureImage();
  const workDir = await mkdtemp(path.join(os.tmpdir(), "retrofit-libreoffice-"));
  const inDir = path.join(workDir, "in");
  await mkdir(inDir);

  try {
    for (const scenario of RECONCILIATION_SCENARIOS) {
      await writeFile(path.join(inDir, `${scenario.id}.xlsx`), await scenarioToXlsx(scenario.input, { cacheResults: false }));
    }

    console.log(`Recalculating ${RECONCILIATION_SCENARIOS.length} workbooks in LibreOffice Calc…`);
    docker(["run", "--rm", "-v", `${workDir}:/data`, IMAGE], { quiet: true });

    const rows = [];
    for (const scenario of RECONCILIATION_SCENARIOS) {
      const recalculated = await readXlsxValues(await readFile(path.join(workDir, "out", `${scenario.id}.xlsx`)));
      const { layout } = buildReferenceWorkbook(scenario.input);
      const report = compareWithWorkbook(runModel(scenario.input), recalculated, layout);
      rows.push({
        scenario: scenario.id,
        ok: report.ok ? "yes" : "NO",
        values: report.checkedValues,
        differences: report.discrepancies.length,
        formulaErrors: report.formulaErrors.length,
        maxAbsDifference: report.maxAbsDifference.toExponential(2),
      });
      if (!report.ok) {
        console.error(`\n${scenario.id}:`, report.formulaErrors.slice(0, 5), report.discrepancies.slice(0, 5));
      }
    }

    console.table(rows);
    const failed = rows.filter((row) => row.ok !== "yes").length;
    const checked = rows.reduce((sum, row) => sum + row.values, 0);
    console.log(
      `${rows.length - failed}/${rows.length} scenarios: LibreOffice Calc agrees with the engine to the cent (${checked.toLocaleString("en-GB")} values compared).`,
    );
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
