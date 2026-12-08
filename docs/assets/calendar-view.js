import {
  addDays,
  estimateDemand,
  money,
  predict,
  projectedStock,
  todayISO,
} from "./engine.js?v=0.4.5";
import { catalogue, taskList } from "./household.js?v=0.4.5";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.5";
import { taskActions, taskDialog } from "./shopping-view.js?v=0.4.5";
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
  return /* HTML */ `<section class="business-heading">
      <h1>Refill calendar</h1>
    </section>
    <section class="panel calendar-panel">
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
        ><button class="secondary" data-go="settings">
          Add travel / visitors
        </button>
      </div>
      <p class="field-hint">
        ■ Recorded · ! Refill soon · 0 Empty · + Planned. Future amounts are
        estimates in ${escapeHtml(category?.unit || "stock units")}.
      </p>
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
          const dayTasks = tasks.filter(
            (task) =>
              task.date === date &&
              ["planned", "postponed"].includes(task.status),
          );
          const low =
            amount !== null &&
            forecast &&
            amount <=
              Math.max(
                category?.safetyStock || 0,
                forecast.rate * state.prefs.lead,
              );
          const fill =
            amount === null || !category
              ? 0
              : Math.min(
                  100,
                  (amount /
                    Math.max(
                      1,
                      category.stock,
                      estimateDemand(
                        category,
                        state.prefs,
                        state.prefs.horizon,
                      ),
                    )) *
                    100,
                );
          const mark = dayTasks.length
            ? "+"
            : category?.stockDate === date
              ? "■"
              : amount === 0
                ? "0"
                : low
                  ? "!"
                  : "";
          return /* HTML */ `<button
            class="calendar-day ${date.slice(0, 7) !== options.month
              ? "outside-month"
              : ""} ${amount === 0
              ? "predicted-empty"
              : low
                ? "refill-window"
                : ""} ${dayTasks.length ? "planned-refill" : ""}"
            data-calendar-date="${date}"
            aria-pressed="${date === selected}"
            aria-label="${date}${amount === null
              ? ""
              : ", estimated " +
                formatNumber(amount) +
                " " +
                category?.unit}${dayTasks.length
              ? ", " + dayTasks.length + " purchases"
              : ""}"
          >
            <span class="calendar-day-label"
              >${Number(date.slice(-2))}<span>${mark}</span></span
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
            ><span class="track"
              ><span class="fill" style="width:${fill}%"></span></span
            ><span class="calendar-count"
              >${dayTasks.length
                ? dayTasks.length + " to buy"
                : date === today
                  ? "Today"
                  : ""}</span
            >
          </button>`;
        }).join("")}
      </div>
    </section>
    <div class="grid2">
      <section class="panel">
        <div class="eyebrow">${selected}</div>
        <h2>${escapeHtml(category?.name || "Add an essential")}</h2>
        ${category && forecast
          ? `<div class="selected-stock">${selectedAmount === null ? "Past records only" : formatNumber(selectedAmount) + " " + escapeHtml(category.unit)}</div><p class="muted">${selectedAmount === null ? "See the event history for factual changes on this date." : options.includePlan ? "Forecast with planned refills; purchases still need confirmation." : "Forecast from recorded stock, without planned refills."}</p><dl class="product-facts"><div><dt>Last recorded snapshot</dt><dd>${formatNumber(category.stock)} ${escapeHtml(category.unit)} · ${category.stockDate || today} · ${category.stockMethod === "estimated" ? "Approximate" : "Measured / recorded"}</dd></div><div><dt>Estimated depletion without refills</dt><dd>${forecast.depletionDate || "No depletion predicted"}</dd></div><div><dt>Expected use / day · week · month</dt><dd>${formatNumber(forecast.dailyDemand)} · ${formatNumber(forecast.weeklyDemand)} · ${formatNumber(forecast.monthlyDemand)} ${escapeHtml(category.unit)}</dd></div><div><dt>7 / 30 day purchase gap</dt><dd>${formatNumber(forecast.weekNeed)} / ${formatNumber(forecast.monthNeed)} ${escapeHtml(category.unit)} (includes safety stock)</dd></div><div><dt>Data confidence</dt><dd>${forecast.confidence}</dd></div></dl><button class="secondary" data-edit="${escapeHtml(category.id)}">Check actual stock</button>`
          : "<p>Add an essential in My inventory to start forecasting.</p>"}
      </section>
      <section class="panel">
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
        '<p class="muted">No purchases scheduled for this date. Open the shopping plan to review suggestions.</p>'}<button
          class="secondary"
          data-go="shopping"
        >
          Review full plan
        </button>
      </section>
    </div>
    <section class="panel">
      <h2>Upcoming & overdue</h2>
      ${tasks
        .filter(
          (task) => task.status !== "completed" && task.status !== "cancelled",
        )
        .map(
          (task) =>
            `<div class="line"><div><strong>${escapeHtml(state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId)}</strong><small>${task.date} · ${task.date < today ? "Overdue" : task.date === today ? "Due today" : "Planned"}${task.issue ? " · " + escapeHtml(task.issue) : ""}</small></div><button class="secondary" data-calendar-date="${task.date}">View date</button></div>`,
        )
        .join("") || '<p class="muted">No active purchases planned.</p>'}
      <div class="actions">
        <button class="secondary" id="calendarExport">
          Export calendar (.ics)
        </button>
      </div>
    </section>
    ${taskDialog()}`;
}
