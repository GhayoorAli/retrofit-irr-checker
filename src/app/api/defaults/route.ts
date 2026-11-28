import { BUSINESS_MODELS, NUMERIC_FIELD_KEYS, defaultScenarioInput, fieldSpec } from "@/domain/inputs";

/**
 * Default scenario input plus the unit and allowed range of every field.
 * Lets other tools (e.g. the Heatload Yield Modeller) build a complete,
 * valid scenario by overriding only the values they know.
 */
export function GET() {
  const fields = Object.fromEntries(
    NUMERIC_FIELD_KEYS.map((key) => {
      const { label, group, unit, min, max, integer = false } = fieldSpec(key);
      return [key, { label, group, unit, min, max, integer }];
    }),
  );
  return Response.json({ input: defaultScenarioInput(), businessModels: BUSINESS_MODELS, fields });
}
