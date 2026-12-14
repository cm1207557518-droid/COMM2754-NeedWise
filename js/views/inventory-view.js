import {
  renderTemplate,
  replaceContent,
  replaceText,
  setContent,
  setText,
  setValue,
} from "./dom.js";
import { predict, todayISO, money } from "../engine.js";
import { renderQuickStockDialog, renderSetupDialog } from "./quick-entry-view.js";
import { workspaceTabs, workspacePager } from "./workspace-view.js";
import { formatNumber, categoryImage } from "./ui.js";

function stockRow(category, prefs, today) {
  const forecast = predict(category, prefs, today);
  const stockDate = category.stockDate || today;
  const approximate = category.stockMethod === "estimated";

  return renderTemplate("inventory-stock-row", (row) => {
    row.querySelector("tr").dataset.stockRow = category.id;
    row.querySelector("[data-quick-stock]").dataset.quickStock = category.id;
    setContent(row, ".product-art", categoryImage(category));
    setText(row, '[data-view="name"]', category.name);

    // 左边保留上次盘点的数量，右边显示今天的估算值。
    const recorded = formatNumber(category.stock) + " " + category.unit;
    const dateLabel = approximate ? "Approximate · " + stockDate : stockDate;
    replaceText(row, '[data-view="recorded"]', recorded);
    setText(row, '[data-view="stock-date"]', dateLabel);
    setText(row, '[data-view="estimate"]', formatNumber(forecast.estimatedStock));
    replaceText(row, '[data-view="unit"]', category.unit);

    const status = row.querySelector(".pill");
    status.textContent = forecast.rate <= 0 ? "Check usage" : forecast.status;
    if (forecast.rate <= 0 || forecast.status !== "In stock") {
      status.classList.add("warn");
    }
    const until = row.querySelector('[data-view="depletion-date"]');
    if (forecast.depletionDate) {
      until.textContent = "Until " + forecast.depletionDate;
    } else {
      until.remove();
    }
  });
}

function stockTable(state, today) {
  const rows = state.categories.map((category) => stockRow(category, state.prefs, today));
  return renderTemplate("inventory-stock", (root) => {
    setContent(root, "tbody", rows.join(""));
    if (rows.length > 0) root.querySelector(".empty-state").remove();
  });
}

function historyRow(entry, categories) {
  // 即使用品已被删除，历史记录里仍然保留它的编号。
  const category = categories.find((item) => item.id === entry.categoryId);
  const amount = formatNumber(entry.before) + " → " + formatNumber(entry.after);
  let note = entry.note || "";
  if (entry.cost !== undefined) note += " " + money(entry.cost);

  return renderTemplate("inventory-history-row", (row) => {
    setText(row, '[data-view="date"]', entry.date);
    replaceText(row, '[data-view="name"]', category?.name || entry.categoryId);
    setText(row, '[data-view="action"]', entry.kind);
    setText(row, '[data-view="amount"]', amount);
    setText(row, '[data-view="note"]', note);
  });
}

function historyTable(state) {
  const rows = state.ledger.map((entry) => historyRow(entry, state.categories));
  const pager = workspacePager("stock-history", "Stock history pagination");
  return renderTemplate("inventory-history", (root) => {
    setContent(root, "tbody", rows.join(""));
    replaceContent(root, '[data-view="history-pager"]', pager);
    if (rows.length === 0) {
      root.querySelector(".inventory-history").hidden = true;
    } else {
      root.querySelector('[data-view="history-hint"]').remove();
      root.querySelector('[data-view="empty-history"]').remove();
    }
  });
}

function inventoryDialogs(state, today) {
  return renderTemplate("inventory-dialogs", (root) => {
    setValue(root, "stockDate", today);
    setValue(root, "date", today);
    for (const field of root.querySelectorAll('input[type="date"]')) {
      field.max = today;
    }
    replaceContent(root, '[data-view="quick-stock"]', renderQuickStockDialog(state));
    replaceContent(root, '[data-view="setup"]', renderSetupDialog(state));
  });
}

export function renderInventory(state) {
  const today = todayISO();
  const toolbar = renderTemplate("inventory-toolbar", (root) => {
    setText(root, ".inventory-count strong", state.categories.length);
  });
  const tabs = workspaceTabs("inventory", [
    { id: "stock", label: "Current stock", content: stockTable(state, today) },
    {
      id: "history",
      label: `History · ${state.ledger.length}`,
      content: historyTable(state),
    },
  ]);
  return toolbar + tabs + inventoryDialogs(state, today);
}
