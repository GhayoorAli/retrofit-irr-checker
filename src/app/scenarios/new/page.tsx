import { defaultScenarioInput } from "@/domain/inputs";
import { ScenarioWorkspace } from "@/components/workspace/ScenarioWorkspace";

export const metadata = { title: "New scenario · Retrofit IRR Checker" };

export default function NewScenarioPage() {
  return (
    <ScenarioWorkspace
      scenario={{ id: null, name: "New office building", description: "", input: defaultScenarioInput() , updatedAt: null }}
      latestRun={null}
    />
  );
}
