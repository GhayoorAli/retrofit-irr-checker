import { getScenarioService } from "@/server/services";
import { handle, readJson, requireApiToken } from "@/server/http";

export async function GET() {
  return handle(async () => {
    const service = await getScenarioService();
    return Response.json({ scenarios: await service.list() });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    requireApiToken(request);
    const service = await getScenarioService();
    const scenario = await service.create(await readJson(request));
    return Response.json({ scenario }, { status: 201 });
  });
}
