import { money, predict, todayISO, addDays } from "./engine.js?v=0.3.1";
import { weeklyDecisions } from "./planning.js?v=0.3.1";
import {
  categoryImage,
  escapeHtml,
  field,
  formatNumber,
  metricCard,
} from "./ui.js?v=0.3.1";

function weeklyItem(item) {
  const { category, forecast, choice, task } = item;
  return /* HTML */ `<article class="weekly-item ${item.group}">
    <div class="weekly-item-art product-art ${escapeHtml(category.id)}">
      ${categoryImage(category)}
    </div>
    <div class="weekly-item-copy">
      <div class="split">
        <h3>${escapeHtml(category.name)}</h3>
        <span class="pill ${item.group === "urgent" ? "warn" : ""}"
          >${item.needsEstimate
            ? "Needs an estimate"
            : task?.status === "cancelled"
              ? "Skipped by you"
              : item.group === "urgent"
                ? "Refill this shop"
                : item.group === "enough"
                  ? "Skip for now"
                  : "Can wait"}</span
        >
      </div>
      <p>${escapeHtml(item.reason)}</p>
      <div class="weekly-item-facts">
        <span
          >Estimated ${formatNumber(forecast.estimatedStock)}
          ${escapeHtml(category.unit)}</span
        ><span
          >${Number.isFinite(forecast.days)
            ? "About " + formatNumber(forecast.days) + " days left"
            : "No depletion predicted"}</span
        ><span>${escapeHtml(forecast.confidence)}</span>
      </div>
      ${choice.product
        ? `<p class="weekly-choice"><strong>${choice.count} × ${escapeHtml(choice.product.name)}</strong><span>${money(choice.cost)}</span></p>`
        : ""}
      ${item.impact.daysSupplyGap && item.group !== "enough"
        ? `<p class="warning-text">Possible stock shortfall on ${item.impact.daysSupplyGap} day(s) in the planning period. ${task?.issue ? escapeHtml(task.issue) : "Review the date, quantity or actual stock."}</p>`
        : ""}
      <div class="actions">
        <button
          class="secondary"
          data-quick-stock="${escapeHtml(category.id)}"
          data-quick-kind="recount"
        >
          Update remaining
        </button>
        ${task && task.status !== "cancelled"
          ? `<button class="${item.group === "urgent" ? "primary" : "secondary"}" data-edit-task="${escapeHtml(task.id)}">${item.group === "urgent" ? "Review this purchase" : "Try another plan"}</button>`
          : task?.status === "cancelled"
            ? `<button class="secondary" data-restore-task="${escapeHtml(task.id)}">Restore suggestion</button>`
            : item.needsEstimate
              ? `<button class="primary" data-edit="${escapeHtml(category.id)}">Set usage estimate</button>`
              : `<button class="text-button" data-calendar-item="${escapeHtml(category.id)}" data-calendar-date="${item.recheckDate}">See the outlook</button>`}
      </div>
    </div>
  </article>`;
}

function weeklyGroup(title, description, items, kind, emptyMessage) {
  return /* HTML */ `<section class="weekly-group ${kind}">
    <div class="section-heading">
      <div>
        <div class="eyebrow">${description}</div>
        <h2>
          ${title} <span class="weekly-group-count">${items.length}</span>
        </h2>
      </div>
    </div>
    <div class="weekly-group-list">
      ${items.map(weeklyItem).join("") ||
      `<div class="panel weekly-empty">${emptyMessage}</div>`}
    </div>
  </section>`;
}

