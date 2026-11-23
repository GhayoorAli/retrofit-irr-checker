"use client";

import { BUSINESS_MODELS, INPUT_GROUPS, NUMERIC_FIELD_KEYS, fieldSpec, type BusinessModel, type NumericFieldKey } from "@/domain/inputs";
import { displayUnit, fromDisplayValue, toDisplayValue } from "@/lib/format";

/** Form state: numbers may be NaN while the user is typing; the schema reports those as errors. */
export type DraftInput = { model: BusinessModel } & Record<NumericFieldKey, number>;

const MODEL_LABELS: Record<BusinessModel, { title: string; text: string }> = {
  contracting: { title: "Contracting", text: "re-green invests, owner pays nothing and receives a roof lease." },
  ownerFinancing: { title: "Owner financing", text: "Owner invests and keeps the agreed share of the operating result." },
};

interface InputFormProps {
  value: DraftInput;
  errors: Partial<Record<string, string>>;
  highlighted?: NumericFieldKey;
  onChange: (next: DraftInput) => void;
}

function NumberField({ field, value, error, highlighted, onChange }: {
  field: NumericFieldKey;
  value: number;
  error?: string;
  highlighted: boolean;
  onChange: (value: number) => void;
}) {
  const spec = fieldSpec(field);
  const unit = displayUnit(spec.unit);
  const id = `input-${field}`;
  return (
    <div className={`rounded-md px-2 py-1.5 ${highlighted ? "bg-amber-50 ring-1 ring-amber-300" : ""}`}>
      <label htmlFor={id} className="block text-xs text-ink-2">
        {spec.label}
      </label>
      <div className="mt-1 flex items-center rounded-md border border-line bg-card focus-within:border-accent focus-within:ring-1 focus-within:ring-accent">
        <input
          id={id}
          name={field}
          type="number"
          inputMode="decimal"
          step="any"
          value={Number.isNaN(value) ? "" : toDisplayValue(value, spec.unit)}
          onChange={(event) => onChange(event.target.value === "" ? Number.NaN : fromDisplayValue(event.target.valueAsNumber, spec.unit))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : spec.help ? `${id}-help` : undefined}
          className="tabular h-8 w-full min-w-0 rounded-md bg-transparent px-2.5 text-sm outline-none"
        />
        {unit && <span className="shrink-0 pr-2.5 text-xs text-ink-3">{unit}</span>}
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-critical">
          {error}
        </p>
      ) : (
        spec.help && (
          <p id={`${id}-help`} className="mt-1 text-xs text-ink-3">
            {spec.help}
          </p>
        )
      )}
    </div>
  );
}

export function InputForm({ value, errors, highlighted, onChange }: InputFormProps) {
  const setField = (field: NumericFieldKey, fieldValue: number) => onChange({ ...value, [field]: fieldValue });

  return (
    <div className="space-y-3">
      <fieldset className="rounded-lg border border-line bg-card p-4">
        <legend className="px-1 text-sm font-semibold">Business model</legend>
        <div className="grid gap-2">
          {BUSINESS_MODELS.map((model) => (
            <label
              key={model}
              className={`flex cursor-pointer gap-3 rounded-md border p-3 text-sm ${value.model === model ? "border-accent bg-green-50/50" : "border-line"}`}
            >
              <input
                type="radio"
                name="model"
                value={model}
                checked={value.model === model}
                onChange={() => onChange({ ...value, model })}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium">{MODEL_LABELS[model].title}</span>
                <span className="block text-xs text-ink-2">{MODEL_LABELS[model].text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {INPUT_GROUPS.map((group, index) => {
        const fields = NUMERIC_FIELD_KEYS.filter((key) => fieldSpec(key).group === group.id);
        const groupErrors = fields.filter((key) => errors[key]).length;
        const containsHighlight = highlighted !== undefined && fields.includes(highlighted);
        return (
          <details key={group.id} open={index < 2 || groupErrors > 0 || containsHighlight} className="group rounded-lg border border-line bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold">
              <span>
                {group.label}
                {groupErrors > 0 && <span className="ml-2 text-xs font-normal text-critical">{groupErrors} to fix</span>}
              </span>
              <span aria-hidden className="text-ink-3 transition-transform group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="grid gap-1 px-2 pb-3">
              {fields.map((field) => (
                <NumberField
                  key={field}
                  field={field}
                  value={value[field]}
                  error={errors[field]}
                  highlighted={highlighted === field}
                  onChange={(fieldValue) => setField(field, fieldValue)}
                />
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
