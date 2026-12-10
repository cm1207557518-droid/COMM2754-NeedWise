import { readScenario } from "./scenarios.js?v=0.4.33";
import { renderScenarioFields } from "./scenarios-view.js?v=0.4.33";

export function syncScenarioType(form, setDefault = false) {
  const type = form?.elements.namedItem("scenarioType")?.value;
  const multiplier = form?.elements.namedItem("multiplier");
  if (!multiplier) return;
  multiplier.readOnly = type === "away";
  multiplier.setAttribute("aria-readonly", String(multiplier.readOnly));
  if (type === "away") multiplier.value = "0";
  else if (setDefault) multiplier.value = type === "visitors" ? "4" : "1";
}

export function installScenarios(app) {
  let origin = null;
  let editing = "";
  const get = (id) => document.getElementById(id);

  function restoreFocus(id = editing) {
    const scope = origin?.closest("#calendarDateDialog")
      ? get("calendarDateDialog") || document
      : document;
    const buttons = [
      ...scope.querySelectorAll("[data-edit-scenario], [data-add-scenario]"),
    ];
    const target = origin?.isConnected
      ? origin
      : buttons.find((button) =>
          id
            ? button.dataset.editScenario === id
            : button.hasAttribute("data-add-scenario"),
        );
    const details = target?.closest("details");
    if (details) details.open = true;
    target?.focus({ preventScroll: true });
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !app.canSave()) return;
    const button = event.target.closest(
      "[data-add-scenario], [data-edit-scenario]",
    );
    if (!button || button.disabled || !get("scenarioDialog")) return;
    event.preventDefault();
    editing = button.dataset.editScenario || "";
    const item = editing
      ? app.getState().prefs.adjustments.find((item) => item.id === editing)
      : {
          start: app.getDate(),
          end: app.getDate(),
          scenarioType: "visitors",
          multiplier: 4,
        };
    if (!item) return;
    origin = button;
    get("scenarioFields").innerHTML = renderScenarioFields(item);
    get("scenarioTitle").textContent = editing
      ? "Edit scenario"
      : "Add a scenario";
    get("scenarioError").hidden = true;
    app.openDialog("scenarioDialog");
    get("scenarioDialog").onclose = () => restoreFocus();
    get("scenarioForm").elements.namedItem("scenarioType").focus();
  });

  document.addEventListener("change", (event) => {
    if (event.target instanceof Element && event.target.name === "scenarioType")
      syncScenarioType(event.target.closest("form"), true);
  });

  document.addEventListener("submit", async (event) => {
    if (
      !(event.target instanceof HTMLFormElement) ||
      event.target.id !== "scenarioForm"
    )
      return;
    event.preventDefault();
    if (!app.canSave()) return;
    try {
      const item = readScenario(Object.fromEntries(new FormData(event.target)));
      const next = structuredClone(app.getState());
      const index = next.prefs.adjustments.findIndex(
        (record) => record.id === item.id,
      );
      if (item.id && index < 0)
        throw new Error("This scenario has changed. Reload the latest data.");
      if (index >= 0) next.prefs.adjustments[index] = item;
      else
        next.prefs.adjustments.push({
          ...item,
          id: "routine-" + crypto.randomUUID(),
        });
      const saved = await app.persist(
        next,
        "Scenario saved. Forecasts and calendar recalculated.",
        false,
        "scenarioForm",
      );
      if (saved) restoreFocus();
    } catch (cause) {
      const error = get("scenarioError");
      error.textContent =
        cause instanceof Error ? cause.message : "Check the scenario fields.";
      error.hidden = false;
      const invalid = [...event.target.elements].find(
        (field) => field.willValidate && !field.validity.valid,
      );
      (invalid || event.target.elements.namedItem("start"))?.focus();
    }
  });

  return { syncScenarioType };
}
