/**
 * Runs inside the n8n container (n8n 1.123.x, SQLite).
 *
 * `n8n import:workflow` stores the workflow but not its workflow_history row,
 * and `n8n update:workflow --active=true` then fails on the foreign key
 * workflow_entity.activeVersionId → workflow_history.versionId. This copies
 * the imported workflow into workflow_history so activation works.
 *
 * Usage: node ensure-workflow-history.cjs <workflowId>
 */
const fs = require("node:fs");
const path = require("node:path");

const workflowId = process.argv[2];
if (!workflowId) throw new Error("Usage: ensure-workflow-history.cjs <workflowId>");

const n8nRoot = "/usr/local/lib/node_modules/n8n";
const pnpmDir = path.join(n8nRoot, "node_modules", ".pnpm");
const sqliteDir = fs.readdirSync(pnpmDir).find((name) => name.startsWith("sqlite3@"));
const sqlite3 = require(path.join(pnpmDir, sqliteDir, "node_modules", "sqlite3"));
const db = new sqlite3.Database("/home/node/.n8n/database.sqlite");

const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, (error) => (error ? reject(error) : resolve())));
const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row))));

(async () => {
  const workflow = await get("SELECT id, name, versionId, nodes, connections FROM workflow_entity WHERE id = ?", [workflowId]);
  if (!workflow) throw new Error(`Workflow ${workflowId} not found; import it first`);

  await run(
    `INSERT OR REPLACE INTO workflow_history (versionId, workflowId, authors, createdAt, updatedAt, nodes, connections, name, autosaved)
     VALUES (?, ?, 'retrofit-irr-checker setup', STRFTIME('%Y-%m-%d %H:%M:%f', 'NOW'), STRFTIME('%Y-%m-%d %H:%M:%f', 'NOW'), ?, ?, ?, 0)`,
    [workflow.versionId, workflow.id, workflow.nodes, workflow.connections, workflow.name],
  );
  console.log(`workflow_history ready for ${workflow.id} (version ${workflow.versionId})`);
  db.close();
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
