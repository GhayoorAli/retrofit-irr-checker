import { getScenarioService } from "@/server/services";
import { handle, type IdContext } from "@/server/http";

/** Full model output: CAPEX, yearly rows, metrics, plausibility warnings, the verdict and the owner's view. */
export async function GET(_request: Request, { params }: IdContext) {
  return handle(async () => {
    const { id } = await params;
    const service = await getScenarioService();
    const { scenario, result, warnings, verdict, ownerOffer } = await service.evaluate(id);
    return Response.json({ scenarioId: scenario.id, result, warnings, verdict, ownerOffer });
  });
}
