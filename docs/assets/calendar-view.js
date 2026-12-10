import {
  setAttributes,
  replaceContent,
  renderTemplate,
  replaceText,
} from "./dom.js?v=0.4.33";
import {
  addDays,
  estimateDemand,
  money,
  predict,
  projectedStock,
  todayISO,
} from "./engine.js?v=0.4.33";
import { catalogue, taskList } from "./household.js?v=0.4.33";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.33";
import { taskActions, taskDialog } from "./shopping-view.js?v=0.4.33";
import { scenarioMultiplier, scenariosOn, scenarioType } from "./scenarios.js?v=0.4.33";
import { renderScenarioFields } from "./scenarios-view.js?v=0.4.33";

const scenarioLabels = { visitors: "Visitors", away: "Away", custom: "Custom" };

function scenarioTag(item) {
  const type = scenarioType(item);
  return renderTemplate("calendar-scenario-tag-scenario-tag", (root) => {
    setAttributes(root, '[data-view="span"]', {
      class: "scenario-tag scenario-" + type,
      "data-scenario-type": type,
      title: item.label,
    });
    replaceText(root, '[data-view="span-2"]', scenarioLabels[type]);
  });
}

function calendarScenarioTags(items) {
  if (!items.length) return "";
  if (items.length === 1) return scenarioTag(items[0]);
  const types = [...new Set(items.map(scenarioType))];
  return renderTemplate(
    "calendar-calendar-scenario-tags-calendar-scenario-summary",
    (root) => {
      root
        .querySelector('[data-view="calendar-scenario-summary"]')
        .setAttribute(
          "title",
          items
            .map(
              (item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`,
            )
            .join("; "),
        );
      replaceContent(
        root,
        '[data-view="calendar-scenario-summary-2"]',
        types
          .map((type) =>
            renderTemplate(
              "calendar-calendar-scenario-tags-scenario-swatch",
              (root) => {
                root
                  .querySelector('[data-view="span"]')
                  .setAttribute("class", "scenario-swatch scenario-" + type);
              },
            ),
          )
          .join(""),
      );
      replaceText(root, '[data-view="length"]', items.length);
    },
  );
}

export function renderScenarioDialog(date) {
  return renderTemplate("calendar-scenario-dialog-scenario-dialog", (root) => {
    replaceContent(
      root,
      '[data-view="render-scenario-fields"]',
      renderScenarioFields({
        start: date,
        end: date,
        scenarioType: "visitors",
      }),
    );
  });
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
  const pendingTasks = tasks.filter((task) =>
    ["planned", "postponed"].includes(task.status),
  );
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
  const selectedUse = category
    ? estimateDemand(category, state.prefs, 1, selected)
    : null;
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
  return renderTemplate("calendar-consumption-calendar-panel", (root) => {
    root
      .querySelector('[data-view="panel"]')
      .setAttribute("data-calendar-layout", options.view);
    setAttributes(
      root,
      '[data-view="input"]',
      options.includePlan ? { checked: "" } : {},
    );
    root
      .querySelector('[data-view="div"]')
      .setAttribute(
        "class",
        "consumption-grid " + (options.view === "day" ? "day-view" : ""),
      );
    root
      .querySelector('[data-view="h2"]')
      .setAttribute("data-stock-title", category?.name || "Add an essential");
    replaceText(
      root,
      '[data-view="h2-2"]',
      options.view === "month"
        ? new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
            month: "long",
            year: "numeric",
          })
        : selected,
    );
    replaceContent(
      root,
      '[data-view="segmented"]',
      ["day", "week", "month"]
        .map((view) =>
          renderTemplate("calendar-consumption-calendar-dynamic", (root) => {
            setAttributes(root, '[data-view="button"]', {
              class: options.view === view ? "selected" : "",
              "data-calendar-view": view,
              "aria-pressed": options.view === view,
            });
            replaceText(
              root,
              '[data-view="button-2"]',
              view[0].toUpperCase() + view.slice(1),
            );
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="select"]',
      state.categories
        .map((item) =>
          renderTemplate("calendar-consumption-calendar-option", (root) => {
            root
              .querySelector('[data-view="option"]')
              .setAttribute("value", item.id);
            setAttributes(
              root,
              '[data-view="option"]',
              category?.id === item.id ? { selected: "" } : {},
            );
            root.querySelector('[data-view="option"]').textContent =
              "\n                    " + item.name + "\n                  ";
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="calendar-controls"]',
      overdueTasks.length
        ? renderTemplate(
            "calendar-consumption-calendar-text-button",
            (root) => {
              root
                .querySelector('[data-view="text-button"]')
                .setAttribute("data-calendar-date", overdueTasks[0].date);
              replaceText(root, '[data-view="length"]', overdueTasks.length);
            },
          )
        : "",
    );
    replaceContent(
      root,
      '[data-view="div-2"]',
      options.view === "day"
        ? ""
        : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            .map((day) =>
              renderTemplate(
                "calendar-consumption-calendar-weekday",
                (root) => {
                  replaceText(root, '[data-view="calendar-weekday"]', day);
                },
              ),
            )
            .join(""),
    );
    replaceContent(
      root,
      '[data-view="div-3"]',
      Array.from({ length }, (_, index) => {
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
        const purchaseStatus =
          date < today ? "overdue" : date === today ? "due" : "planned";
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
        if (category?.stockDate === date)
          statuses.push(["recorded", "Recorded"]);
        if (amount === 0) statuses.push(["empty", "Empty"]);
        else if (low) statuses.push(["low", "Low stock"]);
        const description = [date];
        if (date === today) description.push("Today");
        if (amount !== null)
          description.push(
            `estimated ${formatNumber(amount)} ${category.unit}`,
          );
        description.push(...statuses.map(([, label]) => label));
        if (dayTasks.length) {
          description.push(purchaseLabel);
          description.push(
            ...dayTasks.map((task) => {
              const name =
                state.categories.find((item) => item.id === task.categoryId)
                  ?.name || task.categoryId;
              return `${name}${task.issue ? ": needs review" : ""}`;
            }),
          );
        }
        if (dayScenarios.length) {
          description.push(
            `${dayScenarios.length} ${dayScenarios.length === 1 ? "scenario" : "scenarios"}`,
          );
          description.push(
            ...dayScenarios.map(
              (item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`,
            ),
          );
        }
        return renderTemplate("calendar-consumption-calendar-day", (root) => {
          setAttributes(root, '[data-view="button"]', {
            class:
              "calendar-day " +
              (date.slice(0, 7) !== options.month ? "outside-month" : "") +
              " " +
              (dayTasks.length
                ? `has-purchases calendar-purchase-${purchaseStatus}`
                : ""),
            "data-calendar-date": date,
          });
          setAttributes(
            root,
            '[data-view="button"]',
            dayTasks.length ? { "data-calendar-tab-open": "purchases" } : {},
          );
          setAttributes(root, '[data-view="button"]', {
            "aria-pressed": date === selected,
            "aria-label": description.join(", "),
          });
          replaceText(
            root,
            '[data-view="calendar-day-label"]',
            Number(date.slice(-2)),
          );
          replaceText(
            root,
            '[data-view="calendar-full-amount"]',
            amount === null
              ? "—"
              : formatNumber(amount) + " " + escapeHtml(category.unit),
          );
          replaceText(
            root,
            '[data-view="calendar-compact-amount"]',
            amount === null
              ? "—"
              : new Intl.NumberFormat("en-GB", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(amount),
          );
          replaceContent(
            root,
            '[data-view="calendar-tags"]',
            calendarScenarioTags(dayScenarios),
          );
          replaceContent(
            root,
            '[data-view="calendar-tags-2"]',
            statuses
              .map(([status, label]) =>
                renderTemplate(
                  "calendar-consumption-calendar-status-tag",
                  (root) => {
                    root
                      .querySelector('[data-view="span"]')
                      .setAttribute(
                        "class",
                        "calendar-status-tag calendar-status-" + status,
                      );
                    replaceText(root, '[data-view="span-2"]', label);
                  },
                ),
              )
              .join(""),
          );
          replaceContent(
            root,
            '[data-view="calendar-tags-3"]',
            dayTasks.length
              ? renderTemplate(
                  "calendar-consumption-calendar-purchase-tag",
                  (root) => {
                    replaceText(
                      root,
                      '[data-view="calendar-purchase-tag"]',
                      purchaseLabel,
                    );
                  },
                )
              : "",
          );
          replaceContent(
            root,
            '[data-view="calendar-tags-4"]',
            needsReview
              ? renderTemplate("calendar-consumption-calendar-status-tag-2")
              : "",
          );
          replaceContent(
            root,
            '[data-view="calendar-mobile-tags"]',
            dayScenarios.length
              ? renderTemplate(
                  "calendar-consumption-calendar-scenario-dynamic",
                  (root) => {
                    root
                      .querySelector('[data-view="span"]')
                      .setAttribute(
                        "class",
                        "scenario-" +
                          (dayScenarios.length === 1
                            ? scenarioType(dayScenarios[0])
                            : "custom"),
                      );
                    replaceText(
                      root,
                      '[data-view="span-2"]',
                      dayScenarios.length > 1 ? dayScenarios.length : "",
                    );
                  },
                )
              : "",
          );
          replaceContent(
            root,
            '[data-view="calendar-mobile-tags-2"]',
            dayTasks.length
              ? renderTemplate(
                  "calendar-consumption-calendar-mobile-purchase",
                  (root) => {
                    replaceText(root, '[data-view="length"]', dayTasks.length);
                  },
                )
              : "",
          );
          replaceText(
            root,
            '[data-view="calendar-count"]',
            date === today ? "Today" : "",
          );
        });
      }).join(""),
    );
    replaceText(root, '[data-view="eyebrow"]', selected);
    replaceText(
      root,
      '[data-view="h2-3"]',
      category?.name || "Add an essential",
    );
    replaceContent(
      root,
      '[data-view="segmented-2"]',
      [
        ["stock", "Stock"],
        ["scenarios", "Scenarios"],
        ["purchases", "Purchases"],
      ]
        .map(([id, label]) =>
          renderTemplate(
            "calendar-consumption-calendar-tab-dynamic",
            (root) => {
              setAttributes(root, '[data-view="button"]', {
                id: "calendarTab-" + id,
                "data-calendar-tab": id,
                "aria-selected": id === "stock",
                "aria-controls": "calendarPanel-" + id,
                tabindex: id === "stock" ? 0 : -1,
              });
              replaceText(root, '[data-view="button-2"]', label);
            },
          ),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="section"]',
      category && forecast
        ? renderTemplate(
            "calendar-consumption-calendar-selected-stock",
            (root) => {
              root
                .querySelector('[data-view="secondary"]')
                .setAttribute("data-edit", category.id);
              replaceText(
                root,
                '[data-view="selected-stock"]',
                selectedAmount === null
                  ? "Past records only"
                  : formatNumber(selectedAmount) +
                      " " +
                      escapeHtml(category.unit),
              );
              replaceContent(
                root,
                '[data-view="muted"]',
                selectedAmount === null
                  ? "See the event history for factual changes on this date."
                  : options.includePlan
                    ? "Forecast with planned refills; purchases still need confirmation."
                    : "Forecast from recorded stock, without planned refills.",
              );
              replaceText(root, '[data-view="dt"]', selected);
              replaceText(root, '[data-view="dd"]', formatNumber(selectedUse));
              replaceText(root, '[data-view="unit"]', category.unit);
              replaceText(
                root,
                '[data-view="dd-2"]',
                formatNumber(category.stock),
              );
              replaceText(root, '[data-view="unit-2"]', category.unit);
              replaceText(
                root,
                '[data-view="dd-3"]',
                category.stockDate || today,
              );
              replaceText(
                root,
                '[data-view="dd-4"]',
                category.stockMethod === "estimated"
                  ? "Approximate"
                  : "Measured / recorded",
              );
              replaceText(
                root,
                '[data-view="dd-5"]',
                forecast.depletionDate || "No depletion predicted",
              );
              replaceText(
                root,
                '[data-view="dd-6"]',
                formatNumber(forecast.dailyDemand),
              );
              replaceText(
                root,
                '[data-view="dd-7"]',
                formatNumber(forecast.weeklyDemand),
              );
              replaceText(
                root,
                '[data-view="dd-8"]',
                formatNumber(forecast.monthlyDemand),
              );
              replaceText(root, '[data-view="unit-3"]', category.unit);
              replaceText(
                root,
                '[data-view="dd-9"]',
                formatNumber(forecast.weekNeed),
              );
              replaceText(
                root,
                '[data-view="dd-10"]',
                formatNumber(forecast.monthNeed),
              );
              replaceText(root, '[data-view="unit-4"]', category.unit);
              replaceText(
                root,
                '[data-view="confidence"]',
                forecast.confidence,
              );
            },
          )
        : renderTemplate("calendar-consumption-calendar-p"),
    );
    replaceContent(
      root,
      '[data-view="section-2"]',
      selectedScenarios.length
        ? renderTemplate("calendar-consumption-calendar-field-hint", (root) => {
            replaceText(
              root,
              '[data-view="field-hint"]',
              formatNumber(scenarioMultiplier(state.prefs, selected)),
            );
          })
        : renderTemplate("calendar-consumption-calendar-muted"),
    );
    replaceContent(
      root,
      '[data-view="scenario-detail-list"]',
      selectedScenarios
        .map((item) =>
          renderTemplate(
            "calendar-consumption-calendar-scenario-detail",
            (root) => {
              root
                .querySelector('[data-view="secondary"]')
                .setAttribute("data-edit-scenario", item.id);
              replaceContent(root, '[data-view="div"]', scenarioTag(item));
              replaceText(root, '[data-view="label"]', item.label);
              replaceText(root, '[data-view="start"]', item.start);
              replaceText(root, '[data-view="end"]', item.end);
              replaceText(
                root,
                '[data-view="small"]',
                scenarioType(item) === "away" ? 0 : (item.multiplier ?? 4),
              );
            },
          ),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="section-3"]',
      dateTasks
        .map((task) =>
          renderTemplate("calendar-consumption-calendar-task", (root) => {
            replaceText(
              root,
              '[data-view="strong"]',
              state.categories.find((item) => item.id === task.categoryId)
                ?.name || task.categoryId,
            );
            replaceText(root, '[data-view="count"]', task.count);
            replaceText(
              root,
              '[data-view="p"]',
              products.find((item) => item.id === task.productId)?.name ||
                "Product",
            );
            replaceText(
              root,
              '[data-view="p-2"]',
              money(
                (products.find((item) => item.id === task.productId)?.price ||
                  0) * task.count,
              ),
            );
            replaceText(root, '[data-view="status"]', task.status);
            replaceText(
              root,
              '[data-view="muted"]',
              task.issue ? " · " + escapeHtml(task.issue) : "",
            );
            replaceContent(root, '[data-view="calendar-task"]', taskActions(task));
          }),
        )
        .join("") || renderTemplate("calendar-consumption-calendar-muted-2"),
    );
    replaceContent(root, '[data-view="content"]', taskDialog());
    replaceContent(
      root,
      '[data-view="render-scenario-dialog"]',
      renderScenarioDialog(selected),
    );
  });
}
