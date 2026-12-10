import {
  replaceContent,
  renderTemplate,
  replaceText,
  setValue,
} from "./dom.js?v=0.4.35";
import { money, predict, productCheck } from "./engine.js?v=0.4.35";
import { catalogue } from "./household.js?v=0.4.35";
import { workspacePager } from "./workspace-view.js?v=0.4.35";
import { compareProduct } from "./recommendation.js?v=0.4.35";
import { isValidGTIN } from "./product-provider.js?v=0.4.35";
import { unitPrice } from "./format.js?v=0.4.35";
import { renderReceiptPanel } from "./capture-view.js?v=0.4.35";
import { escapeHtml, formatNumber, categoryImage, modeLabels } from "./ui.js?v=0.4.35";
export function sameBarcode(left, right) {
  const normalise = (value) =>
    /^\d{12,13}$/.test(value)
      ? value.padStart(13, "0")
      : value.trim().toUpperCase();
  return normalise(left) === normalise(right);
}
export function renderLookupResult(id, state) {
  const products = catalogue(state);
  const product = products.find(
    (item) => sameBarcode(item.barcode, id) || item.id === id,
  );
  if (!product)
    return renderTemplate("lookup-lookup-result-notice-2", (root) => {
      replaceText(root, '[data-view="strong"]', id);
      replaceContent(
        root,
        '[data-view="notice"]',
        isValidGTIN(id)
          ? renderTemplate("lookup-lookup-result-secondary-2")
          : renderTemplate("lookup-lookup-result-field-hint"),
      );
    });
  const category = state.categories.find(
    (item) => item.id === product.category,
  );
  if (!category) return renderTemplate("lookup-lookup-result-notice");
  const forecast = predict(category, state.prefs);
  const check = productCheck(product, state.prefs);
  const comparison = compareProduct(state, product.id);
  const alternatives = comparison.candidates
    .filter((item) => item.product.id !== product.id)
    .slice(0, 3);
  const recommendation =
    state.prefs.fragranceFree && product.fragrance !== "no"
      ? "Does not meet your fragrance-free requirement."
      : check.status === "Conflict"
        ? "Excluded by your current firm preferences."
        : check.status === "Unknown"
          ? "Information is missing. This product cannot establish a match with your current filters."
          : forecast.need === 0
            ? "You already have enough for the planning period."
            : "Potentially relevant to your current forecast gap.";
  return renderTemplate("lookup-lookup-result-lookup-product", (root) => {
    root
      .querySelector('[data-view="span"]')
      .setAttribute(
        "class",
        "pill " + (product.priceType === "snapshot" ? "" : "warn"),
      );
    root
      .querySelector('[data-view="span-2"]')
      .setAttribute(
        "class",
        "pill " + (check.status === "Match" ? "" : "warn"),
      );
    root
      .querySelector('[data-view="text-button"]')
      .setAttribute("data-record-product", product.id);
    replaceContent(
      root,
      '[data-view="category-image"]',
      categoryImage(category),
    );
    replaceText(root, '[data-view="barcode"]', product.barcode);
    replaceText(
      root,
      '[data-view="span-3"]',
      product.priceType === "snapshot"
        ? "Checked local price"
        : "Demo product / price",
    );
    replaceText(root, '[data-view="name"]', product.name);
    replaceText(root, '[data-view="lookup-price"]', money(product.price));
    replaceText(root, '[data-view="pack"]', product.pack);
    replaceText(root, '[data-view="unit"]', category.unit);
    replaceText(root, '[data-view="strong"]', recommendation);
    replaceText(root, '[data-view="status"]', check.status);
    replaceText(
      root,
      '[data-view="p"]',
      check.reasons.join(" ") || "Passes the current firm filters.",
    );
    replaceText(root, '[data-view="dd"]', product.brand || "Unknown");
    replaceText(root, '[data-view="dd-2"]', unitPrice(product, category.unit));
    replaceText(
      root,
      '[data-view="dd-3"]',
      product.fragrance === "no"
        ? "Fragrance-free attribute"
        : product.fragrance === "yes"
          ? "Fragranced"
          : "Unknown",
    );
    replaceText(
      root,
      '[data-view="dd-4"]',
      product.ingredients.join(", ") || "Unknown / not supplied",
    );
    replaceText(root, '[data-view="dd-5"]', product.eco || "unknown");
    replaceText(root, '[data-view="dd-6"]', product.source || "Local record");
    replaceText(
      root,
      '[data-view="dd-7"]',
      product.priceDate || "Date not supplied",
    );
    replaceText(root, '[data-view="dd-8"]', product.priceType || "demo");
    replaceContent(
      root,
      '[data-view="render-scan-comparison"]',
      renderScanComparison(comparison),
    );
    replaceContent(
      root,
      '[data-view="lookup-product"]',
      (state.customProducts || []).some((item) => item.id === product.id)
        ? renderTemplate("lookup-lookup-result-secondary", (root) => {
            root
              .querySelector('[data-view="secondary"]')
              .setAttribute("data-edit-product", product.id);
          })
        : "",
    );
    replaceContent(
      root,
      '[data-view="reason-details"]',
      alternatives
        .map((item) =>
          renderTemplate("lookup-lookup-result-line", (root) => {
            root
              .querySelector('[data-view="secondary"]')
              .setAttribute("data-lookup", item.product.id);
            replaceText(root, '[data-view="name"]', item.product.name);
            replaceText(root, '[data-view="count"]', item.count);
            replaceText(root, '[data-view="span"]', money(item.cost));
            replaceText(
              root,
              '[data-view="small"]',
              formatNumber(item.coverage * 100),
            );
            replaceText(
              root,
              '[data-view="small-2"]',
              formatNumber(item.extra),
            );
            replaceText(root, '[data-view="unit"]', category.unit);
            replaceText(
              root,
              '[data-view="small-3"]',
              item.isDemo ? "Demo price" : "Checked price",
            );
          }),
        )
        .join("") || renderTemplate("lookup-lookup-result-p"),
    );
  });
}

