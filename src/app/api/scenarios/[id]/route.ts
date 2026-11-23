import { getScenarioService } from "@/server/services";
import { handle, readJson, requireApiToken, type IdContext } from "@/server/http";

export async function GET(_request: Request, { params }: IdContext) {
  return handle(async () => {
    const { id } = await params;
    const service = await getScenarioService();
    return Response.json({ scenario: await service.get(id) });
  });
}

export async function PATCH(request: Request, { params }: IdContext) {
  return handle(async () => {
    requireApiToken(request);
    const { id } = await params;
    const service = await getScenarioService();
    return Response.json({ scenario: await service.update(id, await readJson(request)) });
  });
}

export async function DELETE(request: Request, { params }: IdContext) {
  return handle(async () => {
    requireApiToken(request);
    const { id } = await params;
    const service = await getScenarioService();
    await service.remove(id);
    return new Response(null, { status: 204 });
  });
}
