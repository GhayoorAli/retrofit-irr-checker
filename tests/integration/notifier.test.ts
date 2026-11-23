import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webhookNotifier, type ScenarioChangedEvent } from "@/server/notifier";

const event: ScenarioChangedEvent = {
  event: "scenario.updated",
  scenarioId: "8f6f6d1e-6f3c-4b0e-9d7a-1a2b3c4d5e6f",
  scenarioName: "Office",
  occurredAt: "2026-11-23T10:00:00.000Z",
};

interface Received {
  headers: IncomingHttpHeaders;
  body: unknown;
}

let server: Server;
let url: string;
let received: Received[];
let status: number;

beforeEach(async () => {
  received = [];
  status = 200;
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      received.push({ headers: request.headers, body: JSON.parse(body) });
      response.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/webhook`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await new Promise((resolve) => server.close(resolve));
});

describe("webhookNotifier", () => {
  it("posts the event as JSON with the shared secret", async () => {
    await webhookNotifier(url, "s3cret")(event);
    expect(received).toHaveLength(1);
    expect(received[0].body).toEqual(event);
    expect(received[0].headers["x-webhook-secret"]).toBe("s3cret");
  });

  it("omits the secret header when none is configured", async () => {
    await webhookNotifier(url)(event);
    expect(received[0].headers["x-webhook-secret"]).toBeUndefined();
  });

  it("logs but does not throw when n8n answers with an error", async () => {
    status = 500;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(webhookNotifier(url)(event)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("500"));
  });

  it("logs but does not throw when n8n is unreachable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(webhookNotifier("http://127.0.0.1:1/webhook")(event)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
