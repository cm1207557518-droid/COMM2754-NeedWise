import { renderTemplate, setText, setContent } from "./dom.js";
import { money } from "../engine.js";
import { formatNumber } from "./ui.js";

function comparisonRow(label, before, after) {
  return renderTemplate("comparison-row", (row) => {
    setText(row, "th", label);
    setText(row, ".before", before);
    setText(row, ".after", after);
  });
}

export function renderTaskComparison(preview, unit = "units") {
  if (!preview) return "";
  const { before, after } = preview;

  let rows = comparisonRow("This purchase", money(before.cost), money(after.cost));
  // 只改一件商品的日期时，不能把它的单价当成整张清单的总价。
  if (!preview.singlePurchase) {
    const label = preview.estimatedReservations ? "Whole plan (estimate)" : "Whole plan";
    rows += comparisonRow(label, money(before.totalCost), money(after.totalCost));
  }
  rows += comparisonRow(
    "Extra stock",
    formatNumber(before.extra) + " " + unit,
    formatNumber(after.extra) + " " + unit,
  );
  rows += comparisonRow("Possible shortage (days)", before.daysSupplyGap, after.daysSupplyGap);

  return renderTemplate("task-comparison", (root) => {
    setContent(root, "tbody", rows);
    const warning = root.querySelector(".notice");
    if (preview.issue) warning.textContent = preview.issue;
    else warning.remove();
  });
}

export function renderWeeklyComparison(before, after) {
  return renderTemplate("weekly-comparison", (root) => {
    setText(root, ".old-cost", money(before.summary.thisShopCost));
    setText(root, ".new-cost", money(after.summary.thisShopCost));
    setText(root, ".old-count", before.urgent.length);
    setText(root, ".new-count", after.urgent.length);
  });
}
