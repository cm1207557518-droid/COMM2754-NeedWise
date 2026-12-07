import { availableBudget, catalogue, currentPlan } from "./household.js?v=0.2.0";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  pageHeading,
  metricCard,
} from "./ui.js?v=0.2.0";
import { renderInventory } from "./inventory-view.js?v=0.2.0";
import { renderPreferences } from "./preferences-view.js?v=0.2.0";
import { renderShopping } from "./shopping-view.js?v=0.2.0";
import { renderLookup } from "./lookup-view.js?v=0.2.0";
import { renderConsumptionCalendar } from "./calendar-view.js?v=0.2.0";
export { renderLookupResult } from "./lookup-view.js?v=0.2.0";
import {
  money,
  optimise,
  predict,
  promotionBaseline,
  totals,
} from "./engine.js?v=0.2.0";
import { buyByLabel } from "./format.js?v=0.2.0";
// All page HTML lives here. app.ts handles the buttons and saved data.
export const pageLabels = {
  dashboard: "Overview",
  inventory: "My inventory",
  shopping: "Shopping plan",
  calendar: "Consumption calendar",
  lookup: "Product lookup",
  lab: "Algorithm lab",
  settings: "Preferences",
  about: "About & methodology",
};
function stockProgress(forecast, horizon) {
  const percentage = Number.isFinite(forecast.days)
    ? Math.max(0, Math.min(100, (forecast.days / horizon) * 100))
    : 100;
  const low = forecast.buyIn <= 7 && forecast.need > 0;
  return /* HTML */ `
    <div
      class="track"
      role="progressbar"
      aria-label="Estimated supply for ${escapeHtml(forecast.category.name)}"
      aria-valuenow="${Math.round(percentage)}"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div class="fill ${low ? "low" : ""}" style="width:${percentage}%"></div>
    </div>
  `;
}
function stockCard(category, state) {
  const forecast = predict(category, state.prefs);
  const needsAttention = forecast.need > 0 && forecast.buyIn <= 7;
  const supply = Number.isFinite(forecast.days)
    ? `${formatNumber(forecast.days)} days left`
    : "No usage recorded";
  return /* HTML */ `
    <article class="stock-card">
      <div class="stock-card-top">
        <div class="product-art ${escapeHtml(category.id)}">
          ${categoryImage(category)}
        </div>
        <span class="pill ${needsAttention ? "warn" : ""}">
          ${forecast.status}
        </span>
      </div>
      <h3>${escapeHtml(category.name)}</h3>
      <p class="stock-amount">
        ${formatNumber(forecast.estimatedStock)}
        <span>${escapeHtml(category.unit)}</span>
      </p>
      ${stockProgress(forecast, state.prefs.horizon)}
      <div class="stock-card-bottom">
        <span class="muted">${supply}</span>
        <button
          class="text-button"
          data-edit="${escapeHtml(category.id)}"
          aria-label="Update ${escapeHtml(category.name)}"
        >
          Update
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </article>
  `;
}
function planningSteps(activePage) {
  const steps = [
    { page: "inventory", label: "Check your stock" },
    { page: "settings", label: "Set your budget" },
    { page: "shopping", label: "Review your plan" },
  ];
  return /* HTML */ `
    <ol class="workflow-steps" aria-label="Your household planning steps">
      ${steps
        .map(
          (step, index) => /* HTML */ `
            <li>
              <button
                class="${step.page === activePage ? "current" : ""}"
                data-go="${step.page}"
                ${step.page === activePage ? 'aria-current="step"' : ""}
              >
                <span class="step-index">${index + 1}</span>
                <span>${step.label}</span>
                <span class="step-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          `,
        )
        .join("")}
    </ol>
  `;
}
function renderOverview(state) {
  const shoppingPlan = currentPlan(state);
  const summary = totals(shoppingPlan);
  const urgent = shoppingPlan.filter(
    (item) => item.forecast.need > 0 && item.forecast.buyIn <= 7,
  );
  const nextPurchases = shoppingPlan
    .filter((item) => item.choice.count > 0)
    .sort((first, second) => first.forecast.buyIn - second.forecast.buyIn)
    .slice(0, 3);
  const budgetPercent =
    availableBudget(state) > 0
      ? Math.min(100, Math.round((summary.cost / availableBudget(state)) * 100))
      : 0;
  return /* HTML */ `
    <section class="welcome-banner">
      <div class="welcome-copy">
        <div class="eyebrow">A LITTLE PLANNING. A LIGHTER BASKET.</div>
        <h1>
          Good for your home.
          <br />
          Better for your budget.
        </h1>
        <p>
          See what is running low, plan your next shop, and leave the extras on
          the shelf.
        </p>
        <div class="actions">
          <button class="primary" data-go="shopping">
            Review shopping plan
            <span aria-hidden="true">→</span>
          </button>
          <button class="secondary" data-go="calendar">
            Open consumption calendar
          </button>
        </div>
        <span class="banner-note">
          Your ${state.prefs.horizon}-day household plan · Local records
        </span>
      </div>
      <div class="welcome-art">
        <img
          src="./images/household-hero.png"
          alt="An illustrated shopping basket with everyday household essentials"
          width="640"
          height="440"
          fetchpriority="high"
        />
      </div>
    </section>

    <div class="cards">
      ${metricCard(
        "Planning budget",
        money(availableBudget(state)),
        `For the next ${state.prefs.horizon} days`,
      )}
      ${metricCard(
        "Planned spend",
        money(summary.cost),
        `${Math.round(summary.coverage * 100)}% of forecast demand covered`,
      )}
      ${metricCard(
        "Due in 7 days",
        String(urgent.length),
        "Categories to check before your next shop",
      )}
    </div>

    <p class="notice">
      Monthly limit ${money(state.prefs.monthlyBudget ?? 3500)} · Actual
      recorded spending this month
      ${money(
        state.ledger
          .filter(
            (event) =>
              event.kind === "purchase" &&
              event.date.startsWith(
                new Date().getFullYear() +
                  "-" +
                  String(new Date().getMonth() + 1).padStart(2, "0"),
              ),
          )
          .reduce((sum, event) => sum + (event.cost || 0), 0),
      )}.
      Planned spend is reserved separately until purchased.
    </p>
    <section class="essentials-section">
      <div class="section-heading">
        <div>
          <div class="eyebrow">A QUICK STOCK CHECK</div>
          <h2>Your everyday essentials</h2>
        </div>
        <button class="text-button" data-go="inventory">
          See all inventory
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <div class="stock-grid">
        ${state.categories
          .map((category) => stockCard(category, state))
          .join("")}
      </div>
    </section>

    <div class="grid2">
      <section class="panel">
        <div class="section-heading compact">
          <h2>Next on your list</h2>
          <span class="small-label">BUY-BY DATE</span>
        </div>
        ${nextPurchases.length
          ? nextPurchases
              .map(
                (item) => /* HTML */ `
                  <div class="recommendation-row">
                    <div class="product-art mini">
                      ${categoryImage(item.forecast.category)}
                    </div>
                    <div class="recommendation-copy">
                      <strong>
                        ${escapeHtml(item.forecast.category.name)}
                      </strong>
                      <span class="muted">
                        ${item.choice.count} ×
                        ${escapeHtml(item.choice.product?.name)}
                      </span>
                    </div>
                    <div class="recommendation-price">
                      <strong>${money(item.choice.cost)}</strong>
                      <span class="muted">
                        ${buyByLabel(item.forecast.buyIn)}
                      </span>
                    </div>
                  </div>
                `,
              )
              .join("")
          : '<div class="empty-state small"><span class="empty-check" aria-hidden="true">✓</span><h3>Your list is clear</h3><p class="muted">No purchases are selected for the current stock and budget.</p></div>'}
        <button class="secondary full-width" data-go="shopping">
          Open shopping plan
          <span aria-hidden="true">→</span>
        </button>
      </section>
      <section class="panel budget-panel">
        <h2>A little room to spare</h2>
        <div class="budget-chart-row">
          <div
            class="budget-ring"
            style="--spent:${budgetPercent}%"
            role="img"
            aria-label="${budgetPercent}% of the planning budget is allocated"
          >
            <div>
              <strong>${budgetPercent}%</strong>
              <span>allocated</span>
            </div>
          </div>
          <div class="budget-legend">
            <div>
              <span class="legend-dot"></span>
              <span>
                Planned spend
                <strong>${money(summary.cost)}</strong>
              </span>
            </div>
            <div>
              <span class="legend-dot pale"></span>
              <span>
                Still available
                <strong>${money(availableBudget(state) - summary.cost)}</strong>
              </span>
            </div>
          </div>
        </div>
        <button class="secondary full-width" data-go="settings">
          Adjust your budget
          <span aria-hidden="true">→</span>
        </button>
      </section>
    </div>

    <details class="panel activity-panel">
      <summary>
        Recent activity
        <span class="muted">
          ${state.events.length
            ? `${state.events.length} recorded updates`
            : "Your updates will appear here"}
        </span>
      </summary>
      ${state.events.length
        ? state.events
            .slice(0, 5)
            .map(
              (event) => /* HTML */ `
                <div class="line">
                  <span>${escapeHtml(event.message)}</span>
                  <span class="muted">${escapeHtml(event.date)}</span>
                </div>
              `,
            )
            .join("")
        : '<p class="muted">No activity yet. The starting household is fictional; update the stock to make it your own.</p>'}
    </details>
  `;
}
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
        No live product database, AI language model, cloud account, automatic
        ordering or closed-page background notifications are implemented.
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
      Version 0.2.0 · Plain JavaScript implementation · AI-assisted draft.
      Review your module’s academic integrity rules and document your own
      changes, learning, and tests.
    </p>
  `;
}
export function renderPage(page, state, lookupId, calendarOptions) {
  switch (page) {
    case "inventory":
      return renderInventory(state);
    case "shopping":
      return renderShopping(state);
    case "calendar":
      return renderConsumptionCalendar(state, calendarOptions);
    case "lookup":
      return renderLookup(state, lookupId);
    case "lab":
      return renderLab(state);
    case "settings":
      return renderPreferences(state);
    case "about":
      return renderAbout();
    default:
      return renderOverview(state);
  }
}
