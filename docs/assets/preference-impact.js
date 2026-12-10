import { renderTemplate, replaceText } from "./dom.js?v=0.4.34";
import { money, productCheck } from "./engine.js?v=0.4.34";
import {
  availableBudget,
  nextShoppingDate,
  recommendationCatalogue,
} from "./household.js?v=0.4.34";
import { modeLabels } from "./ui.js?v=0.4.34";

export function renderPreferenceImpact(state) {
  const prefs = state.prefs;
  const products = recommendationCatalogue(state);
  const matching = products.filter(
    (product) => productCheck(product, prefs).status === "Match",
  ).length;
  const budget = money(availableBudget(state));
  const visit = new Date(`${nextShoppingDate(state)}T00:00:00Z`)
    .toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  return renderTemplate(
    "preference-impact-preference-impact-summary",
    (root) => {
      replaceText(
        root,
        '[data-view="mode"]',
        modeLabels[prefs.mode] || "Minimal waste",
      );
      replaceText(root, '[data-view="summary-budget"]', budget);
      replaceText(root, '[data-view="summary-matching"]', matching);
      replaceText(root, '[data-view="budget"]', budget);
      replaceText(root, '[data-view="visit"]', visit);
      replaceText(root, '[data-view="matching"]', matching);
    },
  );
}
