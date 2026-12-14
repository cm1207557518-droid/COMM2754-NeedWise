import { isISODate, addDays, estimateDemand, money, predict, projectedStock, todayISO } from "./engine.js";
import {
  byId,
  renderTemplate,
  replaceContent,
  setAttributes,
  setValue,
  view,
  optionMarkup,
  replaceText,
  formatNumber,
} from "./ui.js";
import { catalogue, taskList } from "./household.js";
import { taskActions } from "./tasks.js";

// 出行和访客会改变每日消耗量
const types = ["visitors", "away", "custom"];

export function scenarioType(item) {
  return types.includes(item?.scenarioType) ? item.scenarioType : "custom";
}

function multiplierFor(item) {
  const type = scenarioType(item);
  if (type === "away") return 0;
  return item.multiplier ?? (type === "visitors" ? 4 : NaN);
}

function scenariosOn(prefs, date) {
  if (!isISODate(date) || !Array.isArray(prefs?.adjustments)) return [];
  return prefs.adjustments.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const multiplier = multiplierFor(item);
    return (
      isISODate(item.start) &&
      isISODate(item.end) &&
      item.start <= item.end &&
      date >= item.start &&
      date <= item.end &&
      Number.isFinite(multiplier) &&
      multiplier >= 0 &&
      multiplier <= 5
    );
  });
}

function scenarioMultiplier(prefs, date) {
  const active = scenariosOn(prefs, date);
  // A pause remains zero even if many other overlapping factors overflow.
  if (active.some((item) => multiplierFor(item) === 0)) return 0;
  return active.reduce((value, item) => value * multiplierFor(item), 1);
}

export function readScenario(values) {
  if (
    !values ||
    typeof values !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(values))
  )
    throw new Error("Review the scenario fields before saving.");
  const type = values.scenarioType ?? "custom";
  if (!types.includes(type)) throw new Error("Choose visitors, away or custom for the scenario type.");
  const id = values.scenarioId ?? values.id ?? "";
  if (typeof id !== "string") throw new Error("The scenario identifier is invalid.");
  const label = typeof values.label === "string" ? values.label.trim() : "";
  if (!label || label.length > 60) throw new Error("Enter a scenario name of at most 60 characters.");
  if (!isISODate(values.start) || !isISODate(values.end) || values.start > values.end)
    throw new Error("Choose valid start and end dates, with the end on or after the start.");
  const raw = values.multiplier;
  const missing = raw == null || (typeof raw === "string" && !raw.trim());
  let multiplier = NaN;
  if (type === "away") multiplier = 0;
  else if (missing && type === "visitors") multiplier = 4;
  else if (!missing && (typeof raw === "string" || typeof raw === "number")) {
    multiplier = Number(raw);
  }

  if (!Number.isFinite(multiplier) || multiplier < 0 || multiplier > 5)
    throw new Error("The consumption multiplier must be between 0 and 5.");
  return {
    id,
    scenarioType: type,
    label,
    start: values.start,
    end: values.end,
    multiplier,
  };
}

export function renderScenarioFields(item = {}) {
  const type = scenarioType(item);
  const multiplier = type === "away" ? 0 : (item.multiplier ?? (type === "visitors" ? 4 : 1));
  const start = item.start || todayISO();
  return renderTemplate("scenario-input", (root) => {
    view(root, "scenario-id").setAttribute("value", item.id || "");
    replaceContent(
      root,
      "scenario-types",
      [
        ["visitors", "Visitors"],
        ["away", "Away"],
        ["custom", "Custom"],
      ]
        .map(([value, label]) => optionMarkup(value, label, type === value))
        .join(""),
    );
    setValue(root, "label", item.label || "");
    setValue(root, "start", start);
    setValue(root, "end", item.end || start);
    setValue(root, "multiplier", multiplier);
    if (type === "away") {
      setAttributes(root.querySelector('[name="multiplier"]'), { readonly: "", "aria-readonly": "true" });
    }
  });
}

export function syncScenarioType(form, setDefault = false) {
  const type = form?.elements.namedItem("scenarioType")?.value;
  const multiplier = form?.elements.namedItem("multiplier");
  if (!multiplier) return;
  multiplier.readOnly = type === "away";
  multiplier.setAttribute("aria-readonly", String(multiplier.readOnly));
  if (type === "away") multiplier.value = "0";
  else if (setDefault) multiplier.value = type === "visitors" ? "4" : "1";
}

