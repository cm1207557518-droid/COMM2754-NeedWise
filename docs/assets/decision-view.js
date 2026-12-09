import { money } from "./engine.js?v=0.4.18";
import { escapeHtml, formatNumber } from "./ui.js?v=0.4.18";

export function renderTaskComparison(preview, unit = "units") {
  if (!preview) return "";
  const before = preview.before;
  const after = preview.after;
  const rows = [
    ["This purchase", money(before.cost), money(after.cost)],
    ["Whole plan", money(before.totalCost), money(after.totalCost)],
    [
      "Demand covered",
      `${Math.round(before.coverage * 100)}%`,
      `${Math.round(after.coverage * 100)}%`,
    ],
    [
      "Extra stock",
      `${formatNumber(before.extra)} ${escapeHtml(unit)}`,
      `${formatNumber(after.extra)} ${escapeHtml(unit)}`,
    ],
    [
      "Days with a possible shortfall",
      before.daysSupplyGap,
      after.daysSupplyGap,
    ],
  ];
  return /* HTML */ `<section class="decision-preview" aria-live="polite">
    <h3>See what your change does</h3>
    <div class="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Result</th>
            <th>Current plan</th>
            <th>Your change</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              ([label, left, right]) =>
                `<tr><th>${label}</th><td>${left}</td><td>${right}</td></tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>
    ${preview.issue
      ? `<p class="notice note-warn">${escapeHtml(preview.issue)}</p>`
      : ""}
    <p class="field-hint">
      Shortfalls are predictions within this planning period, including days
      with a partial shortage. No stock or budget changes until you save.
    </p>
  </section>`;
}

export function renderWeeklyComparison(before, after) {
  return /* HTML */ `<p class="weekly-preview" aria-live="polite">
    This shop:
    <strong
      >${money(before.summary.thisShopCost)} →
      ${money(after.summary.thisShopCost)}</strong
    >
    · Essentials to check:
    <strong>${before.urgent.length} → ${after.urgent.length}</strong>. Save to
    use this date and budget.
  </p>`;
}
