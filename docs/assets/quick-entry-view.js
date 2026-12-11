import {
  renderTemplate,
  replaceContent,
  replaceText,
  setAttributes,
  setValue,
} from "./dom.js?v=0.4.42";
import { seedCategories } from "./data.js?v=0.4.42";
import { addDays, predict, todayISO } from "./engine.js?v=0.4.42";
import { remainingLevels, setupChoices } from "./quick-entry.js?v=0.4.42";
import { categoryImage, field, formatNumber } from "./ui.js?v=0.4.42";

function levelOptions(value = 0.5) {
  return remainingLevels
    .map((level) =>
      renderTemplate("quick-entry-level-options-option", (root) => {
        root
          .querySelector('[data-view="option"]')
          .setAttribute("value", level.value);
        setAttributes(
          root,
          '[data-view="option"]',
          level.value === value ? { selected: "" } : {},
        );
        root.querySelector('[data-view="option"]').textContent = level.label;
      }),
    )
    .join("");
}

export function renderSetupDialog(state) {
  const seedIds = new Set(seedCategories.map((category) => category.id));
  const hasRecords = Boolean(
    state.setupCompleted ||
    state.ledger.length ||
    state.events.length ||
    state.customProducts?.length ||
    state.revision > 0 ||
    state.categories.some((category) => !seedIds.has(category.id)),
  );
  const choices = setupChoices(state);
  const defaultIds = hasRecords
    ? state.categories.map((category) => category.id)
    : ["toothpaste", "laundry", "paper"];
  return renderTemplate("quick-entry-setup-dialog-setup-dialog", (root) => {
    setAttributes(
      root,
      '[data-view="replace"]',
      hasRecords ? {} : { checked: "" },
    );
    setValue(root, "householdSize", state.prefs.householdSize || 1);
    setValue(root, "budget", state.prefs.budget / 100);
    setValue(
      root,
      "monthlyBudget",
      (state.prefs.monthlyBudget ?? state.prefs.budget) / 100,
    );
    setValue(
      root,
      "nextShoppingDate",
      state.prefs.nextShoppingDate || addDays(todayISO(), 3),
    );
    setAttributes(root, '[name="nextShoppingDate"]', {
      min: todayISO(),
      max: addDays(todayISO(), 90),
    });
    replaceContent(
      root,
      '[data-view="setup-essential-grid"]',
      choices
        .map((category) => {
          const ratio = Math.max(
            0,
            Math.min(1, category.stock / category.packSize),
          );
          const closest = remainingLevels.reduce(
            (best, level) =>
              Math.abs(level.value - ratio) < Math.abs(best.value - ratio)
                ? level
                : best,
            remainingLevels[0],
          );
          const keepCurrent =
            hasRecords &&
            state.categories.some((item) => item.id === category.id);
          return renderTemplate(
            "quick-entry-setup-dialog-setup-essential",
            (root) => {
              root
                .querySelector('[data-view="item-ids"]')
                .setAttribute("value", category.id);
              setAttributes(
                root,
                '[data-view="item-ids"]',
                defaultIds.includes(category.id) ? { checked: "" } : {},
              );
              root
                .querySelector('[data-view="select"]')
                .setAttribute("name", "remaining-" + category.id);
              replaceText(root, '[data-view="name"]', category.name);
              replaceContent(
                root,
                '[data-view="category-image"]',
                categoryImage(category),
              );
              replaceContent(
                root,
                '[data-view="setup-essential"]',
                field(
                  `Full pack (${category.unit})`,
                  `pack-${category.id}`,
                  category.packSize,
                  { type: "number", min: "0.01", max: "100000", step: "any" },
                ),
              );
              replaceContent(
                root,
                '[data-view="select-2"]',
                keepCurrent
                  ? renderTemplate(
                      "quick-entry-setup-dialog-option",
                      (root) => {
                        root.querySelector('[data-view="option"]').textContent =
                          "Keep current: " +
                          formatNumber(category.stock) +
                          " " +
                          category.unit;
                      },
                    )
                  : "",
              );
              replaceContent(
                root,
                '[data-view="select-3"]',
                levelOptions(keepCurrent ? null : closest.value),
              );
              replaceContent(
                root,
                '[data-view="details"]',
                field(
                  `Daily ${category.unit} (optional)`,
                  `daily-${category.id}`,
                  "",
                  { type: "number", min: "0", max: "1000", step: "any" },
                ),
              );
            },
          );
        })
        .join(""),
    );
  });
}

export function renderQuickStockSummary(category, prefs) {
  const forecast = predict(category, prefs);
  return renderTemplate(
    "quick-entry-quick-stock-summary-quick-stock-illustration",
    (root) => {
      root
        .querySelector('[data-view="span"]')
        .setAttribute(
          "class",
          "pill " + (forecast.status === "In stock" ? "" : "warn"),
        );
      replaceContent(
        root,
        '[data-view="category-image"]',
        categoryImage(category),
      );
      replaceText(root, '[data-view="name"]', category.name);
      replaceText(
        root,
        '[data-view="quick-stock-amount"]',
        formatNumber(forecast.estimatedStock),
      );
      replaceText(root, '[data-view="unit"]', category.unit);
      replaceText(
        root,
        '[data-view="p"]',
        Number.isFinite(forecast.days)
          ? `About ${Math.max(0, Math.floor(forecast.days))} days left`
          : "No depletion predicted",
      );
      replaceText(root, '[data-view="status"]', forecast.status);
    },
  );
}

export function renderQuickStockDialog(state) {
  return renderTemplate(
    "quick-entry-quick-stock-dialog-quick-stock-dialog",
    (root) => {
      setValue(root, "date", todayISO());
      setAttributes(root, '[name="date"]', { max: todayISO() });

      replaceContent(root, '[data-view="select"]', levelOptions(0.1));
    },
  );
}