export function installScenarios(app) {
  let origin = null;
  let editing = "";

  function restoreFocus(id = editing) {
    const scope = origin?.closest("#calendarDateDialog")
      ? byId("calendarDateDialog") || document
      : document;
    const buttons = [...scope.querySelectorAll("[data-edit-scenario], [data-add-scenario]")];
    const target = origin?.isConnected
      ? origin
      : buttons.find((button) =>
          id ? button.dataset.editScenario === id : button.hasAttribute("data-add-scenario"),
        );
    const details = target?.closest("details");
    if (details) details.open = true;
    target?.focus({ preventScroll: true });
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !app.canSave()) return;
    const button = event.target.closest("[data-add-scenario], [data-edit-scenario]");
    if (!button || button.disabled || !byId("scenarioDialog")) return;
    event.preventDefault();
    editing = button.dataset.editScenario || "";
    const item = editing
      ? app.getState().prefs.adjustments.find((item) => item.id === editing)
      : {
          start: app.getDate(),
          end: app.getDate(),
          scenarioType: "visitors",
          multiplier: 4,
        };
    if (!item) return;
    origin = button;
    byId("scenarioFields").innerHTML = renderScenarioFields(item);
    byId("scenarioTitle").textContent = editing ? "Edit scenario" : "Add a scenario";
    byId("scenarioError").hidden = true;
    app.openDialog("scenarioDialog");
    byId("scenarioDialog").onclose = () => restoreFocus();
    byId("scenarioForm").elements.namedItem("scenarioType").focus();
  });

  document.addEventListener("change", (event) => {
    if (event.target instanceof Element && event.target.name === "scenarioType")
      syncScenarioType(event.target.closest("form"), true);
  });

  document.addEventListener("submit", async (event) => {
    if (!(event.target instanceof HTMLFormElement) || event.target.id !== "scenarioForm") return;
    event.preventDefault();
    if (!app.canSave()) return;
    try {
      const item = readScenario(Object.fromEntries(new FormData(event.target)));
      const next = structuredClone(app.getState());
      const index = next.prefs.adjustments.findIndex((record) => record.id === item.id);
      if (item.id && index < 0) throw new Error("This scenario has changed. Reload the latest data.");
      if (index >= 0) next.prefs.adjustments[index] = item;
      else
        next.prefs.adjustments.push({
          ...item,
          id: "routine-" + crypto.randomUUID(),
        });
      const saved = await app.persist(
        next,
        "Scenario saved. Forecasts and calendar recalculated.",
        "scenarioForm",
      );
      if (saved) restoreFocus();
    } catch (cause) {
      const error = byId("scenarioError");
      error.textContent = cause instanceof Error ? cause.message : "Check the scenario fields.";
      error.hidden = false;
      const invalid = [...event.target.elements].find(
        (field) => field.willValidate && !field.validity.valid,
      );
      (invalid || event.target.elements.namedItem("start"))?.focus();
    }
  });

  return { syncScenarioType };
}

// 导出日历文件
const MINUTE = 60_000;
const alarmLead = 30 * MINUTE;
const encoder = new TextEncoder();
function utcStamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function escapeText(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}
// iCalendar folds content lines at 75 UTF-8 octets, without splitting a code point.
function foldLine(line) {
  const folded = [];
  let current = "";
  let octets = 0;
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (octets + length > 75) {
      folded.push(current);
      current = " ";
      octets = 1;
    }
    current += character;
    octets += length;
  }
  folded.push(current);
  return folded.join("\r\n");
}

