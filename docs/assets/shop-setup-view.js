import {
  replaceContent,
  setAttributes,
  renderTemplate,
  replaceText,
  setValue,
} from "./dom.js?v=0.4.40";
import { addDays, money, todayISO } from "./engine.js?v=0.4.40";
import { availableBudget, nextShoppingDate } from "./household.js?v=0.4.40";

import { workspacePager } from "./workspace-view.js?v=0.4.40";
import { categoryImage, formatNumber, modeOptions } from "./ui.js?v=0.4.40";

export const planStages = [
  ["date", "When are you shopping?"],
  ["checks", "Check what is left"],
  ["review", "Review & shop"],
];

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function shopDateLabel(value) {
  const [year, month, day] = String(value).split("-");
  const monthName = monthNames[Number(month) - 1];
  if (!year || !monthName || !day) return value;
  return `${Number(day)} ${monthName} ${year}`;
}

export function progress(summary, selected) {
  const started = summary.stage !== "idle";
  const completed = summary.stage === "completed";
  const statuses = {
    date: [started, started ? "Date & budget saved" : "Choose a date & budget"],
    checks: [
      started && !summary.checks.length,
      !started
        ? "Start this shop first"
        : summary.checks.length
          ? `${summary.checks.length} still to check`
          : "Stock checks complete",
    ],
    review: [
      completed,
      completed
        ? "Shop completed"
        : summary.stage === "shopping"
          ? summary.pendingCount
            ? `${summary.pendingCount} still to record`
            : "Ready to finish"
          : summary.checks.length
            ? "Finish stock checks first"
            : summary.stage === "ready"
              ? summary.planChanged
                ? "Review changes"
                : "Ready to review"
              : started
                ? "Build your list next"
                : "Start this shop first",
    ],
  };
  return renderTemplate("mission-progress-mission-plan-track", (root) => {
    replaceContent(
      root,
      '[data-view="mission-progress"]',
      planStages
        .map(([value, label], index) => {
          const [done, status] = statuses[value];
          return renderTemplate("mission-progress-mission-stage", (root) => {
            setAttributes(root, '[data-view="button"]', {
              id: "missionTab-" + value,
              class: "mission-stage " + (done ? "done" : ""),
              "data-mission-tab": value,
              "aria-controls": "missionPanel-" + value,
              "aria-selected": value === selected,
              tabindex: value === selected ? 0 : -1,
            });
            replaceText(
              root,
              '[data-view="mission-step-number"]',
              done ? "✓" : index + 1,
            );
            replaceText(root, '[data-view="span"]', label);
            replaceText(root, '[data-view="small"]', status);
          });
        })
        .join(""),
    );
  });
}

