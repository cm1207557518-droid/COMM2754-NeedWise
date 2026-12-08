import { renderMissionShopping } from "./mission-view.js?v=0.4.3";
import { candidateDetails, money, totals } from "./engine.js?v=0.4.3";
import {
  availableBudget,
  catalogue,
  currentPlan,
  taskList,
} from "./household.js?v=0.4.3";
import { unitPrice } from "./format.js?v=0.4.3";
import {
  escapeHtml,
  formatNumber,
  categoryImage,
  pageHeading,
  metricCard,
  modeOptions,
} from "./ui.js?v=0.4.3";
export function taskActions(task) {
  if (task.status === "completed") return '<span class="pill">Purchased</span>';
  if (task.status === "cancelled")
    return /* HTML */ `<button
      class="secondary"
      data-restore-task="${escapeHtml(task.id)}"
    >
      Restore suggestion
    </button>`;
  return /* HTML */ `<div class="actions">
    <button
      class="primary"
      data-complete-task="${escapeHtml(task.id)}"
      ${task.issue ? 'data-unavailable="true" disabled' : ""}
    >
      Confirm purchased</button
    ><button class="secondary" data-edit-task="${escapeHtml(task.id)}">
      Edit plan</button
    ><button class="text-button" data-postpone-task="${escapeHtml(task.id)}">
      Postpone 1 day</button
    ><button class="text-button" data-reject-task="${escapeHtml(task.id)}">
      Skip this purchase
    </button>
  </div>`;
}
export function taskDialog() {
  return /* HTML */ `<dialog id="taskDialog" aria-labelledby="taskTitle">
    <form id="taskForm">
      <h2 id="taskTitle">Make this plan yours</h2>
      <input type="hidden" name="taskId" />
      <input type="hidden" name="taskAction" value="edit" />
      <p class="muted">
        Change the product, quantity or date. An edit reserves budget before the
        remaining plan is recalculated.
      </p>
      <fieldset id="taskEditFields">
        <label>Product<select name="productId" required></select></label>
        <div class="formgrid">
          <label
            >Pack count<input
              name="count"
              type="number"
              min="1"
              max="100"
              required /></label
          ><label>Planned date<input name="date" type="date" required /></label>
        </div>
      </fieldset>
      <div id="taskPreview"></div>
      <p class="field-hint">
        Only products passing your firm exclusions can be saved. A late date can
        leave a supply gap; check the calendar.
      </p>
      <div class="actions">
        <button class="primary" type="submit" id="taskApply">Save plan</button
        ><button class="secondary" type="button" data-close>Cancel</button>
      </div>
    </form>
  </dialog>`;
}
export function renderShopping(state) {
  const allProducts = catalogue(state);
  const plan = currentPlan(state);
  const summary = totals(plan);
  const tasks = taskList(state);
  const recording =
    state.mission?.stage === "shopping" || state.mission?.stage === "completed";
  return /* HTML */ `${pageHeading(
      "THIS SHOP",
      "Your list, ready to take along.",
      "Check what to buy, adjust a choice, and record what you actually brought home.",
    )}
    ${renderMissionShopping(state)}
    ${recording
      ? '<details class="panel mission-other-suggestions"><summary>Other suggestions and detailed comparisons</summary>'
      : ""}
    <div class="actions capture-actions">
      <button class="secondary" data-open-capture="barcode">
        Scan a product
      </button>
      <button class="secondary" data-open-capture="receipt">
        Record a receipt
      </button>
    </div>
    <div class="toolbar shopping-toolbar">
      <label class="inline-field"
        >Plan priority<select id="planMode" aria-label="Plan priority">
          ${modeOptions(state.prefs.mode)}
        </select></label
      >
      <div class="actions">
        <button class="primary" data-go="assistant">
          Ask your shopping assistant
        </button>
        <button class="secondary" data-go="calendar">View refill dates</button
        ><button class="secondary" id="calendarExport">
          Export calendar (.ics)
        </button>
      </div>
    </div>
    <div class="cards shopping-summary">
      ${metricCard(
        "Basket total",
        money(summary.cost),
        "Planned purchases, including your edits",
      )}${metricCard(
        "Demand coverage",
        `${Math.round(summary.coverage * 100)}%`,
        "Unmet needs remain visible below",
      )}${metricCard(
        "Budget after this plan",
        money(availableBudget(state) - summary.cost),
        "No order is placed by this website",
      )}
    </div>
    <div class="plan-grid shopping-plan-grid">
      ${plan
        .map((item) => {
          const category = item.forecast.category;
          const task = tasks.find(
            (entry) =>
              entry.categoryId === category.id && entry.status !== "completed",
          );
          const details = candidateDetails(
            item.forecast,
            allProducts,
            state.prefs,
          );
          const choice = item.choice;
          return /* HTML */ `<article class="plan-card">
            <div class="plan-card-top">
              <div class="product-art">${categoryImage(category)}</div>
              <span
                class="pill ${item.forecast.need > 0 && !choice.count
                  ? "warn"
                  : ""}"
                >${task?.status === "cancelled"
                  ? "Skipped by you"
                  : item.forecast.need === 0
                    ? "Enough for now"
                    : choice.count
                      ? "Refill planned"
                      : "Unmet need"}</span
              >
            </div>
            <h2>${escapeHtml(category.name)}</h2>
            <p class="muted">
              Estimated stock ${formatNumber(item.forecast.estimatedStock)}
              ${escapeHtml(category.unit)} · Forecast gap
              ${formatNumber(item.forecast.need)} ${escapeHtml(category.unit)}
            </p>
            ${choice.product
              ? `<div class="plan-product-name">${choice.count} × ${escapeHtml(choice.product.name)}</div><div class="split price-row"><strong class="plan-price">${money(choice.cost)}</strong><span>${formatNumber(choice.coverage * 100)}% covered</span></div><p class="unit-price">${escapeHtml(unitPrice(choice.product, category.unit))} · Extra ${formatNumber(choice.extra)} ${escapeHtml(category.unit)}</p>`
              : '<div class="empty-plan"><p>No purchase selected.</p></div>'}
            <p>${escapeHtml(choice.reason)}</p>
            ${task
              ? `<p class="task-date">${task.date} · ${task.manual ? "Your edited plan" : "Suggested date"}${task.issue ? `<span class="warning-text">${escapeHtml(task.issue)}</span>` : ""}</p>${taskActions(task)}`
              : '<button class="secondary" data-go="inventory">Review stock</button>'}
            <details class="reason-details">
              <summary>Compare candidates & scoring</summary>
              <p class="field-hint">
                Metric contributions use your normalised weights. Coverage,
                urgency and the selected mode determine the final basket.
                Product scores are not safety ratings.
              </p>
              <label
                >Sort candidates<select class="candidate-sort">
                  <option value="score">Weighted quality score</option>
                  <option value="price">Pack price</option>
                  <option value="unit">Unit price</option>
                  <option value="excess">Extra stock</option>
                </select></label
              >
              <div class="candidate-list">
                ${details
                  .slice()
                  .sort((a, b) => b.score - a.score)
                  .map(
                    (candidate) =>
                      `<div class="candidate-row" data-price="${candidate.product.price}" data-unit="${candidate.product.price / candidate.product.pack}" data-score="${candidate.score}" data-excess="${Math.max(0, Math.ceil(item.forecast.need / candidate.product.pack) * candidate.product.pack - item.forecast.need)}"><strong>${escapeHtml(candidate.product.name)}</strong><span class="pill ${candidate.check.status === "Match" ? "" : "warn"}">${candidate.check.status}</span><p>${escapeHtml(candidate.check.reasons.join(" ") || "Passes the current firm filters.")}</p><p>${money(candidate.product.price)} / pack · Score ${formatNumber(candidate.score)} / 100</p><small>Weighted contribution: price ${formatNumber(candidate.contributions.price * 100)} · fit ${formatNumber(candidate.contributions.need * 100)} · preference ${formatNumber(candidate.contributions.preference * 100)} · packaging ${formatNumber(candidate.contributions.eco * 100)}</small></div>`,
                  )
                  .join("") ||
                "<p>No catalogue products for this essential. Add a product in Product lookup.</p>"}
              </div>
            </details>
          </article>`;
        })
        .join("")}
    </div>
    ${!plan.length
      ? '<div class="panel empty-state"><h2>Start with your cupboard.</h2><p>Add an essential and a matching product to create a shopping plan.</p><button class="primary" data-go="inventory">Open inventory</button></div>'
      : ""}
    <p class="notice">
      Confirm purchased records a purchase you already made. It increases
      recorded stock, deducts the cost once, and replans the remaining needs.
      Check actual stock before buying.
    </p>
    ${recording ? "</details>" : ""} ${taskDialog()}`;
}
