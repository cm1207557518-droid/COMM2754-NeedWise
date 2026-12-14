import { renderInventory } from "./inventory-view.js";
import { renderPreferences } from "./preferences-view.js";
import { renderMissionSetup } from "./mission-view.js";
import { renderTemplate } from "./dom.js";
import { renderLookup } from "./lookup-view.js";
import { renderConsumptionCalendar } from "./calendar-view.js";
import { renderMissionHome } from "./home-view.js";
import { renderSetupDialog, renderQuickStockDialog } from "./quick-entry-view.js";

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
export function renderPage(page, state, lookupId, calendarOptions) {
  let content;
  switch (page) {
    case "inventory":
      content = renderInventory(state);
      break;
    case "shop-setup":
    case "shopping":
      content = renderMissionSetup(state) + renderTemplate("task-dialog");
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
      content = renderMissionHome(state);
  }
  if (page !== "inventory") {
    content += renderSetupDialog(state);
    content += renderQuickStockDialog(state);
  }
  if (!["shopping", "shop-setup", "calendar"].includes(page)) {
    content += renderTemplate("task-dialog");
  }
  return content;
}