export function startForm(state, completed = false) {
  return renderTemplate("mission-start-form-panel", (root) => {
    replaceContent(
      root,
      '[data-view="h2"]',
      completed ? "Get the next shop ready" : "When are you shopping?",
    );
    setValue(root, "shoppingDate", nextShoppingDate(state));
    setAttributes(root, '[name="shoppingDate"]', {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    setValue(root, "budget", state.prefs.budget / 100);
    replaceContent(root, '[data-view="select"]', modeOptions(state.prefs.mode));
    replaceText(
      root,
      '[data-view="primary"]',
      completed ? "Start the next shop" : "Start this shop",
    );
  });
}

export function datePanel(state, summary) {
  if (summary.stage === "shopping") {
    return renderTemplate("mission-date-panel-2", (root) => {
      replaceText(
        root,
        '[data-view="dd"]',
        shopDateLabel(summary.mission.shoppingDate),
      );
      replaceText(root, '[data-view="dd-2"]', money(availableBudget(state)));
    });
  }
  return renderTemplate("mission-date-panel", (root) => {
    setValue(root, "nextShoppingDate", nextShoppingDate(state));
    setAttributes(root, '[name="nextShoppingDate"]', {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    setValue(root, "budget", state.prefs.budget / 100);
    replaceContent(root, '[data-view="select"]', modeOptions(state.prefs.mode));
    replaceContent(
      root,
      '[data-view="panel"]',
      summary.planChanged
        ? renderTemplate("mission-date-panel-field-hint")
        : "",
    );
  });
}

function stockChecks(summary, state) {
  if (!summary.checks.length) {
    return renderTemplate("mission-stock-checks-panel-2", (root) => {
      setAttributes(
        root,
        '[data-view="primary"]',
        summary.stage === "ready"
          ? { "data-mission-tab": "review" }
          : { "data-mission-action": "prepare" },
      );
      replaceText(
        root,
        '[data-view="primary-2"]',
        summary.stage === "ready" ? "Review the list" : "Build my list",
      );
    });
  }
  return renderTemplate(
    "mission-stock-checks-mission-check-section",
    (root) => {
      replaceText(root, '[data-view="length"]', summary.checks.length);
      replaceText(
        root,
        '[data-view="muted"]',
        summary.checks.length === 1 ? "amount" : "amounts",
      );
      replaceContent(
        root,
        '[data-view="mission-check-list"]',
        summary.checks
          .map((item) => {
            const category = state.categories.find(
              (entry) => entry.id === item.categoryId,
            );
            return renderTemplate("mission-stock-checks-panel", (root) => {
              replaceContent(
                root,
                '[data-view="category-image"]',
                categoryImage(category),
              );
              replaceText(root, '[data-view="name"]', item.name);
              replaceText(root, '[data-view="reason"]', item.reason);
              replaceText(
                root,
                '[data-view="field-hint"]',
                formatNumber(item.stock),
              );
              replaceText(root, '[data-view="unit"]', item.unit);
              replaceText(root, '[data-view="stock-date"]', item.stockDate);
              replaceText(
                root,
                '[data-view="field-hint-2"]',
                Number.isFinite(item.daysLeft)
                  ? ` · about ${formatNumber(item.daysLeft)} days left`
                  : "",
              );
              replaceContent(
                root,
                '[data-view="actions"]',
                item.needsUsage
                  ? renderTemplate("mission-stock-checks-primary-2", (root) => {
                      root
                        .querySelector('[data-view="primary"]')
                        .setAttribute("data-edit", item.categoryId);
                    })
                  : renderTemplate("mission-stock-checks-primary", (root) => {
                      root
                        .querySelector('[data-view="primary"]')
                        .setAttribute(
                          "data-mission-check-stock",
                          item.categoryId,
                        );
                    }),
              );
              replaceContent(
                root,
                '[data-view="actions-2"]',
                item.needsUsage
                  ? renderTemplate("mission-stock-checks-field-hint")
                  : renderTemplate("mission-stock-checks-secondary", (root) => {
                      root
                        .querySelector('[data-view="secondary"]')
                        .setAttribute("data-mission-confirm", item.categoryId);
                    }),
              );
            });
          })
          .join(""),
      );
      replaceContent(
        root,
        '[data-view="workspace-pager"]',
        workspacePager("mission-checks", "Stock check pagination"),
      );
    },
  );
}

export function checksPanel(state, summary) {
  if (summary.stage === "idle") {
    return renderTemplate("mission-checks-panel-2");
  }
  if (["checking", "ready"].includes(summary.stage)) {
    return stockChecks(summary, state);
  }
  return renderTemplate("mission-checks-panel", (root) => {
    replaceContent(
      root,
      '[data-view="mission-preview-list"]',
      summary.mission.checks
        .map((check) => {
          const category = state.categories.find(
            (item) => item.id === check.categoryId,
          );
          return renderTemplate("mission-checks-panel-li", (root) => {
            replaceText(
              root,
              '[data-view="strong"]',
              category?.name ?? check.categoryId,
            );
            replaceText(root, '[data-view="stock-date"]', check.stockDate);
            replaceText(
              root,
              '[data-view="strong-2"]',
              formatNumber(check.stock),
            );
            replaceText(root, '[data-view="strong-3"]', category?.unit ?? "");
          });
        })
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="panel"]',
      summary.mission.checks.length
        ? ""
        : renderTemplate("mission-checks-panel-field-hint"),
    );
    replaceText(
      root,
      '[data-view="primary"]',
      summary.stage === "completed"
        ? "See this shop's result"
        : "Continue this shop",
    );
  });
}
