import { BUSINESS_MODELS, NUMERIC_FIELD_KEYS, fieldSpec, scenarioInputSchema, type ScenarioInput } from "@/domain/inputs";

/** Small seeded generator (mulberry32) so a failing fuzz case can be reproduced from its seed. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Valid scenario inputs spread over the whole allowed range of every field,
 * including the range ends, where caps and divisions are most likely to break.
 */
export function randomScenarioInputs(count: number, seed = 1): ScenarioInput[] {
  const random = mulberry32(seed);
  const inputs: ScenarioInput[] = [];

  while (inputs.length < count) {
    const candidate: Record<string, unknown> = { model: BUSINESS_MODELS[random() < 0.5 ? 0 : 1] };
    for (const key of NUMERIC_FIELD_KEYS) {
      const { min, max, integer } = fieldSpec(key);
      const roll = random();
      // One value in five sits exactly on a range end.
      const value = roll < 0.1 ? min : roll < 0.2 ? max : min + random() * (max - min);
      candidate[key] = integer ? Math.round(value) : value;
    }
    candidate.loanTenorYears = Math.min(candidate.loanTenorYears as number, candidate.horizonYears as number);

    const parsed = scenarioInputSchema.safeParse(candidate);
    if (parsed.success) inputs.push(parsed.data);
  }
  return inputs;
}
