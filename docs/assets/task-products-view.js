import {
  replaceContent,
  renderTemplate,
  setAttributes,
  replaceText,
} from "./dom.js?v=0.4.35";
import { candidateDetails, money } from "./engine.js?v=0.4.35";
import { availableBudget, catalogue, currentPlan } from "./household.js?v=0.4.35";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.35";
import { unitPrice } from "./format.js?v=0.4.35";
import { workspacePager } from "./workspace-view.js?v=0.4.35";

export function renderTaskProducts(state, task, selectedId) {
  const plan = currentPlan(state);
  const line = plan.find(
    (item) => item.forecast.category.id === task.categoryId,
  );
  if (!line) return renderTemplate("task-products-task-products-warning-text");
  const category = line.forecast.category;
  const candidates = candidateDetails(line.forecast, catalogue(state), {
    ...state.prefs,
    budget: availableBudget(state),
  });
  return renderTemplate("task-products-task-products-task-products", (root) => {
    root
      .querySelector('[data-view="task-products"]')
      .setAttribute("aria-label", "Compare products for " + category.name);
    replaceText(root, '[data-view="name"]', category.name);
    replaceContent(
      root,
      '[data-view="task-product-list"]',
      candidates
        .map(({ product, check }) => {
          const eligible =
            check.status === "Match" && product.pack > 0 && product.price > 0;
          const selected = product.id === selectedId;
          const reason =
            check.reasons.join(" ") || "Matches your product preferences.";
          return renderTemplate(
            "task-products-task-products-task-product-card",
            (root) => {
              root
                .querySelector('[data-view="article"]')
                .setAttribute(
                  "class",
                  "task-product-card " + (selected ? "selected" : ""),
                );
              root
                .querySelector('[data-view="span"]')
                .setAttribute("class", "pill " + (eligible ? "" : "warn"));
              setAttributes(root, '[data-view="button"]', {
                class: selected ? "secondary" : "primary",
                "data-task-product": product.id,
                "aria-pressed": selected,
              });
              setAttributes(
                root,
                '[data-view="button"]',
                eligible ? {} : { disabled: "", "data-unavailable": "" },
              );
              replaceText(root, '[data-view="name"]', product.name);
              replaceText(
                root,
                '[data-view="span-2"]',
                eligible
                  ? selected
                    ? "Selected"
                    : "Matches"
                  : escapeHtml(check.status),
              );
              replaceText(root, '[data-view="strong"]', money(product.price));
              replaceText(
                root,
                '[data-view="task-product-price"]',
                formatNumber(product.pack),
              );
              replaceText(root, '[data-view="unit"]', category.unit);
              replaceText(
                root,
                '[data-view="unit-price"]',
                unitPrice(product, category.unit),
              );
              replaceText(
                root,
                '[data-view="unit-price-2"]',
                product.priceType === "demo"
                  ? " · Demo price"
                  : product.priceType === "snapshot"
                    ? " · Saved price"
                    : " · Unverified price",
              );
              replaceText(root, '[data-view="task-product-reason"]', reason);
              replaceText(
                root,
                '[data-view="button-2"]',
                selected ? "Selected" : "Choose this product",
              );
            },
          );
        })
        .join("") || renderTemplate("task-products-task-products-muted"),
    );
    replaceContent(
      root,
      '[data-view="workspace-pager"]',
      workspacePager("task-products", "Product comparison pagination"),
    );
  });
}