/** Export the dates the user actually chose, including postponed purchases. */
export function buildTaskCalendar(tasks, products, categories, now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid calendar export time.");
  const lines = [];
  let eventCount = 0;
  for (const task of tasks) {
    if (
      !["planned", "postponed"].includes(task.status) ||
      task.issue ||
      !Number.isInteger(task.count) ||
      task.count < 1
    )
      continue;
    const product = products.find((item) => item.id === task.productId);
    const category = categories.find((item) => item.id === task.categoryId);
    if (!product || !category || !/^\d{4}-\d{2}-\d{2}$/.test(task.date)) continue;
    let start = new Date(task.date + "T09:00:00");
    if (!Number.isFinite(start.getTime())) continue;
    if (start.getTime() - alarmLead <= now.getTime()) {
      start = new Date(now.getTime() + 60 * MINUTE);
      start.setSeconds(0, 0);
    }
    const end = new Date(start.getTime() + 30 * MINUTE);
    lines.push(
      "BEGIN:VEVENT",
      `UID:needwise-task-${encodeURIComponent(task.id)}@needwise.local`,
      `DTSTAMP:${utcStamp(now)}`,
      `LAST-MODIFIED:${utcStamp(now)}`,
      `DTSTART:${utcStamp(start)}`,
      `DTEND:${utcStamp(end)}`,
      `SUMMARY:${escapeText(`Buy ${category.name}`)}`,
      `DESCRIPTION:${escapeText(`${task.count} x ${product.name} - £${((task.count * product.price) / 100).toFixed(2)}\nChosen shopping date: ${task.date}. Catalogue estimate; check your actual stock and current store price.`)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "TRIGGER:-PT30M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(`Buy ${category.name}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
    eventCount++;
  }
  if (!eventCount) return { content: null, eventCount: 0 };
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NeedWise//Shopping tasks//EN",
    "CALSCALE:GREGORIAN",
    ...lines,
    "END:VCALENDAR",
  ];
  return { content: calendar.map(foldLine).join("\r\n") + "\r\n", eventCount };
}

// 按日、周或月展示预计余量
const scenarioLabels = { visitors: "Visitors", away: "Away", custom: "Custom" };

function scenarioTag(item) {
  const type = scenarioType(item);
  return renderTemplate("calendar-scenario-tag", (root) => {
    setAttributes(view(root, "scenario-tag"), {
      class: "scenario-tag scenario-" + type,
      "data-scenario-type": type,
      title: item.label,
    });
    replaceText(root, "scenario-label", scenarioLabels[type]);
  });
}

