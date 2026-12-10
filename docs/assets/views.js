import { renderInventory } from "./inventory-view.js?v=0.4.25";
import { renderPreferences } from "./preferences-view.js?v=0.4.25";
import { renderShopping, taskDialog } from "./shopping-view.js?v=0.4.25";
import { renderLookup } from "./lookup-view.js?v=0.4.25";
import { renderConsumptionCalendar } from "./calendar-view.js?v=0.4.25";
export { renderLookupResult } from "./lookup-view.js?v=0.4.25";
import { renderMissionHome, renderMissionSetup } from "./mission-view.js?v=0.4.25";
import { missionSummary } from "./mission.js?v=0.4.25";
import { renderSetupDialog, renderQuickStockDialog } from "./quick-entry.js?v=0.4.25";
import { renderAssistantSupport } from "./assistant-ui.js?v=0.4.25";
// Page templates are grouped by task. app.js handles saves and navigation.
export const pageLabels = {
  dashboard: "Shopping assistant",
  inventory: "Check your stock",
  shopping: "Review & shop",
  "shop-setup": "Plan this shop",
  calendar: "Refill calendar",
  lookup: "Product & receipt",
  assistant: "Shopping assistant",
  lab: "Shopping assistant",
  settings: "Household preferences",
  about: "Shopping assistant",
};
export function renderPageNavigation(page, state) {
  const steps = [
    ["settings", "Household preferences"],
    ["inventory", "Check your stock"],
    ["shop-setup", "Plan this shop"],
    ["shopping", "Review & shop"],
  ];
  const index = steps.findIndex(([route]) => route === page);
  if (index === -1) return "";
  const next = steps[index + 1];
  const summary = page === "shop-setup" && state ? missionSummary(state) : null;
  const blockedReason = !summary
    ? ""
    : summary.stage === "idle"
      ? "Start this shop first"
      : summary.stage === "checking" || summary.checks.length
        ? "Finish the checks first"
        : "";
  return `<nav class="setup-page-nav" aria-label="Manual setup navigation">
    <button class="text-button" type="button" data-go="dashboard">← Back to setup steps</button>
    <span>Step ${index + 1} of ${steps.length}</span>
    ${next
      ? blockedReason
        ? `<span class="setup-page-next-locked">${blockedReason}</span>`
        : `<button class="secondary" type="button" data-go="${next[0]}">Next: ${next[1]}</button>`
      : ""}
  </nav>`;
}
export function renderPage(page, state, lookupId, calendarOptions) {
  let content;
  switch (page) {
    case "assistant":
      content = renderMissionHome(state, renderAssistantSupport(state));
      break;
    case "inventory":
      content = renderInventory(state);
      break;
    case "shop-setup":
      content = renderMissionSetup(state);
      break;
    case "shopping":
      content = renderShopping(state);
      break;
    case "calendar":
      content = renderConsumptionCalendar(state, calendarOptions);
      break;
    case "lookup":
      content = renderLookup(state, lookupId);
      break;
    case "settings":
      content = renderPreferences(state);
      break;
    default:
      content = renderMissionHome(state, renderAssistantSupport(state));
  }
  return (
    content +
    (page === "inventory"
      ? ""
      : renderSetupDialog(state) + renderQuickStockDialog(state)) +
    (["shopping", "calendar"].includes(page) ? "" : taskDialog())
  );
}
