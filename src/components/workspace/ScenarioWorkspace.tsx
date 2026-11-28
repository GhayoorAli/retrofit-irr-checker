"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { deleteScenarioAction, saveScenarioAction } from "@/app/actions";
import { scenarioInputSchema, type NumericFieldKey, type ScenarioInput } from "@/domain/inputs";
import { runModel } from "@/domain/model";
import { computeOwnerOffer } from "@/domain/ownerOffer";
import { checkPlausibility } from "@/domain/plausibility";
import { sensitivity } from "@/domain/sensitivity";
import { assessProject } from "@/domain/verdict";
import { fieldErrors } from "@/lib/fieldErrors";
import type { ReconciliationRun } from "@/server/scenarioService";
import { TornadoChart } from "../charts/TornadoChart";
import { Button, Card } from "../ui";
import { CashflowTable } from "./CashflowTable";
import { InputForm, type DraftInput } from "./InputForm";
import { Overview } from "./Overview";
import { OwnerOfferPanel } from "./OwnerOfferPanel";
import { ReconciliationPanel } from "./ReconciliationPanel";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "offer", label: "Owner offer" },
  { id: "cashflow", label: "Cashflow table" },
  { id: "sensitivity", label: "Sensitivity" },
  { id: "excel", label: "Excel check" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export interface WorkspaceScenario {
  id: string | null;
  name: string;
  description: string;
  input: ScenarioInput;
  /** Null until the scenario has been saved once. */
  updatedAt: string | null;
}

export function ScenarioWorkspace({ scenario, latestRun }: { scenario: WorkspaceScenario; latestRun: ReconciliationRun | null }) {
  const router = useRouter();
  const [name, setName] = useState(scenario.name);
  const [description, setDescription] = useState(scenario.description);
  const [draft, setDraft] = useState<DraftInput>(scenario.input);
  const [saved, setSaved] = useState({ name: scenario.name, description: scenario.description, input: scenario.input });
  const [updatedAt, setUpdatedAt] = useState(scenario.updatedAt);
  const [tab, setTab] = useState<TabId>("overview");
  const [highlighted, setHighlighted] = useState<NumericFieldKey>();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  // Results keep showing the last valid input while the user is mid-edit.
  const [input, setInput] = useState<ScenarioInput>(scenario.input);

  const errors = useMemo(() => fieldErrors(draft), [draft]);
  const hasInputErrors = Object.keys(errors).length > 0;
  const isValid = !hasInputErrors && name.trim().length > 0;

  const changeDraft = (next: DraftInput) => {
    setDraft(next);
    const parsed = scenarioInputSchema.safeParse(next);
    if (parsed.success) setInput(parsed.data);
  };

  // The engine is pure and fast (well under a millisecond), so results follow every keystroke.
  const result = useMemo(() => runModel(input), [input]);
  const warnings = useMemo(() => checkPlausibility(input, result), [input, result]);
  const verdict = useMemo(() => assessProject(input, result), [input, result]);
  const ownerOffer = useMemo(() => (tab === "offer" ? computeOwnerOffer(input, result) : null), [input, result, tab]);
  const sensitivityData = useMemo(() => (tab === "sensitivity" ? sensitivity(input) : null), [input, tab]);

  const isDirty =
    scenario.id === null ||
    name !== saved.name ||
    description !== saved.description ||
    JSON.stringify(draft) !== JSON.stringify(saved.input);

  const save = () =>
    startSaving(async () => {
      setSaveError(null);
      const response = await saveScenarioAction(scenario.id, { name, description, input: draft });
      if (!response.ok) {
        setSaveError(response.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "));
        return;
      }
      // The server stores trimmed text; mirror that here, or the form would look unsaved forever.
      setName(name.trim());
      setDescription(description.trim());
      setSaved({ name: name.trim(), description: description.trim(), input });
      setUpdatedAt(response.updatedAt);
      if (scenario.id === null) router.push(`/scenarios/${response.id}`);
    });

  const remove = () => {
    const { id } = scenario;
    if (id && window.confirm(`Delete "${saved.name}"? Its reconciliation history is deleted too.`)) {
      startSaving(() => deleteScenarioAction(id));
    }
  };

  const focusField = (field: NumericFieldKey) => {
    setHighlighted(field);
    requestAnimationFrame(() => document.getElementById(`input-${field}`)?.focus());
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="min-w-0 flex-1">
          <label htmlFor="scenario-name" className="sr-only">
            Scenario name
          </label>
          <input
            id="scenario-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Scenario name"
            aria-invalid={name.trim().length === 0 || undefined}
            className="w-full rounded-md bg-transparent text-2xl font-semibold tracking-tight outline-none focus:ring-2 focus:ring-accent"
          />
          <label htmlFor="scenario-description" className="sr-only">
            Description
          </label>
          <input
            id="scenario-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Short description (optional)"
            className="mt-1 w-full rounded-md bg-transparent text-sm text-ink-2 outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-3" aria-live="polite">
            {saving ? "Saving…" : isDirty ? "Unsaved changes" : "All changes saved"}
          </span>
          {scenario.id && (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete
            </Button>
          )}
          <Button variant="primary" onClick={save} disabled={!isValid || !isDirty || saving}>
            {scenario.id ? "Save" : "Create scenario"}
          </Button>
        </div>
      </div>

      {saveError && (
        <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not save: {saveError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] print:block">
        <aside aria-label="Inputs" className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:pr-1 print:hidden">
          <InputForm value={draft} errors={errors} highlighted={highlighted} onChange={changeDraft} />
        </aside>

        <section aria-label="Results" className="min-w-0">
          {hasInputErrors && (
            <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <span aria-hidden>! </span>Some inputs are invalid. Results show the last valid values.
            </p>
          )}

          <div role="tablist" aria-label="Result views" className="mb-5 flex gap-1 border-b border-line print:hidden">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={tab === id}
                aria-controls={`panel-${id}`}
                id={`tab-${id}`}
                onClick={() => setTab(id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === id ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === "overview" && <Overview result={result} verdict={verdict} warnings={warnings} onFocusField={focusField} />}
            {tab === "offer" && ownerOffer && (
              <OwnerOfferPanel offer={ownerOffer} scenarioName={name.trim()} ownerShare={input.ownerYieldShare} />
            )}
            {tab === "cashflow" && <CashflowTable result={result} />}
            {tab === "sensitivity" && sensitivityData && (
              <Card>
                <TornadoChart data={sensitivityData} />
              </Card>
            )}
            {tab === "excel" &&
              (scenario.id ? (
                <ReconciliationPanel scenarioId={scenario.id} initialRun={latestRun} isDirty={isDirty} scenarioUpdatedAt={updatedAt} />
              ) : (
                <p className="text-sm text-ink-2">Create the scenario first; the Excel check runs on saved scenarios.</p>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
