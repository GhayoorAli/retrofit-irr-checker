import { scenarioToXlsx } from "@/excel/exportXlsx";
import { getScenarioService } from "@/server/services";
import { handle, type IdContext } from "@/server/http";

function fileName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "scenario"}-reference-model.xlsx`;
}

/** Downloads the Excel reference model with live formulas. */
export async function GET(_request: Request, { params }: IdContext) {
  return handle(async () => {
    const { id } = await params;
    const service = await getScenarioService();
    const scenario = await service.get(id);
    const body = await scenarioToXlsx(scenario.input);
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileName(scenario.name)}"`,
      },
    });
  });
}