export function renderWeeklyOverview(state) {
  const decisions = weeklyDecisions(state);
  const summary = decisions.summary;
  return /* HTML */ `<section class="welcome-banner weekly-welcome">
      <div class="welcome-copy">
        <div class="eyebrow">YOUR NEXT SHOP, MADE SIMPLE</div>
        <h1>A small list.<br />A clearer week.</h1>
        <p>Know what to refill, what can wait, and what is already enough.</p>
        <div class="actions">
          <button class="secondary" data-go="assistant">
            Ask your assistant
          </button>
          <button class="primary" data-go="shopping">
            Review shopping plan</button
          ><button class="secondary" data-setup-household>
            ${state.setupCompleted
              ? "Update my household"
              : "Set up my cupboard"}
          </button>
        </div>
      </div>
      <div class="welcome-art">
        <img
          src="./images/household-hero.png"
          alt="An illustrated shopping basket with household essentials"
          width="640"
          height="440"
        />
      </div>
    </section>
    ${state.setupCompleted
      ? ""
      : `<div class="setup-prompt"><div><strong>Make this your household.</strong><p>Start with a few essentials and a rough remaining amount. The sample stock is only a starting point.</p></div><button class="primary" data-setup-household>Start with 3 essentials</button></div>`}
    <section class="panel weekly-shop-panel">
      <form id="weeklyPlanForm">
        <div>
          <h2>When is your next shop?</h2>
          <p class="muted">
            A quick date and budget check keeps the list relevant.
          </p>
        </div>
        ${field(
          "Next shopping date",
          "nextShoppingDate",
          summary.nextShoppingDate,
          `type="date" min="${todayISO()}" max="${addDays(todayISO(), 90)}" required`,
        )}${field(
          "Remaining planning budget (£)",
          "budget",
          state.prefs.budget / 100,
          'type="number" min="0" max="200" step="0.01" required',
        )}<button class="primary" type="submit">Update this week</button>
      </form>
      <p class="field-hint">
        Your monthly limit still applies. A refill may be suggested before this
        date if stock is likely to run low sooner.
      </p>
    </section>
    <div class="cards">
      ${metricCard(
        "By the next shop",
        money(summary.thisShopCost),
        "Suggested purchases dated on or before " + summary.nextShoppingDate,
      )}${metricCard(
        "Can skip this time",
        String(summary.skipCount),
        "Essentials already covered for the planning period",
      )}${metricCard(
        "Available to plan",
        money(summary.budget),
        "The lower of your monthly allowance and planning budget",
      )}
    </div>
    ${!state.categories.length
      ? `<div class="panel empty-state"><h2>Let’s start with a few things you use.</h2><p>Choose essentials and a rough remaining amount to create your first weekly list.</p><button class="primary" data-setup-household>Set up my cupboard</button></div>`
      : ""}
    ${weeklyGroup(
      "Refill before or at this shop",
      "WHAT NEEDS YOUR ATTENTION",
      decisions.urgent,
      "urgent",
      "No essentials need a refill before the next regular visit.",
    )}
    ${weeklyGroup(
      "Can wait until a later visit",
      "A LITTLE ROOM TO WAIT",
      decisions.upcoming,
      "upcoming",
      "No later refills are needed in the current planning period.",
    )}
    ${weeklyGroup(
      "Already enough",
      "A GOOD REASON TO SKIP",
      decisions.enough,
      "enough",
      "Update your real stock to find out what you can safely leave off the list.",
    )}
    <div class="weekly-bottom-actions">
      <button class="secondary" data-go="calendar">
        Open consumption calendar</button
      ><button class="secondary" data-go="lookup">
        Scan a product or receipt</button
      ><button class="text-button" data-go="settings">
        Travel, visitors & preferences
      </button>
    </div>
    <details class="panel weekly-details">
      <summary>All stock estimates & recorded activity</summary>
      <div class="stock-grid">
        ${state.categories
          .map((category) => {
            const forecast = predict(category, state.prefs);
            return `<article class="stock-card"><div class="product-art ${escapeHtml(category.id)}">${categoryImage(category)}</div><h3>${escapeHtml(category.name)}</h3><p class="stock-amount">${formatNumber(forecast.estimatedStock)} <span>${escapeHtml(category.unit)}</span></p><p class="muted">${escapeHtml(forecast.confidence)}</p><button class="text-button" data-edit="${escapeHtml(category.id)}">Update</button></article>`;
          })
          .join("")}
      </div>
      ${state.events
        .slice(0, 5)
        .map(
          (event) =>
            `<div class="line"><span>${escapeHtml(event.message)}</span><small>${escapeHtml(event.date)}</small></div>`,
        )
        .join("")}
    </details>`;
}
