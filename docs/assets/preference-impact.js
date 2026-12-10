import { addDays, money, normalisedWeights, predict, productCheck, todayISO } from "./engine.js?v=0.4.27";
import { availableBudget, catalogue, nextShoppingDate, recommendationCatalogue } from "./household.js?v=0.4.27";
import { escapeHtml, formatNumber, modeLabels } from "./ui.js?v=0.4.27";

export function renderPreferenceImpact(state) {
  const prefs = state.prefs;
  const products = recommendationCatalogue(state);
  const checks = products.map((product) => productCheck(product, prefs));
  const excluded = checks.filter((check) => check.status !== "Match").length;
  const weights = normalisedWeights(prefs);
  const visit = nextShoppingDate(state);
  const due = state.categories.map((category) => ({ category, forecast: predict(category, prefs) }));
  const real = new Set((state.customProducts || []).filter((product) => product.priceType === "snapshot").map((product) => product.category));
  return /* HTML */ `<div class="impact-summary">
    <span class="pill">${escapeHtml(modeLabels[prefs.mode] || "Minimal waste")}</span>
    <span>${money(availableBudget(state))} available</span>
    <span>${checks.length - excluded} eligible / ${products.length} products</span>
  </div>
  <details class="impact-details" data-workspace-detail>
    <summary>See what these settings change</summary>
    <p class="field-hint">Preview only. Save to recalculate suggestions; your confirmed list still needs review.</p>
    <dl class="product-facts">
      <div><dt>Shopping rhythm</dt><dd>${visit} → ${addDays(visit, prefs.shoppingFrequency || 7)} · ${prefs.horizon} days to cover · ${prefs.lead}-day reminder lead</dd></div>
      <div><dt>Budget</dt><dd>${money(prefs.budget)} planning / ${money(prefs.monthlyBudget ?? prefs.budget)} monthly cap, less this month's recorded purchases</dd></div>
      <div><dt>Household</dt><dd>${prefs.householdSize || 1} people. Initial usage scales; recorded usage stays factual.</dd></div>
      <div><dt>Product filters</dt><dd>${excluded} excluded or missing required information. Preferred brands rank options; excluded brands, ingredients and fragrance-free are firm filters.</dd></div>
      <div><dt>Weights</dt><dd>${prefs.mode === "balanced" ? "Active" : "Custom weights are saved but this priority mode leads"}: price ${Math.round(weights.price * 100)}% · fit ${Math.round(weights.need * 100)}% · preference ${Math.round(weights.preference * 100)}% · packaging ${prefs.ecoPackaging ? Math.round(weights.eco * 100) + "%" : "off"}</dd></div>
    </dl>
    <div class="impact-essentials">
      ${due.map(({category, forecast}) => `<div class="line"><span>${escapeHtml(category.name)}<small>${real.has(category.id) ? "Checked prices" : "Demo prices"} · ${products.filter((product) => product.category === category.id && productCheck(product, prefs).status === "Match").length} eligible</small></span><span>${formatNumber(forecast.need)} ${escapeHtml(category.unit)} gap<small>Refill ${Number.isFinite(forecast.buyIn) ? addDays(todayISO(), forecast.buyIn) : "not predicted"}</small></span></div>`).join("")}
    </div>
    <p class="field-hint">${catalogue(state).length - products.length} demo options are kept for lookup only where checked local prices exist.</p>
  </details>`;
}
