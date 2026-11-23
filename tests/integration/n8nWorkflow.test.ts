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

  it("checks the shared secret the app sends", () => {
    const secretCheck = JSON.stringify(workflow.nodes.find((node) => node.name === "Secret valid?"));
    expect(secretCheck).toContain("x-webhook-secret");
  });
});