function renderScanComparison(comparison) {
  const { category, current, scanned } = comparison;
  function column(detail, label) {
    return renderTemplate("lookup-column-scan-option", (root) => {
      replaceText(root, '[data-view="small-label"]', label);
      replaceText(
        root,
        '[data-view="h4"]',
        detail ? escapeHtml(detail.product.name) : "No purchase planned",
      );
      replaceContent(
        root,
        '[data-view="scan-option"]',
        detail
          ? renderTemplate("lookup-column-scan-metrics", (root) => {
              replaceText(root, '[data-view="count"]', detail.count);
              replaceText(root, '[data-view="dd"]', money(detail.cost));
              replaceText(
                root,
                '[data-view="dd-2"]',
                money(
                  detail.unitPrice *
                    (category.unit === "ml" || category.unit === "g" ? 100 : 1),
                ),
              );
              replaceText(
                root,
                '[data-view="dd-3"]',
                category.unit === "ml" || category.unit === "g" ? "100 " : "",
              );
              replaceText(root, '[data-view="unit"]', category.unit);
              replaceText(
                root,
                '[data-view="dd-4"]',
                formatNumber(detail.coverage * 100),
              );
              replaceText(
                root,
                '[data-view="dd-5"]',
                formatNumber(detail.extra),
              );
              replaceText(root, '[data-view="unit-2"]', category.unit);
            })
          : "",
      );
    });
  }
  return renderTemplate("lookup-scan-comparison-scan-comparison", (root) => {
    replaceText(root, '[data-view="date"]', comparison.date);
    replaceText(
      root,
      '[data-view="field-hint"]',
      modeLabels[comparison.mode] || "Balanced",
    );
    replaceText(
      root,
      '[data-view="field-hint-2"]',
      formatNumber(comparison.forecast.need),
    );
    replaceText(root, '[data-view="unit"]', category.unit);
    replaceText(
      root,
      '[data-view="field-hint-3"]',
      money(comparison.remainingBudget),
    );
    replaceContent(
      root,
      '[data-view="scan-options"]',
      column(
        current,
        comparison.taskSource === "mission"
          ? "Current shop list"
          : "Current suggestion",
      ),
    );
    replaceContent(
      root,
      '[data-view="scan-options-2"]',
      column(scanned, "Scanned product"),
    );
    replaceText(
      root,
      '[data-view="replacement-reason"]',
      comparison.replacementReason,
    );
    replaceContent(
      root,
      '[data-view="scan-comparison"]',
      comparison.canPreviewReplacement
        ? renderTemplate("lookup-scan-comparison-primary", (root) => {
            root
              .querySelector('[data-view="primary"]')
              .setAttribute("data-use-scan", comparison.product.id);
          })
        : renderTemplate("lookup-scan-comparison-secondary"),
    );
    replaceText(
      root,
      '[data-view="field-hint-4"]',
      scanned?.isDemo
        ? "This is simulated product and price data. Check a real label and price before relying on it."
        : "Prices are your dated local records, not live store prices.",
    );
  });
}
function renderManualProduct(state, lookupId) {
  return renderTemplate("lookup-manual-product-panel", (root) => {
    replaceContent(
      root,
      '[data-view="panel"]',
      state.categories.length
        ? renderTemplate("lookup-manual-product-form", (root) => {
            setValue(root, "barcode", lookupId || "");

            replaceContent(
              root,
              '[data-view="select"]',
              state.categories
                .map((category) =>
                  renderTemplate("lookup-manual-product-option", (root) => {
                    root
                      .querySelector('[data-view="option"]')
                      .setAttribute("value", category.id);
                    root.querySelector('[data-view="option"]').textContent =
                      category.name + " (" + category.unit + ")";
                  }),
                )
                .join(""),
            );
          })
        : renderTemplate("lookup-manual-product-p"),
    );
  });
}

