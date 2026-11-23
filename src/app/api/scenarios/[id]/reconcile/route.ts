import { getScenarioService } from "@/server/services";
import { handle, parseTrigger, requireApiToken, type IdContext } from "@/server/http";

/** Recent reconciliation runs for a scenario. */
export async function GET(_request: Request, { params }: IdContext) {
  return handle(async () => {
    const { id } = await params;
    const service = await getScenarioService();
    return Response.json({ runs: await service.listRuns(id) });
  });
}

/** Reconciles one scenario against the Excel reference model and stores the run. `?trigger=n8n` tags the source. */
export async function POST(request: Request, { params }: IdContext) {
  return handle(async () => {
    requireApiToken(request);
    const { id } = await params;
    const service = await getScenarioService();
    return Response.json({ run: await service.reconcile(id, parseTrigger(request)) });
  });
}
