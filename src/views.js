import { renderInventory } from "./inventory-view.js";
import { renderPreferences } from "./preferences-view.js";
import { renderShopping, taskDialog } from "./shopping-view.js";
import { renderLookup } from "./lookup-view.js";
import { renderConsumptionCalendar } from "./calendar-view.js";
export { renderLookupResult } from "./lookup-view.js";
import { renderMissionHome } from "./mission-view.js";
import { renderSetupDialog, renderQuickStockDialog } from "./quick-entry.js";
import { renderAssistantSupport } from "./assistant-ui.js";
// Page templates are grouped by task. app.js handles saves and navigation.
export const pageLabels = {
  dashboard: "Shopping assistant",
  inventory: "Check your stock",
  shopping: "Shop",
  "shop-setup": "Shop",
  calendar: "Refill calendar",
  lookup: "Product & receipt",
  assistant: "Shopping assistant",
  lab: "Shopping assistant",
  settings: "Household preferences",
  about: "Shopping assistant",
};
export function renderPageNavigation() {
  return "";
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
    (["shopping", "shop-setup", "calendar"].includes(page) ? "" : taskDialog())
  );
}
