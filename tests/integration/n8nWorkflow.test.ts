import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static checks on the exported n8n workflow: it must be importable (well-formed
 * JSON, every connection points at a real node) and every app endpoint it calls
 * must exist as a route handler.
 */
interface WorkflowNode {
  name: string;
  type: string;
  parameters: Record<string, unknown>;
}
interface Workflow {
  nodes: WorkflowNode[];
  connections: Record<string, { main: { node: string }[][] }>;
}

const workflow: Workflow = JSON.parse(readFileSync(path.join(process.cwd(), "n8n", "retrofit-reconciliation.workflow.json"), "utf8"));
const nodeNames = new Set(workflow.nodes.map((node) => node.name));

describe("n8n workflow", () => {
  it("has unique node names", () => {
    expect(nodeNames.size).toBe(workflow.nodes.length);
  });

  it("only connects existing nodes", () => {
    for (const [source, { main }] of Object.entries(workflow.connections)) {
      expect(nodeNames).toContain(source);
      for (const target of main.flat()) expect(nodeNames).toContain(target.node);
    }
  });

  it("starts from a webhook and a schedule", () => {
    const types = workflow.nodes.map((node) => node.type);
    expect(types).toContain("n8n-nodes-base.webhook");
    expect(types).toContain("n8n-nodes-base.scheduleTrigger");
  });

  it("calls only API routes that exist", () => {
    const urls = workflow.nodes
      .filter((node) => node.type === "n8n-nodes-base.httpRequest")
      .map((node) => String(node.parameters.url));
    expect(urls).toHaveLength(2);

    for (const url of urls) {
      const route = url
        .replace("={{ $env.RETROFIT_APP_URL }}", "")
        .split("?")[0]
        .replace(/\{\{[^}]+\}\}/g, "[id]");
      expect(existsSync(path.join(process.cwd(), "src", "app", route, "route.ts")), `${route} has no route handler`).toBe(true);
    }
  });

  it("only reads environment variables that docker-compose.yml sets for n8n", () => {
    const used = new Set([...JSON.stringify(workflow).matchAll(/\$env\.([A-Z0-9_]+)/g)].map((match) => match[1]));
    const compose = readFileSync(path.join(process.cwd(), "docker-compose.yml"), "utf8");
    expect(used.size).toBeGreaterThan(0);
    for (const name of used) expect(compose, `${name} is not set in docker-compose.yml`).toMatch(new RegExp(`^\\s+${name}:`, "m"));
  });

  it("links emails to the browser URL, not the in-Docker API address", () => {
    const code = workflow.nodes
      .filter((node) => node.type === "n8n-nodes-base.code")
      .map((node) => String(node.parameters.jsCode))
      .join("\n");
    expect(code).toContain("$env.RETROFIT_PUBLIC_URL");
    expect(code).not.toContain("$env.RETROFIT_APP_URL");
  });

  it("escapes user text before it goes into the HTML emails", () => {
    const codeNodes = workflow.nodes.filter((node) => node.type === "n8n-nodes-base.code");
    expect(codeNodes).toHaveLength(2);
    for (const node of codeNodes) {
      const code = String(node.parameters.jsCode);
      // Run the node's own escape helper against markup a user could type as a scenario name.
      const esc = new Function(`${code.split("\n").slice(0, 2).join("\n")}; return esc;`)() as (value: unknown) => string;
      expect(esc(`<a href="x">Tom & 'Co'</a>`)).not.toMatch(/[<>"']/);
      // In HTML, names only ever appear wrapped in esc(); the plain-text subject line is exempt.
      const html = code
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("subject:"))
        .join("\n");
      expect(html).not.toMatch(/\$\{(event|r)\.scenarioName\}/);
      expect(html).toMatch(/esc\((event|r)\.scenarioName\)/);
    }
  });

  it("only reconciles ids that are UUIDs, so the id cannot reshape the API URL", () => {
    const secretCheck = JSON.stringify(workflow.nodes.find((node) => node.name === "Secret valid?"));
    expect(secretCheck).toContain("scenario-id-is-uuid");
    expect(secretCheck).toContain("$json.body.scenarioId");
  });

  it("checks the shared secret the app sends", () => {
    const secretCheck = JSON.stringify(workflow.nodes.find((node) => node.name === "Secret valid?"));
    expect(secretCheck).toContain("x-webhook-secret");
  });
});
