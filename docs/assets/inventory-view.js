import {
  replaceContent,
  renderTemplate,
  setAttributes,
  replaceText,
  setValue,
} from "./dom.js?v=0.4.38";
import { predict, todayISO, money } from "./engine.js?v=0.4.38";
import {
  renderQuickStockDialog,
  renderSetupDialog,
} from "./quick-entry-view.js?v=0.4.38";
import { workspaceTabs, workspacePager } from "./workspace-view.js?v=0.4.38";
import { formatNumber, categoryImage } from "./ui.js?v=0.4.38";
export function renderInventory(state) {
  const toolbar = renderTemplate("inventory-inventory-toolbar", (root) => {
    replaceText(root, '[data-view="length"]', state.categories.length);
  });
  const stock = renderTemplate("inventory-inventory-panel-2", (root) => {
    replaceContent(
      root,
      '[data-view="tbody"]',
      state.categories
        .map((category) => {
          const forecast = predict(category, state.prefs);
          return renderTemplate("inventory-inventory-row", (root) => {
            root
              .querySelector('[data-view="inventory-row"]')
              .setAttribute("data-stock-row", category.id);
            root
              .querySelector('[data-view="span"]')
              .setAttribute(
                "class",
                "pill " +
                  (forecast.rate > 0 && forecast.status === "In stock"
                    ? ""
                    : "warn"),
              );
            root
              .querySelector('[data-view="secondary"]')
              .setAttribute("data-quick-stock", category.id);
            replaceContent(
              root,
              '[data-view="category-image"]',
              categoryImage(category),
            );
            replaceText(root, '[data-view="name"]', category.name);
            replaceText(root, '[data-view="td"]', formatNumber(category.stock));
            replaceText(root, '[data-view="unit"]', category.unit);
            replaceText(
              root,
              '[data-view="muted"]',
              category.stockMethod === "estimated" ? "Approximate · " : "",
            );
            replaceText(
              root,
              '[data-view="muted-2"]',
              category.stockDate || todayISO(),
            );
            replaceText(
              root,
              '[data-view="strong"]',
              formatNumber(forecast.estimatedStock),
            );
            replaceText(root, '[data-view="unit-2"]', category.unit);
            replaceText(
              root,
              '[data-view="span-2"]',
              forecast.rate <= 0 ? "Check usage" : forecast.status,
            );
            replaceContent(
              root,
              '[data-view="td-2"]',
              forecast.depletionDate
                ? renderTemplate("inventory-inventory-muted-3", (root) => {
                    replaceText(
                      root,
                      '[data-view="depletion-date"]',
                      forecast.depletionDate,
                    );
                  })
                : "",
            );
          });
        })
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="panel"]',
      !state.categories.length
        ? renderTemplate("inventory-inventory-empty-state")
        : "",
    );
  });
  const history = renderTemplate("inventory-inventory-panel", (root) => {
    setAttributes(
      root,
      '[data-view="panel"]',
      state.ledger.length ? {} : { hidden: "" },
    );
    replaceContent(
      root,
      '[data-view="tbody"]',
      state.ledger
        .map((entry) =>
          renderTemplate("inventory-inventory-tr", (root) => {
            replaceText(root, '[data-view="date"]', entry.date);
            replaceText(
              root,
              '[data-view="td"]',
              state.categories.find((c) => c.id === entry.categoryId)?.name ||
                entry.categoryId,
            );
            replaceText(root, '[data-view="kind"]', entry.kind);
            replaceText(root, '[data-view="td-2"]', formatNumber(entry.before));
            replaceText(root, '[data-view="td-3"]', formatNumber(entry.after));
            replaceText(root, '[data-view="td-4"]', entry.note || "");
            replaceText(
              root,
              '[data-view="td-5"]',
              entry.cost !== undefined ? " " + money(entry.cost) : "",
            );
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="workspace-pager"]',
      workspacePager("stock-history", "Stock history pagination"),
    );
    replaceContent(
      root,
      '[data-view="panel-2"]',
      !state.ledger.length ? renderTemplate("inventory-inventory-muted") : "",
    );
    replaceContent(
      root,
      '[data-view="content"]',
      state.ledger.length ? "" : renderTemplate("inventory-inventory-muted-2"),
    );
  });
  const dialogs = renderTemplate("inventory-inventory-dialog", (root) => {
    setValue(root, "stockDate", todayISO());
    setAttributes(root, '[name="stockDate"]', { max: todayISO() });
    setAttributes(root, '[name="purchaseDate"]', { max: todayISO() });

    setValue(root, "date", todayISO());
    setAttributes(root, '[name="date"]', { max: todayISO() });

    replaceContent(
      root,
      '[data-view="render-quick-stock-dialog"]',
      renderQuickStockDialog(state),
    );
    replaceContent(
      root,
      '[data-view="render-setup-dialog"]',
      renderSetupDialog(state),
    );
  });
  return `${toolbar}${workspaceTabs("inventory", [
    { id: "stock", label: "Current stock", content: stock },
    {
      id: "history",
      label: `History · ${state.ledger.length}`,
      content: history,
    },
  ])}${dialogs}`;
}
