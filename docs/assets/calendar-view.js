import {
  addDays,
  estimateDemand,
  money,
  predict,
  projectedStock,
  todayISO,
} from "./engine.js?v=0.4.30";
import { catalogue, taskList } from "./household.js?v=0.4.30";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.30";
import { taskActions, taskDialog } from "./shopping-view.js?v=0.4.30";
import {
  renderScenarioFields,
  scenarioMultiplier,
  scenariosOn,
  scenarioType,
} from "./scenarios.js?v=0.4.30";

const scenarioLabels = { visitors: "Visitors", away: "Away", custom: "Custom" };

function scenarioTag(item) {
  const type = scenarioType(item);
  return /* HTML */ `<span class="scenario-tag scenario-${type}" data-scenario-type="${type}"
    title="${escapeHtml(item.label)}"><span class="scenario-swatch" aria-hidden="true"></span>${scenarioLabels[type]}</span>`;
}

function calendarScenarioTags(items) {
  if (!items.length) return "";
  if (items.length === 1) return scenarioTag(items[0]);
  const types = [...new Set(items.map(scenarioType))];
  return /* HTML */ `<span class="calendar-scenario-summary"
    title="${escapeHtml(items.map((item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`).join("; "))}">
    ${types.map((type) => `<span class="scenario-swatch scenario-${type}" aria-hidden="true"></span>`).join("")}
    <span>${items.length} scenarios</span></span>`;
}

export function renderScenarioDialog(date) {
  return /* HTML */ `<dialog id="scenarioDialog" aria-labelledby="scenarioTitle">
    <form id="scenarioForm" novalidate>
      <h2 id="scenarioTitle">Add a scenario</h2>
      <div id="scenarioFields" class="formgrid">${renderScenarioFields({ start: date, end: date, scenarioType: "visitors" })}</div>
      <p class="field-hint">Away pauses use. Visitors starts at 4 times normal use and can be edited. Start and end dates are included; overlapping scenarios multiply.</p>
      <p id="scenarioError" class="notice" role="alert" hidden></p>
      <div class="actions"><button class="primary" type="submit">Save scenario</button>
        <button class="secondary" type="button" data-close>Cancel</button></div>
    </form>
  </dialog>`;
}

// Future purchases remain a scenario until the user confirms they happened.
function calendarAmount(category, state, date, includePlan, tasks, products) {
  const today = todayISO();
  if (!includePlan || date < today)
    return projectedStock(category, state.prefs, date);
  const planned = tasks.filter(
    (task) =>
      task.categoryId === category.id &&
      !task.issue &&
      ["planned", "postponed"].includes(task.status) &&
      task.date >= today &&
      task.date <= date,
  );
  let amount = projectedStock(category, state.prefs, today);
  for (let day = today; day <= date; day = addDays(day, 1)) {
    if (day !== today)
      amount = Math.max(
        0,
        amount - estimateDemand(category, state.prefs, 1, addDays(day, -1)),
      );
    for (const task of planned.filter((task) => task.date === day))
      amount +=
        (products.find((product) => product.id === task.productId)?.pack || 0) *
        task.count;
  }
  return amount;
}
export function renderConsumptionCalendar(state, options) {
  const today = todayISO();
  const selected = options.date || today;
  const category =
    state.categories.find((item) => item.id === options.categoryId) ||
    state.categories[0];
  const tasks = taskList(state);
  const pendingTasks = tasks.filter((task) => ["planned", "postponed"].includes(task.status));
  const overdueTasks = pendingTasks.filter((task) => task.date < today);
  const products = catalogue(state);
  const [year, month] = options.month.split("-").map(Number);
  const monthStart = `${options.month}-01`;
  const weekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  let start = addDays(monthStart, -weekday);
  let length = 42;
  if (options.view === "week") {
    start = addDays(
      selected,
      -((new Date(selected + "T12:00:00").getDay() + 6) % 7),
    );
    length = 7;
  }
  if (options.view === "day") {
    start = selected;
    length = 1;
  }
  const dateTasks = tasks.filter(
    (task) => task.date === selected && task.status !== "cancelled",
  );
  const forecast = category ? predict(category, state.prefs) : null;
  const selectedScenarios = scenariosOn(state.prefs, selected);
  const selectedUse = category ? estimateDemand(category, state.prefs, 1, selected) : null;
  const selectedAmount =
    category && selected >= today
      ? calendarAmount(
          category,
          state,
          selected,
          options.includePlan,
          tasks,
          products,
        )
      : null;
  return /* HTML */ `<section class="panel calendar-panel" data-calendar-layout="${options.view}">
      <div class="toolbar calendar-toolbar">
        <div class="actions calendar-period">
          <button
            class="secondary calendar-arrow"
            data-calendar-step="-1"
            aria-label="Previous period"
            title="Previous period"
          >
            <span aria-hidden="true">←</span>
          </button>
          <h2>
            ${options.view === "month"
              ? new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
                  month: "long",
                  year: "numeric",
                })
              : selected}
          </h2>
          <button
            class="secondary calendar-arrow"
            data-calendar-step="1"
            aria-label="Next period"
            title="Next period"
          >
            <span aria-hidden="true">→</span>
          </button>
          <button class="text-button" data-calendar-today>Today</button>
        </div>
        <div class="segmented" aria-label="Calendar view">
          ${["day", "week", "month"]
            .map(
              (view) =>
                /* HTML */ `<button
                  class="${options.view === view ? "selected" : ""}"
                  data-calendar-view="${view}"
                  aria-pressed="${options.view === view}"
                >
                  ${view[0].toUpperCase() + view.slice(1)}
                </button>`,
            )
            .join("")}
        </div>
      </div>
      <div class="calendar-controls">
        <label
          >Essential<select id="calendarCategory">
            ${state.categories
              .map(
                (item) =>
                  /* HTML */ `<option
                    value="${escapeHtml(item.id)}"
                    ${category?.id === item.id ? "selected" : ""}
                  >
                    ${escapeHtml(item.name)}
                  </option>`,
              )
              .join("")}
          </select></label
        ><label class="checkbox-field"
          ><input
            id="includePlanned"
            type="checkbox"
            ${options.includePlan ? "checked" : ""}
          /><span>Show planned refills</span></label
        ><button class="secondary" data-add-scenario>
          Add scenario
        </button><button class="text-button" type="button" id="calendarExport">Export calendar (.ics)</button>
        <details class="calendar-legend" data-workspace-detail><summary>Legend · estimated stock</summary>
          <p>Blue marks visitors, green marks travel and grey marks custom scenarios. Yellow marks planned purchases and red marks overdue purchases. Select a date for scenarios, stock estimates and purchases.</p>
          <p class="field-hint">Future stock is an estimate, not a recorded count. Scenario and purchase counts are shown separately.</p>
        </details>
        ${overdueTasks.length ? /* HTML */ `<button class="text-button calendar-overdue-link" type="button"
          data-calendar-date="${overdueTasks[0].date}" data-calendar-tab-open="purchases"
          aria-haspopup="dialog" aria-controls="calendarDateDialog">${overdueTasks.length} overdue</button>` : ""}
      </div>
      <div class="consumption-grid ${options.view === "day" ? "day-view" : ""}">
        ${options.view === "day"
          ? ""
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
              .map(
                (day) =>
                  /* HTML */ `<div class="calendar-weekday">${day}</div>`,
              )
              .join("")}
        ${Array.from({ length }, (_, index) => {
          const date = addDays(start, index);
          const amount =
            category && date >= today
              ? calendarAmount(
                  category,
                  state,
                  date,
                  options.includePlan,
                  tasks,
                  products,
                )
              : null;
          const dayTasks = pendingTasks.filter((task) => task.date === date);
          const purchaseStatus = date < today ? "overdue" : date === today ? "due" : "planned";
          const purchaseLabel = `${dayTasks.length} ${purchaseStatus === "due" ? "due today" : purchaseStatus}`;
          const needsReview = dayTasks.some((task) => task.issue);
          const dayScenarios = scenariosOn(state.prefs, date);
          const low =
            amount !== null &&
            forecast &&
            amount <=
              Math.max(
                category?.safetyStock || 0,
                forecast.rate * state.prefs.lead,
              );
          const statuses = [];
          if (category?.stockDate === date) statuses.push(["recorded", "Recorded"]);
          if (amount === 0) statuses.push(["empty", "Empty"]);
          else if (low) statuses.push(["low", "Low stock"]);
          const description = [date];
          if (date === today) description.push("Today");
          if (amount !== null) description.push(`estimated ${formatNumber(amount)} ${category.unit}`);
          description.push(...statuses.map(([, label]) => label));
          if (dayTasks.length) {
            description.push(purchaseLabel);
            description.push(...dayTasks.map((task) => {
              const name = state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId;
              return `${name}${task.issue ? ": needs review" : ""}`;
            }));
          }
          if (dayScenarios.length) {
            description.push(`${dayScenarios.length} ${dayScenarios.length === 1 ? "scenario" : "scenarios"}`);
            description.push(...dayScenarios.map((item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`));
          }
          return /* HTML */ `<button
            class="calendar-day ${date.slice(0, 7) !== options.month
              ? "outside-month"
              : ""} ${dayTasks.length ? `has-purchases calendar-purchase-${purchaseStatus}` : ""}"
            data-calendar-date="${date}"
            ${dayTasks.length ? 'data-calendar-tab-open="purchases"' : ""}
            aria-pressed="${date === selected}"
            aria-haspopup="dialog"
            aria-controls="calendarDateDialog"
            aria-label="${escapeHtml(description.join(", "))}"
          >
            <span class="calendar-day-label"
              >${Number(date.slice(-2))}</span
            ><span class="calendar-quantity"
              ><span class="calendar-full-amount"
                >${amount === null
                  ? "—"
                  : formatNumber(amount) +
                    " " +
                    escapeHtml(category.unit)}</span
              ><span class="calendar-compact-amount" aria-hidden="true"
                >${amount === null
                  ? "—"
                  : new Intl.NumberFormat("en-GB", {
                      notation: "compact",
                      maximumFractionDigits: 1,
                    }).format(amount)}</span
              ></span
            ><span class="calendar-tags">${calendarScenarioTags(dayScenarios)}
              ${statuses.map(([status, label]) => `<span class="calendar-status-tag calendar-status-${status}">${label}</span>`).join("")}
              ${dayTasks.length ? `<span class="calendar-purchase-tag">${purchaseLabel}</span>` : ""}
              ${needsReview ? '<span class="calendar-status-tag calendar-status-low">Needs review</span>' : ""}
            </span><span class="calendar-mobile-tags" aria-hidden="true">
              ${dayScenarios.length ? `<span class="scenario-${dayScenarios.length === 1 ? scenarioType(dayScenarios[0]) : "custom"}"><span class="scenario-swatch"></span>${dayScenarios.length > 1 ? dayScenarios.length : ""}</span>` : ""}
              ${dayTasks.length ? `<span class="calendar-mobile-purchase">${dayTasks.length}</span>` : ""}
            </span><span class="calendar-count"
              >${date === today
                  ? "Today"
                  : ""}</span
            >
          </button>`;
        }).join("")}
      </div>
    </section>
    <dialog id="calendarDateDialog" class="calendar-date-dialog" aria-labelledby="calendarDateTitle" aria-describedby="calendarDateLabel">
      <header class="dialog-header">
        <div><div id="calendarDateLabel" class="eyebrow">${selected}</div>
          <h2 id="calendarDateTitle" data-stock-title="${escapeHtml(category?.name || "Add an essential")}">${escapeHtml(category?.name || "Add an essential")}</h2></div>
        <button class="dialog-close" type="button" data-close-calendar aria-label="Close date details"><span aria-hidden="true">&times;</span></button>
      </header>
      <div class="segmented calendar-detail-tabs" role="tablist" aria-label="Date details">
        ${[["stock", "Stock"], ["scenarios", "Scenarios"], ["purchases", "Purchases"]].map(([id, label]) => /* HTML */ `<button type="button" id="calendarTab-${id}" role="tab" data-calendar-tab="${id}" aria-selected="${id === "stock"}" aria-controls="calendarPanel-${id}" tabindex="${id === "stock" ? 0 : -1}">${label}</button>`).join("")}
      </div>
      <div class="calendar-date-body">
      <section id="calendarPanel-stock" role="tabpanel" aria-labelledby="calendarTab-stock" tabindex="0">
        ${category && forecast
          ? `<div class="selected-stock">${selectedAmount === null ? "Past records only" : formatNumber(selectedAmount) + " " + escapeHtml(category.unit)}</div><p class="muted">${selectedAmount === null ? "See the event history for factual changes on this date." : options.includePlan ? "Forecast with planned refills; purchases still need confirmation." : "Forecast from recorded stock, without planned refills."}</p><dl class="product-facts"><div><dt>Expected use on ${selected}</dt><dd>${formatNumber(selectedUse)} ${escapeHtml(category.unit)}</dd></div><div><dt>Last recorded snapshot</dt><dd>${formatNumber(category.stock)} ${escapeHtml(category.unit)} · ${category.stockDate || today} · ${category.stockMethod === "estimated" ? "Approximate" : "Measured / recorded"}</dd></div><div><dt>Estimated depletion without refills</dt><dd>${forecast.depletionDate || "No depletion predicted"}</dd></div><div><dt>Expected use / day · week · month</dt><dd>${formatNumber(forecast.dailyDemand)} · ${formatNumber(forecast.weeklyDemand)} · ${formatNumber(forecast.monthlyDemand)} ${escapeHtml(category.unit)}</dd></div><div><dt>7 / 30 day purchase gap</dt><dd>${formatNumber(forecast.weekNeed)} / ${formatNumber(forecast.monthNeed)} ${escapeHtml(category.unit)} (includes safety stock)</dd></div><div><dt>Data confidence</dt><dd>${forecast.confidence}</dd></div></dl><button class="secondary" data-edit="${escapeHtml(category.id)}">Check actual stock</button>`
          : "<p>Add an essential in My inventory to start forecasting.</p>"}
      </section>
      <section id="calendarPanel-scenarios" role="tabpanel" aria-labelledby="calendarTab-scenarios" tabindex="0" hidden>
          <h3>Scenarios on this date</h3>
          ${selectedScenarios.length ? `<p class="field-hint">Combined consumption multiplier: ${formatNumber(scenarioMultiplier(state.prefs, selected))} times normal use.</p>` : '<p class="muted">No scenario changes on this date.</p>'}
          <div class="scenario-detail-list">${selectedScenarios.map((item) => /* HTML */ `<article class="scenario-detail">
            <div>${scenarioTag(item)}<strong>${escapeHtml(item.label)}</strong>
              <small>${escapeHtml(item.start)} to ${escapeHtml(item.end)} · ${scenarioType(item) === "away" ? 0 : item.multiplier ?? 4} times normal use</small></div>
            <button class="secondary" type="button" data-edit-scenario="${escapeHtml(item.id)}">Edit scenario</button>
          </article>`).join("")}</div>
          <button class="secondary" type="button" data-add-scenario>Add scenario</button>
      </section>
      <section id="calendarPanel-purchases" role="tabpanel" aria-labelledby="calendarTab-purchases" tabindex="0" hidden>
        <h2>On this day</h2>
        ${dateTasks
          .map(
            (task) =>
              /* HTML */ `<article class="calendar-task">
                <strong
                  >${escapeHtml(
                    state.categories.find((item) => item.id === task.categoryId)
                      ?.name || task.categoryId,
                  )}</strong
                >
                <p>
                  ${task.count} ×
                  ${escapeHtml(
                    products.find((item) => item.id === task.productId)?.name ||
                      "Product",
                  )}
                  ·
                  ${money(
                    (products.find((item) => item.id === task.productId)
                      ?.price || 0) * task.count,
                  )}
                </p>
                <p class="muted">
                  ${task.status}${task.issue
                    ? " · " + escapeHtml(task.issue)
                    : ""}
                </p>
                ${taskActions(task)}
              </article>`,
          )
          .join("") ||
        '<p class="muted">No purchases scheduled for this date.</p>'}<button
          class="secondary"
          data-go="shopping"
        >
          Review full plan
        </button>
      </section>
      </div>
    </dialog>
    ${taskDialog()}${renderScenarioDialog(selected)}`;
}
