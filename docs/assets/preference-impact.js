import { replaceContent, renderTemplate, replaceText } from "./dom.js?v=0.4.32";
import { addDays, money, predict, productCheck, todayISO } from "./engine.js?v=0.4.32";
import {
  availableBudget,
  catalogue,
  nextShoppingDate,
  recommendationCatalogue,
} from "./household.js?v=0.4.32";
import { formatNumber, modeLabels } from "./ui.js?v=0.4.32";

export function renderPreferenceImpact(state) {
  const prefs = state.prefs;
  const products = recommendationCatalogue(state);
  const checks = products.map((product) => productCheck(product, prefs));
  const excluded = checks.filter((check) => check.status !== "Match").length;
  const visit = nextShoppingDate(state);
  const due = state.categories.map((category) => ({
    category,
    forecast: predict(category, prefs),
  }));
  const real = new Set(
    (state.customProducts || [])
      .filter((product) => product.priceType === "snapshot")
      .map((product) => product.category),
  );
  return renderTemplate(
    "preference-impact-preference-impact-summary",
    (root) => {
      replaceText(
        root,
        '[data-view="pill"]',
        modeLabels[prefs.mode] || "Minimal waste",
      );
      replaceText(root, '[data-view="span"]', money(availableBudget(state)));
      replaceText(root, '[data-view="span-2"]', checks.length - excluded);
      replaceContent(root, '[data-view="length"]', products.length);
      replaceText(root, '[data-view="dd"]', visit);
      replaceText(
        root,
        '[data-view="dd-2"]',
        addDays(visit, prefs.shoppingFrequency || 7),
      );
      replaceText(root, '[data-view="horizon"]', prefs.horizon);
      replaceText(root, '[data-view="lead"]', prefs.lead);
      replaceText(root, '[data-view="dd-3"]', money(prefs.budget));
      replaceText(
        root,
        '[data-view="dd-4"]',
        money(prefs.monthlyBudget ?? prefs.budget),
      );
      replaceText(root, '[data-view="dd-5"]', prefs.householdSize || 1);
      replaceText(root, '[data-view="dd-6"]', excluded);
      replaceContent(
        root,
        '[data-view="impact-essentials"]',
        due
          .map(({ category, forecast }) =>
            renderTemplate(
              "preference-impact-preference-impact-line",
              (root) => {
                replaceText(root, '[data-view="name"]', category.name);
                replaceText(
                  root,
                  '[data-view="small"]',
                  real.has(category.id) ? "Checked prices" : "Demo prices",
                );
                replaceContent(
                  root,
                  '[data-view="small-2"]',
                  products.filter(
                    (product) =>
                      product.category === category.id &&
                      productCheck(product, prefs).status === "Match",
                  ).length,
                );
                replaceText(
                  root,
                  '[data-view="span"]',
                  formatNumber(forecast.need),
                );
                replaceText(root, '[data-view="unit"]', category.unit);
                replaceText(
                  root,
                  '[data-view="small-3"]',
                  Number.isFinite(forecast.buyIn)
                    ? addDays(todayISO(), forecast.buyIn)
                    : "not predicted",
                );
              },
            ),
          )
          .join(""),
      );
      replaceContent(
        root,
        '[data-view="field-hint"]',
        catalogue(state).length - products.length,
      );
    },
  );
}
