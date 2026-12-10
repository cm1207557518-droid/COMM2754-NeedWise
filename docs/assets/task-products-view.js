import { candidateDetails, money } from "./engine.js?v=0.4.31";
import { availableBudget, catalogue, currentPlan } from "./household.js?v=0.4.31";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.31";
import { unitPrice } from "./format.js?v=0.4.31";
import { workspacePager } from "./workspace-view.js?v=0.4.31";

export function renderTaskProducts(state, task, selectedId) {
  const plan = currentPlan(state);
  const line = plan.find((item) => item.forecast.category.id === task.categoryId);
  if (!line) return '<p class="warning-text">This essential is no longer available.</p>';
  const category = line.forecast.category;
  const candidates = candidateDetails(line.forecast, catalogue(state), {
    ...state.prefs,
    budget: availableBudget(state),
  });
  return /* HTML */ `<section class="task-products" aria-label="Compare products for ${escapeHtml(category.name)}">
    <h3>${escapeHtml(category.name)}</h3>
    <div class="task-product-list" data-paged-list="task-products" data-page-size="2" data-mobile-size="1">
      ${candidates.map(({ product, check }) => {
        const eligible = check.status === "Match" && product.pack > 0 && product.price > 0;
        const selected = product.id === selectedId;
        const reason = check.reasons.join(" ") || "Matches your product preferences.";
        return `<article class="task-product-card ${selected ? "selected" : ""}" data-page-item>
          <div class="split"><strong>${escapeHtml(product.name)}</strong><span class="pill ${eligible ? "" : "warn"}">${eligible ? selected ? "Selected" : "Matches" : escapeHtml(check.status)}</span></div>
          <p class="task-product-price"><strong>${money(product.price)}</strong> / ${formatNumber(product.pack)} ${escapeHtml(category.unit)}</p>
          <p class="unit-price">${escapeHtml(unitPrice(product, category.unit))}${product.priceType === "demo" ? " · Demo price" : product.priceType === "snapshot" ? " · Saved price" : " · Unverified price"}</p>
          <p class="task-product-reason">${escapeHtml(reason)}</p>
          <button class="${selected ? "secondary" : "primary"}" type="button" data-task-product="${escapeHtml(product.id)}"
            aria-pressed="${selected}" ${eligible ? "" : "disabled data-unavailable"}>${selected ? "Selected" : "Choose this product"}</button>
        </article>`;
      }).join("") || '<p class="muted">No products yet. Add one in Product &amp; receipt.</p>'}
    </div>
    ${workspacePager("task-products", "Product comparison pagination")}
  </section>`;
}
