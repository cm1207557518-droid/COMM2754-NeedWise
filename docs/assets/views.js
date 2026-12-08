import { catalogue } from "./household.js?v=0.4.3";
import { money, optimise, promotionBaseline, totals } from "./engine.js?v=0.4.3";
import { pageHeading } from "./ui.js?v=0.4.3";
import { renderInventory } from "./inventory-view.js?v=0.4.3";
import { renderPreferences } from "./preferences-view.js?v=0.4.3";
import { renderShopping, taskDialog } from "./shopping-view.js?v=0.4.3";
import { renderLookup } from "./lookup-view.js?v=0.4.3";
import { renderConsumptionCalendar } from "./calendar-view.js?v=0.4.3";
export { renderLookupResult } from "./lookup-view.js?v=0.4.3";
import { renderMissionHome, renderMissionSetup } from "./mission-view.js?v=0.4.3";
import { renderSetupDialog, renderQuickStockDialog } from "./quick-entry.js?v=0.4.3";
import { renderPageHelp } from "./help-view.js?v=0.4.3";
import { renderAssistantSupport } from "./assistant-ui.js?v=0.4.3";
// Page templates are grouped by task. app.js handles saves and navigation.
export const pageLabels = {
  dashboard: "Shopping assistant",
  inventory: "Check your stock",
  shopping: "Review & shop",
  "shop-setup": "Plan this shop",
  calendar: "Refill calendar",
  lookup: "Product & receipt",
  assistant: "Shopping assistant",
  lab: "Algorithm lab",
  settings: "Household preferences",
  about: "Help & methods",
};
function comparisonBar(label, value, maximum, displayed, baseline = false) {
  return /* HTML */ `
    <div class="statbar">
      <span>${label}</span>
      <div class="bar ${baseline ? "orange" : ""}">
        <span style="width:${Math.min(100, (value / maximum) * 100)}%"></span>
      </div>
      <strong>${displayed}</strong>
    </div>
  `;
}
function renderLab(state) {
  const needWise = totals(
    optimise(state.categories, catalogue(state), state.prefs),
  );
  const baseline = totals(
    promotionBaseline(state.categories, catalogue(state), state.prefs),
  );
  const maximumCost = Math.max(1, needWise.cost, baseline.cost);
  return /* HTML */ `
    ${pageHeading(
      "ALGORITHM LAB",
      "Different goals. Different baskets.",
      "Compare two rules on the same household, catalogue, and budget. Change your preferences to explore the result.",
    )}
    <div class="grid2 comparison-grid">
      <section class="panel comparison-card">
        <span class="pill">DEMAND FIRST</span>
        <h2>NeedWise</h2>
        <p class="muted">Uses stock, forecast demand, and your preferences.</p>
        <div class="card">
          <div class="label">Planned spend</div>
          <div class="value">${money(needWise.cost)}</div>
        </div>
        <dl class="comparison-facts">
          <div>
            <dt>Demand coverage</dt>
            <dd>${Math.round(needWise.coverage * 100)}%</dd>
          </div>
          <div>
            <dt>Unnecessary categories</dt>
            <dd>${needWise.unnecessary}</dd>
          </div>
          <div>
            <dt>Categories with excess stock</dt>
            <dd>${needWise.extraCategories}</dd>
          </div>
        </dl>
      </section>
      <section class="panel comparison-card">
        <span class="pill neutral">DISCOUNT FIRST</span>
        <h2>Promotion-first baseline</h2>
        <p class="muted">Chooses one highest-discount item per category.</p>
        <div class="card">
          <div class="label">Planned spend</div>
          <div class="value">${money(baseline.cost)}</div>
        </div>
        <dl class="comparison-facts">
          <div>
            <dt>Demand coverage</dt>
            <dd>${Math.round(baseline.coverage * 100)}%</dd>
          </div>
          <div>
            <dt>Unnecessary categories</dt>
            <dd>${baseline.unnecessary}</dd>
          </div>
          <div>
            <dt>Categories with excess stock</dt>
            <dd>${baseline.extraCategories}</dd>
          </div>
        </dl>
      </section>
    </div>
    <section class="panel">
      <div class="section-heading compact">
        <h2>See the difference</h2>
        <button class="secondary" data-go="settings">
          Adjust recommendation weights
        </button>
      </div>
      <h3>Planned spending</h3>
      ${comparisonBar(
        "NeedWise",
        needWise.cost,
        maximumCost,
        money(needWise.cost),
      )}${comparisonBar(
        "Promotion-first",
        baseline.cost,
        maximumCost,
        money(baseline.cost),
        true,
      )}
      <h3 class="chart-subheading">Demand coverage</h3>
      ${comparisonBar(
        "NeedWise",
        needWise.coverage,
        1,
        `${Math.round(needWise.coverage * 100)}%`,
      )}${comparisonBar(
        "Promotion-first",
        baseline.coverage,
        1,
        `${Math.round(baseline.coverage * 100)}%`,
        true,
      )}
    </section>
    <details class="panel help-details">
      <summary>What this comparison can tell you</summary>
      <p>
        This is a controlled toy comparison, not evidence about a real retailer
        or real savings. The baseline uses inventory order, which affects its
        results. All prices, discounts, and products are fictional.
      </p>
    </details>
  `;
}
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
    <section class="panel method">
      <h2>Explore the planning rules</h2>
      <p>
        The comparison is here when you want to understand the method behind a
        suggestion.
      </p>
      <button class="secondary" data-go="lab">
        Compare the two planning rules
      </button>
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
      Version 0.4.3 · Plain JavaScript implementation · AI-assisted draft.
      Review your module’s academic integrity rules and document your own
      changes, learning, and tests.
    </p>
  `;
}
function manualPageNavigation(page) {
  const steps = [
    ["settings", "Household preferences"],
    ["inventory", "Check your stock"],
    ["shop-setup", "Plan this shop"],
    ["shopping", "Review & shop"],
  ];
  const index = steps.findIndex(([route]) => route === page);
  if (index === -1) return "";
  const next = steps[index + 1];
  return `<nav class="setup-page-nav" aria-label="Manual setup navigation">
    <button class="text-button" type="button" data-go="dashboard">← Back to setup steps</button>
    <span>Step ${index + 1} of ${steps.length}</span>
    ${next ? `<button class="secondary" type="button" data-go="${next[0]}">Next: ${next[1]}</button>` : ""}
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
      content = renderMissionHome(state, renderAssistantSupport(state));
  }
  return (
    manualPageNavigation(page) +
    content +
    renderPageHelp(page) +
    (page === "inventory"
      ? ""
      : renderSetupDialog(state) + renderQuickStockDialog(state)) +
    (["shopping", "calendar"].includes(page) ? "" : taskDialog())
  );
}
