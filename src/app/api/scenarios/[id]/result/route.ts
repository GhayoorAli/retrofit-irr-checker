import { getScenarioService } from "@/server/services";
import { handle, type IdContext } from "@/server/http";

/** Full model output: CAPEX, yearly rows, metrics and plausibility warnings. */
export async function GET(_request: Request, { params }: IdContext) {
  return handle(async () => {
    const { id } = await params;
    const service = await getScenarioService();
    const { scenario, result, warnings } = await service.evaluate(id);
    return Response.json({ scenarioId: scenario.id, result, warnings });
  });
}
