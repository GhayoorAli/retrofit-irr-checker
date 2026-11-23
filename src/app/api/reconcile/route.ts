import { getScenarioService } from "@/server/services";
import { handle, parseTrigger, requireApiToken } from "@/server/http";

/** Reconciles every stored scenario. Used by the scheduled n8n workflow. */
export async function POST(request: Request) {
  return handle(async () => {
    requireApiToken(request);
    const service = await getScenarioService();
    return Response.json(await service.reconcileAll(parseTrigger(request)));
  });
}