// The tools share one set of forms wherever they are opened.
export function renderCaptureDialogs(state, lookupId) {
  return renderTemplate("lookup-capture-dialogs-capture-dialog", (root) => {
    root
      .querySelector('[data-view="barcode"]')
      .setAttribute("value", lookupId || "");
    replaceContent(
      root,
      '[data-view="div"]',
      lookupId
        ? renderLookupResult(lookupId, state)
        : renderTemplate("lookup-capture-dialogs-lookup-placeholder"),
    );
    replaceContent(
      root,
      '[data-view="render-manual-product"]',
      renderManualProduct(state, lookupId),
    );
    replaceContent(
      root,
      '[data-view="render-receipt-panel"]',
      renderReceiptPanel(state),
    );
  });
}

export function renderLookup(state) {
  const products = catalogue(state).filter((product) =>
    state.categories.some((category) => category.id === product.category),
  );
  const tools = renderTemplate("lookup-lookup-capture-launch-grid");
  const productList = renderTemplate(
    "lookup-lookup-catalogue-section",
    (root) => {
      replaceContent(root, '[data-view="length"]', products.length);
      replaceContent(
        root,
        '[data-view="catalogue-grid"]',
        products
          .map((product) => {
            const category = state.categories.find(
              (item) => item.id === product.category,
            );
            return renderTemplate("lookup-lookup-catalogue-card", (root) => {
              root
                .querySelector('[data-view="secondary"]')
                .setAttribute("data-lookup", product.id);
              replaceContent(
                root,
                '[data-view="category-image"]',
                categoryImage(category),
              );
              replaceText(root, '[data-view="barcode"]', product.barcode);
              replaceText(root, '[data-view="name"]', product.name);
              replaceText(
                root,
                '[data-view="muted"]',
                formatNumber(product.pack),
              );
              replaceText(root, '[data-view="unit"]', category.unit);
              replaceText(root, '[data-view="strong"]', money(product.price));
            });
          })
          .join(""),
      );
      replaceContent(
        root,
        '[data-view="catalogue-section"]',
        products.length ? "" : renderTemplate("lookup-lookup-notice"),
      );
      replaceContent(
        root,
        '[data-view="workspace-pager"]',
        workspacePager("catalogue", "Product catalogue pagination"),
      );
    },
  );
  return renderTemplate("lookup-lookup-workspace", (root) => {
    replaceContent(root, '[data-view="lookup-workspace"]', tools);
    replaceContent(root, '[data-view="lookup-workspace-2"]', productList);
  });
}
