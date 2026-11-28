import { expect, test } from "@playwright/test";
import { createScenario, uniqueName } from "./helpers";

test.describe("scenario list", () => {
  test("loads the 25 reference scenarios and reconciles them all", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Load reference scenarios" }).click();
    await expect(page.getByRole("link", { name: "Base case, contracting" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Large logistics site" })).toBeVisible();

    await page.getByRole("button", { name: "Reconcile all with Excel" }).click();
    await expect(page.getByText("Matches Excel").first()).toBeVisible();
    await expect(page.getByText(/differences$/)).toHaveCount(0);
  });

  test("compares two selected scenarios", async ({ page, request }) => {
    const first = uniqueName("Compare A");
    const second = uniqueName("Compare B");
    await createScenario(request, first);
    await createScenario(request, second, { model: "ownerFinancing" });

    await page.goto("/");
    await page.getByRole("checkbox", { name: `Select ${first} for comparison` }).check();
    await page.getByRole("checkbox", { name: `Select ${second} for comparison` }).check();
    await page.getByRole("link", { name: "Compare (2)" }).click();

    await expect(page).toHaveURL(/\/compare\?ids=/);
    await expect(page.getByRole("columnheader", { name: first })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: second })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Project IRR" })).toBeVisible();
  });
});

test.describe("scenario workspace", () => {
  test("creates a scenario and persists edits", async ({ page }) => {
    const name = uniqueName("E2E office");
    await page.goto("/scenarios/new");
    await page.getByLabel("Scenario name").fill(name);
    await page.getByRole("button", { name: "Create scenario" }).click();
    await expect(page).toHaveURL(/\/scenarios\/[0-9a-f-]{36}$/);
    await expect(page.getByText("All changes saved")).toBeVisible();

    const capacity = page.getByLabel("PV capacity");
    const projectIrr = page.getByRole("group", { name: "Project IRR" });
    const irrBefore = await projectIrr.textContent();
    await capacity.fill("1000");
    // Next keeps the previous route (/scenarios/new) mounted but hidden, so match visible text only.
    await expect(page.getByText("Unsaved changes").filter({ visible: true })).toBeVisible();
    await expect(projectIrr).not.toHaveText(irrBefore ?? "");

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("All changes saved").filter({ visible: true })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("PV capacity")).toHaveValue("1000");
  });

  test("blocks saving while an input is invalid", async ({ page, request }) => {
    const id = await createScenario(request, uniqueName("Invalid input"));
    await page.goto(`/scenarios/${id}`);

    await page.getByLabel("PV capacity").fill("");
    await expect(page.getByText("Enter a number")).toBeVisible();
    await expect(page.getByText("Some inputs are invalid")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  test("shows plausibility warnings and jumps to the input", async ({ page, request }) => {
    const id = await createScenario(request, uniqueName("High grid fee"), { gridFee: 40 });
    await page.goto(`/scenarios/${id}`);

    await expect(page.getByText(/Netzentgelt of 40 ct\/kWh/)).toBeVisible();
    await page.getByRole("button", { name: "Go to input: Netzentgelt (energy component)" }).click();
    await expect(page.getByRole("spinbutton", { name: "Netzentgelt (energy component)" })).toBeFocused();
  });

  test("explains a value in the cashflow table", async ({ page, request }) => {
    const id = await createScenario(request, uniqueName("Explain"));
    await page.goto(`/scenarios/${id}`);
    await page.getByRole("tab", { name: "Cashflow table" }).click();

    await page.getByRole("button", { name: "Heat revenue, year 3: explain" }).click();
    await expect(page.getByRole("heading", { name: "Heat revenue, year 3" })).toBeVisible();
    await expect(page.getByText("hpHeat × heatPriceIndexed ÷ 100")).toBeVisible();
  });

  test("shows the sensitivity tornado", async ({ page, request }) => {
    const id = await createScenario(request, uniqueName("Sensitivity"));
    await page.goto(`/scenarios/${id}`);
    await page.getByRole("tab", { name: "Sensitivity" }).click();
    await expect(page.getByText("What moves the project IRR")).toBeVisible();
    const row = page.getByRole("figure").getByTitle("PV specific yield");
    await expect(row).toBeVisible();

    // Hovering a row shows the input values behind its two bars.
    const tooltip = page.getByRole("tooltip").filter({ hasText: "PV specific yield" });
    await expect(tooltip).toBeHidden();
    await row.hover();
    await expect(tooltip).toContainText("720 kWh/kWp → IRR 2.80 %");
    await expect(tooltip).toContainText("1,080 kWh/kWp → IRR 7.57 %");
  });

  test("answers at a glance whether the project is viable", async ({ page, request }) => {
    const viable = await createScenario(request, uniqueName("Viable"));
    await page.goto(`/scenarios/${viable}`);
    const verdict = page.getByRole("region", { name: "Verdict" });
    await expect(verdict.getByRole("heading")).toContainText("Viable");
    await expect(verdict.getByText(/Lowest DSCR 1\.31/)).toBeVisible();

    const failing = await createScenario(request, uniqueName("Not viable"), { tenantPrice: 0, heatPrice: 0, feedInTariff: 0 });
    await page.goto(`/scenarios/${failing}`);
    await expect(page.getByRole("region", { name: "Verdict" }).getByRole("heading")).toContainText("Not viable");
  });

  test("shows the offer from the building owner's side for both models", async ({ page, request }) => {
    const id = await createScenario(request, uniqueName("Owner offer"));
    await page.goto(`/scenarios/${id}`);
    await page.getByRole("tab", { name: "Owner offer" }).click();

    await expect(page.getByRole("heading", { name: "Offer for the building owner" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Your investment" })).toContainText("€0");
    await expect(page.getByRole("group", { name: "Roof lease per year" })).toContainText("€12,000");
    await expect(page.getByRole("group", { name: "Plant passes to you" })).toContainText("€1");
    await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();

    await page.getByRole("radio", { name: /Owner financing/ }).check();
    await expect(page.getByRole("group", { name: "Your investment" })).toContainText("€1,138,800");
    await expect(page.getByRole("group", { name: "Return on your own funds" })).toBeVisible();
  });

  test("deletes a scenario", async ({ page, request }) => {
    const name = uniqueName("To delete");
    const id = await createScenario(request, name);
    await page.goto(`/scenarios/${id}`);

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    expect((await request.get(`/api/scenarios/${id}`)).status()).toBe(404);
  });
});

test.describe("Excel check", () => {
  test("reconciles a scenario and downloads the workbook", async ({ page, request }) => {
    const name = uniqueName("Excel check");
    const id = await createScenario(request, name);
    await page.goto(`/scenarios/${id}`);
    await page.getByRole("tab", { name: "Excel check" }).click();
    await expect(page.getByText("This scenario has not been reconciled yet.")).toBeVisible();

    await page.getByRole("button", { name: "Reconcile now" }).click();
    await expect(page.getByText("Matches Excel")).toBeVisible();
    await expect(page.getByText("844", { exact: true })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download .xlsx" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^excel-check-.*-reference-model\.xlsx$/);
  });
});
