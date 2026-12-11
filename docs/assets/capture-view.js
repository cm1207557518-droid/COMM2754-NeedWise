import {
  renderTemplate,
  replaceContent,
  setAttributes,
  replaceText,
} from "./dom.js?v=0.4.41";
import { field } from "./ui.js?v=0.4.41";
import { todayISO } from "./engine.js?v=0.4.41";

export function renderReceiptPanel(state) {
  return renderTemplate("capture-receipt-panel-receipt-panel", (root) => {
    replaceContent(
      root,
      '[data-view="receipt-panel"]',
      !state.categories.length
        ? renderTemplate("capture-receipt-panel-notice")
        : "",
    );
  });
}

export function renderReceiptReview(rows, state) {
  if (!rows.length) return "";
  return renderTemplate(
    "capture-receipt-review-receipt-review-form",
    (root) => {
      replaceContent(
        root,
        '[data-view="receipt-review-list"]',
        rows
          .map((row) =>
            renderTemplate("capture-receipt-review-receipt-row", (root) => {
              root
                .querySelector('[data-view="selected"]')
                .setAttribute("value", row.id);
              setAttributes(
                root,
                '[data-view="selected"]',
                row.categoryId && row.pack && row.totalCost !== undefined
                  ? { checked: "" }
                  : {},
              );
              root
                .querySelector('[data-view="select"]')
                .setAttribute("name", "category-" + row.id);
              replaceText(root, '[data-view="rawline"]', row.rawline);
              replaceContent(
                root,
                '[data-view="name-"]',
                field("Item name", "name-" + row.id, row.name, {
                  type: "text",
                  maxlength: "120",
                }),
              );
              replaceContent(
                root,
                '[data-view="select-2"]',
                state.categories
                  .map((category) =>
                    renderTemplate("capture-receipt-review-option", (root) => {
                      root
                        .querySelector('[data-view="option"]')
                        .setAttribute("value", category.id);
                      setAttributes(
                        root,
                        '[data-view="option"]',
                        category.id === row.categoryId ? { selected: "" } : {},
                      );
                      root.querySelector('[data-view="option"]').textContent =
                        "\n                            " +
                        category.name +
                        "\n                            (" +
                        category.unit +
                        ")\n                          ";
                    }),
                  )
                  .join(""),
              );
              replaceContent(
                root,
                '[data-view="pack-"]',
                field(
                  "Amount per pack (selected unit)",
                  "pack-" + row.id,
                  row.pack ?? "",
                  { type: "number", min: "0.01", max: "100000", step: "any" },
                ),
              );
              replaceContent(
                root,
                '[data-view="count-"]',
                field("Packs bought", "count-" + row.id, row.count ?? 1, {
                  type: "number",
                  min: "1",
                  max: "100",
                  step: "1",
                }),
              );
              replaceContent(
                root,
                '[data-view="cost-"]',
                field(
                  "Total paid for this line (£)",
                  "cost-" + row.id,
                  row.totalCost === undefined
                    ? ""
                    : (row.totalCost / 100).toFixed(2),
                  { type: "number", min: "0", max: "200", step: "0.01" },
                ),
              );
              replaceContent(
                root,
                '[data-view="date-"]',
                field(
                  "Purchase date",
                  "date-" + row.id,
                  row.date || todayISO(),
                  { type: "date", max: todayISO() },
                ),
              );
              replaceText(
                root,
                '[data-view="field-hint"]',
                row.needsReview.join(" "),
              );
            }),
          )
          .join(""),
      );
    },
  );
}

export function renderRoutineShortcut() {
  return renderTemplate("capture-routine-shortcut-routine-shortcut");
}