function calendarScenarioTags(items) {
  if (!items.length) return "";
  if (items.length === 1) return scenarioTag(items[0]);
  const types = [...new Set(items.map(scenarioType))];
  return renderTemplate("calendar-scenario-summary", (root) => {
    view(root, "summary").setAttribute(
      "title",
      items.map((item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`).join("; "),
    );
    replaceContent(
      root,
      "swatches",
      types
        .map((type) =>
          renderTemplate("calendar-scenario-swatch", (root) => {
            view(root, "colour-swatch").setAttribute("class", "scenario-swatch scenario-" + type);
          }),
        )
        .join(""),
    );
    replaceText(root, "scenario-count", items.length);
  });
}

export function renderScenarioDialog(date) {
  return renderTemplate("calendar-scenario-dialog", (root) => {
    replaceContent(
      root,
      "render-scenario-fields",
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
  if (!includePlan || date < today) return projectedStock(category, state.prefs, date);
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
      amount = Math.max(0, amount - estimateDemand(category, state.prefs, 1, addDays(day, -1)));
    for (const task of planned.filter((task) => task.date === day))
      amount += (products.find((product) => product.id === task.productId)?.pack || 0) * task.count;
  }
  return amount;
}

export function renderCalendar(state, options) {
  const today = todayISO();
  const selected = options.date || today;
  const category = state.categories.find((item) => item.id === options.categoryId) || state.categories[0];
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
    start = addDays(selected, -((new Date(selected + "T12:00:00").getDay() + 6) % 7));
    length = 7;
  }
  if (options.view === "day") {
    start = selected;
    length = 1;
  }
  const dateTasks = tasks.filter((task) => task.date === selected);
  const forecast = category ? predict(category, state.prefs) : null;
  const selectedScenarios = scenariosOn(state.prefs, selected);
  const selectedUse = category ? estimateDemand(category, state.prefs, 1, selected) : null;
  const selectedAmount =
    category && selected >= today
      ? calendarAmount(category, state, selected, options.includePlan, tasks, products)
      : null;
  return renderTemplate("calendar-panel", (root) => {
    view(root, "calendar").setAttribute("data-calendar-layout", options.view);
    view(root, "include-plan").toggleAttribute("checked", options.includePlan);
    view(root, "grid").setAttribute(
      "class",
      "consumption-grid " + (options.view === "day" ? "day-view" : ""),
    );
    view(root, "stock-heading").setAttribute("data-stock-title", category?.name || "Add an essential");
    replaceText(
      root,
      "month-or-date",
      options.view === "month"
        ? new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
            month: "long",
            year: "numeric",
          })
        : selected,
    );
    replaceContent(
      root,
      "view-buttons",
      ["day", "week", "month"]
        .map((period) =>
          renderTemplate("calendar-view-button", (root) => {
            setAttributes(view(root, "view-button"), {
              class: options.view === period ? "selected" : "",
              "data-calendar-view": period,
              "aria-pressed": options.view === period,
            });
            replaceText(root, "view-label", period[0].toUpperCase() + period.slice(1));
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      "essentials",
      state.categories.map((item) => optionMarkup(item.id, item.name, category?.id === item.id)).join(""),
    );
    replaceContent(
      root,
      "overdue-link",
      overdueTasks.length
        ? renderTemplate("calendar-overdue-link", (root) => {
            view(root, "overdue-button").setAttribute("data-calendar-date", overdueTasks[0].date);
            replaceText(root, "overdue-count", overdueTasks.length);
          })
        : "",
    );
    replaceContent(
      root,
      "weekdays",
      options.view === "day"
        ? ""
        : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            .map((day) =>
              renderTemplate("calendar-weekday", (root) => {
                replaceText(root, "calendar-weekday", day);
              }),
            )
            .join(""),
    );
    replaceContent(
      root,
      "days",
      Array.from({ length }, (_, index) => {
        const date = addDays(start, index);
        const amount =
          category && date >= today
            ? calendarAmount(category, state, date, options.includePlan, tasks, products)
            : null;
        const dayTasks = pendingTasks.filter((task) => task.date === date);
        const purchaseStatus = date < today ? "overdue" : date === today ? "due" : "planned";
        const purchaseLabel = `${dayTasks.length} ${purchaseStatus === "due" ? "due today" : purchaseStatus}`;
        const needsReview = dayTasks.some((task) => task.issue);
        const dayScenarios = scenariosOn(state.prefs, date);
        const low =
          amount !== null &&
          forecast &&
          amount <= Math.max(category?.safetyStock || 0, forecast.rate * state.prefs.lead);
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
          description.push(
            ...dayTasks.map((task) => {
              const name =
                state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId;
              return `${name}${task.issue ? ": needs review" : ""}`;
            }),
          );
        }
        if (dayScenarios.length) {
          description.push(
            `${dayScenarios.length} ${dayScenarios.length === 1 ? "scenario" : "scenarios"}`,
          );
          description.push(
            ...dayScenarios.map((item) => `${scenarioLabels[scenarioType(item)]}: ${item.label}`),
          );
        }
        return renderTemplate("calendar-day", (root) => {
          setAttributes(view(root, "day-button"), {
            class:
              "calendar-day " +
              (date.slice(0, 7) !== options.month ? "outside-month" : "") +
              " " +
              (dayTasks.length ? `has-purchases calendar-purchase-${purchaseStatus}` : ""),
            "data-calendar-date": date,
            ...(dayTasks.length ? { "data-calendar-tab-open": "purchases" } : {}),
            "aria-pressed": date === selected,
            "aria-label": description.join(", "),
          });
          replaceText(root, "day-number", Number(date.slice(-2)));
          replaceText(
            root,
            "full-amount",
            amount === null ? "—" : formatNumber(amount) + " " + category.unit,
          );
          replaceText(
            root,
            "compact-amount",
            amount === null
              ? "—"
              : new Intl.NumberFormat("en-GB", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(amount),
          );
          replaceContent(root, "scenario-tags", calendarScenarioTags(dayScenarios));
          replaceContent(
            root,
            "stock-tags",
            statuses
              .map(([status, label]) =>
                renderTemplate("calendar-status-tag", (root) => {
                  view(root, "status-tag").setAttribute("class", "calendar-status-tag calendar-status-" + status);
                  replaceText(root, "status-label", label);
                }),
              )
              .join(""),
          );
          replaceContent(
            root,
            "purchase-tag",
            dayTasks.length
              ? renderTemplate("calendar-purchase-tag", (root) => {
                  replaceText(root, "calendar-purchase-tag", purchaseLabel);
                })
              : "",
          );
          replaceContent(root, "review-tag", needsReview ? renderTemplate("calendar-review-tag") : "");
          replaceContent(
            root,
            "mobile-scenarios",
            dayScenarios.length
              ? renderTemplate("calendar-mobile-scenario", (root) => {
                  view(root, "scenario-tag").setAttribute(
                    "class",
                    "scenario-" + (dayScenarios.length === 1 ? scenarioType(dayScenarios[0]) : "custom"),
                  );
                  replaceText(root, "scenario-count", dayScenarios.length > 1 ? dayScenarios.length : "");
                })
              : "",
          );
          replaceContent(
            root,
            "mobile-purchases",
            dayTasks.length
              ? renderTemplate("calendar-mobile-purchase", (root) => {
                  replaceText(root, "purchase-count", dayTasks.length);
                })
              : "",
          );
          replaceText(root, "today-label", date === today ? "Today" : "");
        });
      }).join(""),
    );
    replaceText(root, "selected-date", selected);
    replaceText(root, "essential-name", category?.name || "Add an essential");
    replaceContent(
      root,
      "detail-tabs",
      [
        ["stock", "Stock"],
        ["scenarios", "Scenarios"],
        ["purchases", "Purchases"],
      ]
        .map(([id, label]) =>
          renderTemplate("calendar-detail-tab", (root) => {
            setAttributes(view(root, "tab-button"), {
              id: "calendarTab-" + id,
              "data-calendar-tab": id,
              "aria-selected": id === "stock",
              "aria-controls": "calendarPanel-" + id,
              tabindex: id === "stock" ? 0 : -1,
            });
            replaceText(root, "tab-label", label);
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      "stock-details",
      category && forecast
        ? renderTemplate("calendar-stock-details", (root) => {
            view(root, "edit-stock").setAttribute("data-edit", category.id);
            replaceText(
              root,
              "selected-stock",
              selectedAmount === null
                ? "Past records only"
                : formatNumber(selectedAmount) + " " + category.unit,
            );
            replaceContent(
              root,
              "forecast-note",
              selectedAmount === null
                ? "See the event history for factual changes on this date."
                : options.includePlan
                  ? "Forecast with planned refills; purchases still need confirmation."
                  : "Forecast from recorded stock, without planned refills.",
            );
            replaceText(root, "usage-date", selected);
            replaceText(root, "daily-use", formatNumber(selectedUse));
            replaceText(root, "usage-unit", category.unit);
            replaceText(root, "recorded-stock", formatNumber(category.stock));
            replaceText(root, "stock-unit", category.unit);
            replaceText(root, "stock-date", category.stockDate || today);
            replaceText(
              root,
              "measurement",
              category.stockMethod === "estimated" ? "Approximate" : "Measured / recorded",
            );
            replaceText(root, "depletion-date", forecast.depletionDate || "No depletion predicted");
            replaceText(root, "daily-demand", formatNumber(forecast.dailyDemand));
            replaceText(root, "weekly-demand", formatNumber(forecast.weeklyDemand));
            replaceText(root, "monthly-demand", formatNumber(forecast.monthlyDemand));
            replaceText(root, "demand-unit", category.unit);
            replaceText(root, "weekly-shortfall", formatNumber(forecast.weekNeed));
            replaceText(root, "monthly-shortfall", formatNumber(forecast.monthNeed));
            replaceText(root, "shortfall-unit", category.unit);
            replaceText(root, "confidence", forecast.confidence);
          })
        : renderTemplate("calendar-no-essentials"),
    );
    replaceContent(
      root,
      "scenario-summary",
      selectedScenarios.length
        ? renderTemplate("calendar-usage-multiplier", (root) => {
            replaceText(root, "multiplier", formatNumber(scenarioMultiplier(state.prefs, selected)));
          })
        : renderTemplate("calendar-no-scenarios"),
    );
    replaceContent(
      root,
      "scenario-detail-list",
      selectedScenarios
        .map((item) =>
          renderTemplate("calendar-scenario-detail", (root) => {
            view(root, "edit-scenario").setAttribute("data-edit-scenario", item.id);
            replaceContent(root, "scenario-tag", scenarioTag(item));
            replaceText(root, "label", item.label);
            replaceText(root, "start", item.start);
            replaceText(root, "end", item.end);
            replaceText(root, "multiplier", scenarioType(item) === "away" ? 0 : (item.multiplier ?? 4));
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      "purchases",
      dateTasks
        .map((task) =>
          renderTemplate("calendar-purchase-task", (root) => {
            replaceText(
              root,
              "essential",
              state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId,
            );
            replaceText(root, "count", task.count);
            replaceText(root, "product", products.find((item) => item.id === task.productId)?.name || "Product");
            replaceText(
              root,
              "total-price",
              money((products.find((item) => item.id === task.productId)?.price || 0) * task.count),
            );
            replaceText(root, "status", task.status);
            replaceText(root, "issue", task.issue ? " · " + task.issue : "");
            replaceContent(root, "actions", taskActions(task, state));
          }),
        )
        .join("") || renderTemplate("calendar-no-purchases"),
    );
  });
}

// 查看选中日期的详情
export function installCalendarDetails(app) {
  let visible = false;
  let tab = "stock";
  let origin = null;
  const getDialog = () => byId("calendarDateDialog");

  function selectTab(next, focus = false) {
    const dialog = getDialog();
    if (!dialog || !["stock", "scenarios", "purchases"].includes(next)) return;
    tab = next;
    const title = byId("calendarDateTitle");
    title.textContent =
      tab === "stock"
        ? title.dataset.stockTitle
        : tab === "scenarios"
          ? "Scenarios on this date"
          : "Purchases on this date";
    dialog.querySelectorAll("[data-calendar-tab]").forEach((button) => {
      const selected = button.dataset.calendarTab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      byId(button.getAttribute("aria-controls")).hidden = !selected;
      if (selected && focus) button.focus({ preventScroll: true });
    });
  }

  function restoreOrigin() {
    const buttons = [...document.querySelectorAll("[data-calendar-date]")];
    const sameDate = buttons.filter((button) => button.dataset.calendarDate === origin?.date);
    const target = origin?.element.isConnected
      ? origin.element
      : buttons.find(
          (button) =>
            button.dataset.calendarDate === origin?.date &&
            button.matches(".calendar-day") === origin.inGrid,
        ) || sameDate.find((button) => button.matches(".calendar-day"));
    target?.focus({ preventScroll: true });
  }

  function close(dialog = getDialog()) {
    if (!app.canInteract()) return;
    visible = false;
    dialog?.close();
    restoreOrigin();
  }

  function render() {
    if (app.getPage() !== "calendar") {
      visible = false;
      origin = null;
      return;
    }
    const dialog = getDialog();
    if (!visible || !dialog) return;
    dialog.oncancel = (event) => {
      event.preventDefault();
      close(dialog);
    };
    dialog.onclose = () => {
      // Saves replace the old dialog before its native close event is queued.
      if (!dialog.isConnected || dialog.open) return;
      visible = false;
      restoreOrigin();
    };
    selectTab(tab);
    dialog.showModal();
    dialog.querySelector("[data-close-calendar]").focus({ preventScroll: true });
  }

  function open(button) {
    if (!app.canInteract()) return;
    origin = {
      element: button,
      date: button.dataset.calendarDate,
      inGrid: button.matches(".calendar-day"),
    };
    const options = app.getOptions();
    options.date = origin.date;
    // Adjacent-month cells remain in the current grid rather than changing it.
    if (!origin.inGrid) options.month = options.date.slice(0, 7);
    tab = button.dataset.calendarTabOpen === "purchases" ? "purchases" : "stock";
    visible = true;
    app.render();
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !app.canInteract()) return;
    const button = event.target.closest("[data-calendar-tab], [data-close-calendar]");
    if (!button || button.disabled) return;
    if (button.hasAttribute("data-close-calendar")) close();
    else selectTab(button.dataset.calendarTab, true);
  });
  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element) || !app.canInteract()) return;
    const button = event.target.closest("[data-calendar-tab]");
    if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...getDialog().querySelectorAll("[data-calendar-tab]")];
    let index = tabs.indexOf(button);
    if (event.key === "Home") index = 0;
    else if (event.key === "End") index = tabs.length - 1;
    else index = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    selectTab(tabs[index].dataset.calendarTab, true);
  });
  return { open, render };
}
