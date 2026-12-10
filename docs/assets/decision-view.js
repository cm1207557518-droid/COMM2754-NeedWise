import { replaceContent, renderTemplate, replaceText } from "./dom.js?v=0.4.34";
import { money } from "./engine.js?v=0.4.34";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.34";

export function renderTaskComparison(preview, unit = "units") {
  if (!preview) return "";
  const before = preview.before;
  const after = preview.after;
  const rows = [
    ["This purchase", money(before.cost), money(after.cost)],
    ["Whole plan", money(before.totalCost), money(after.totalCost)],
    [
      "Extra stock",
      `${formatNumber(before.extra)} ${escapeHtml(unit)}`,
      `${formatNumber(after.extra)} ${escapeHtml(unit)}`,
    ],
    ["Possible shortage (days)", before.daysSupplyGap, after.daysSupplyGap],
  ];
  return renderTemplate("decision-task-comparison-decision-preview", (root) => {
    replaceContent(
      root,
      '[data-view="tbody"]',
      rows
        .map(([label, left, right]) =>
          renderTemplate("decision-task-comparison-tr", (root) => {
            replaceText(root, '[data-view="th"]', label);
            replaceText(root, '[data-view="td"]', left);
            replaceText(root, '[data-view="td-2"]', right);
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="decision-preview"]',
      preview.issue
        ? renderTemplate("decision-task-comparison-notice", (root) => {
            replaceText(root, '[data-view="issue"]', preview.issue);
          })
        : "",
    );
  });
}

export function renderWeeklyComparison(before, after) {
  return renderTemplate("decision-weekly-comparison-weekly-preview", (root) => {
    replaceText(
      root,
      '[data-view="strong"]',
      money(before.summary.thisShopCost),
    );
    replaceText(
      root,
      '[data-view="strong-2"]',
      money(after.summary.thisShopCost),
    );
    replaceText(root, '[data-view="length"]', before.urgent.length);
    replaceText(root, '[data-view="length-2"]', after.urgent.length);
  });
}
