import { renderLab } from "./lab-view.js?v=0.3.1";
import { pageHeading } from "./ui.js?v=0.3.1";
import { renderInventory } from "./inventory-view.js?v=0.3.1";
import { renderPreferences } from "./preferences-view.js?v=0.3.1";
import { renderShopping, taskDialog } from "./shopping-view.js?v=0.3.1";
import { renderLookup } from "./lookup-view.js?v=0.3.1";
import { renderConsumptionCalendar } from "./calendar-view.js?v=0.3.1";
export { renderLookupResult } from "./lookup-view.js?v=0.3.1";
import { renderWeeklyOverview } from "./weekly-view.js?v=0.3.1";
import { renderSetupDialog, renderQuickStockDialog } from "./quick-entry.js?v=0.3.1";
import { renderPageHelp } from "./help-view.js?v=0.3.1";
import { renderAssistantPage } from "./assistant-ui.js?v=0.3.1";
// Page templates are grouped by task. app.js handles saves and navigation.
export const pageLabels = {
  dashboard: "Your week",
  inventory: "My inventory",
  shopping: "Shopping plan",
  calendar: "Consumption calendar",
  lookup: "Product & receipt",
  assistant: "AI assistant",
  lab: "Algorithm lab",
  settings: "Preferences",
  about: "About & methodology",
};
function renderAbout() {
  return /* HTML */ `
    ${pageHeading(
      "ABOUT & METHODOLOGY",
      "A more intentional way to shop.",
      "A coursework prototype exploring transparent recommendations and consumer agency.",
    )}
    <div class="method-grid">
      <section class="panel method-step">
        <span class="step-number">01</span>
        <h2>Start with need</h2>
        <p>
          Use recorded stock and daily usage to estimate what your household
          will need.
        </p>
      </section>
      <section class="panel method-step">
        <span class="step-number">02</span>
        <h2>Respect the budget</h2>
        <p>
          Compare pack sizes and prices within your remaining planning budget.
        </p>
      </section>
      <section class="panel method-step">
        <span class="step-number">03</span>
        <h2>Keep you in control</h2>
        <p>
          Review every recommendation. Record a purchase only after you have
          made it.
        </p>
      </section>
    </div>
    <section class="panel method">
      <h2>Why a “do not buy” recommendation matters</h2>
      <p>
        How can a recommendation system support consumer autonomy instead of
        maximising purchases? Showing when your stock is sufficient, and letting
        you adjust the objective, are design responses to this question.
      </p>
    </section>
    <details class="panel method">
      <summary>The forecasting and optimisation method</summary>
      <p>
        Each category uses an exponential moving average with α = 0.45. Forecast
        demand includes expected consumption and safety stock, minus estimated
        current stock. Dated usage records train the rate, and travel or
        visitors can adjust future consumption.
      </p>
      <p>
        Products that fail brand, fragrance or ingredient constraints are
        excluded. Unknown data never establishes a safety match. A
        multiple-choice knapsack algorithm compares pack counts using a budget
        in integer pence. Demand coverage and urgency come first. Lowest cost,
        preference first and minimal waste use different secondary objectives;
        weighted metrics refine candidate quality.
      </p>
      <p>
        At most one product per category and 100 packs per product are
        considered. The model does not predict seasonality, live prices or
        ingredient safety.
      </p>
    </details>
    <details class="panel method">
      <summary>Prototype scope and data</summary>
      <p>
        The starting catalogue and stock are synthetic; user-entered products
        are labelled separately. Camera and image barcode decoding run locally.
        Receipt images use a real, locally running OCR model; you review each
        line before saving. One-sentence routine shortcuts use explicit local
        rules and create editable drafts. The AI assistant interface provides
        local planning previews with reviewable actions; its chat model is not
        connected. No live product database, AI language model, cloud account,
        automatic ordering or closed-page background notifications are
        implemented.
      </p>
      <p>
        Personal records stay in this browser. Clearing site data removes them.
        Recorded stock changes through factual events. Forecast stock is an
        estimate that changes with dates, usage records and routine adjustments.
        Planned purchases affect the calendar scenario only until confirmed.
      </p>
    </details>
    <details class="panel method">
      <summary>Reading and critical evaluation</summary>
      <p>
        Starting points for independent reading: Mathur et al. (2019),
        <a href="https://doi.org/10.1145/3359183">Dark Patterns at Scale</a>
        , and the UK Competition and Markets Authority’s work on unit pricing.
        Course-required literature and your own critical reflection must be
        added and verified.
      </p>
      <p>
        Synthetic algorithm comparisons do not establish real-world savings or
        retailer behaviour.
      </p>
    </details>
    <p class="version-note">
      Version 0.3.1 · Plain JavaScript implementation · AI-assisted draft.
      Review your module’s academic integrity rules and document your own
      changes, learning, and tests.
    </p>
  `;
}
export function renderPage(page, state, lookupId, calendarOptions) {
  let content;
  switch (page) {
    case "assistant":
      content = renderAssistantPage(state);
      break;
    case "inventory":
      content = renderInventory(state);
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
    case "lab":
      content = renderLab(state);
      break;
    case "settings":
      content = renderPreferences(state);
      break;
    case "about":
      content = renderAbout();
      break;
    default:
      content = renderWeeklyOverview(state);
  }
  return (
    content +
    renderPageHelp(page) +
    (page === "inventory"
      ? ""
      : renderSetupDialog(state) + renderQuickStockDialog(state)) +
    (["shopping", "calendar"].includes(page) ? "" : taskDialog())
  );
}
