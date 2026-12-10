import { addDays, money, todayISO } from "./engine.js?v=0.4.31";
import {
  availableBudget,
  catalogue,
  currentPlan,
  nextShoppingDate,
  taskList,
  taskPurchase,
} from "./household.js?v=0.4.31";
import { missionSummary, previewMissionPlan } from "./mission.js?v=0.4.31";
import { weeklyDecisions } from "./planning.js?v=0.4.31";
import { workspaceTabs, workspacePager } from "./workspace-view.js?v=0.4.31";
import { categoryImage, escapeHtml, field, formatNumber, modeOptions } from "./ui.js?v=0.4.31";

// Planning, purchases and results share one mission and one Shop workspace.
const planStages = [
  ["date", "When are you shopping?"],
  ["checks", "Check what is left"],
  ["review", "Review & shop"],
];

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function shopDateLabel(value) {
  const [year, month, day] = String(value).split("-");
  const monthName = monthNames[Number(month) - 1];
  if (!year || !monthName || !day) return value;
  return `${Number(day)} ${monthName} ${year}`;
}

function progress(summary, selected) {
  const started = summary.stage !== "idle";
  const completed = summary.stage === "completed";
  const statuses = {
    date: [started, started ? "Date & budget saved" : "Choose a date & budget"],
    checks: [
      started && !summary.checks.length,
      !started
        ? "Start this shop first"
        : summary.checks.length
          ? `${summary.checks.length} still to check`
          : "Stock checks complete",
    ],
    review: [
      completed,
      completed
        ? "Shop completed"
        : summary.stage === "shopping"
          ? summary.pendingCount
            ? `${summary.pendingCount} still to record`
            : "Ready to finish"
        : summary.checks.length
          ? "Finish stock checks first"
          : summary.stage === "ready"
            ? summary.planChanged
              ? "Review changes"
              : "Ready to review"
            : started ? "Build your list next" : "Start this shop first",
    ],
  };
  return /* HTML */ `<div class="mission-plan-track">
    <span class="mission-plan-track-label">ON THIS PAGE</span>
    <div
      class="mission-progress"
      role="tablist"
      aria-label="Shop planning tabs"
    >
      ${planStages
        .map(([value, label], index) => {
          const [done, status] = statuses[value];
          return /* HTML */ `<button
            type="button"
            id="missionTab-${value}"
            class="mission-stage ${done ? "done" : ""}"
            role="tab"
            data-mission-tab="${value}"
            aria-controls="missionPanel-${value}"
            aria-selected="${value === selected}"
            tabindex="${value === selected ? 0 : -1}"
          >
            <span class="mission-step-number" aria-hidden="true"
              >${done ? "✓" : index + 1}</span
            ><span class="mission-tab-copy"><span>${label}</span>
              <small>${status}</small></span>
          </button>`;
        })
        .join("")}
    </div>
  </div>`;
}

function startForm(state, completed = false) {
  return /* HTML */ `<section
    class="panel mission-start-panel"
    aria-labelledby="missionStartTitle"
  >
    <h2 id="missionStartTitle" tabindex="-1">
      ${completed ? "Get the next shop ready" : "When are you shopping?"}
    </h2>
    <form id="missionForm" class="mission-start-form">
      ${field(
        "Shopping date",
        "shoppingDate",
        nextShoppingDate(state),
        `type="date" min="${todayISO()}" max="${addDays(todayISO(), 90)}" required`,
      )}
      ${field(
        "Remaining shopping budget (£)",
        "budget",
        state.prefs.budget / 100,
        'type="number" min="0" max="200" step="0.01" required',
      )}
      <label>Recommendation priority<select name="mode">${modeOptions(state.prefs.mode)}</select></label>
      <button class="primary" type="submit">
        ${completed ? "Start the next shop" : "Start this shop"}
      </button>
    </form>
    <p class="field-hint">Your monthly budget limit still applies.</p>
  </section>`;
}

function datePanel(state, summary) {
  if (summary.stage === "shopping") {
    return /* HTML */ `<section
      class="panel mission-start-panel mission-date-panel"
      aria-labelledby="missionDateTitle"
    >
      <h2 id="missionDateTitle">Shopping date for this shop</h2>
      <dl class="mission-setup-facts">
        <div>
          <dt>Confirmed shopping date</dt>
          <dd>${escapeHtml(shopDateLabel(summary.mission.shoppingDate))}</dd>
        </div>
        <div>
          <dt>Remaining household budget</dt>
          <dd>${money(availableBudget(state))}</dd>
        </div>
      </dl>
      <p class="field-hint">Finish this shop before changing its date or budget.</p>
      <div class="actions">
        <button class="primary" type="button" data-mission-tab="review">
          Continue this shop
        </button>
      </div>
    </section>`;
  }
  return /* HTML */ `<section
    class="panel mission-start-panel mission-date-panel"
    aria-labelledby="missionDateTitle"
  >
    <h2 id="missionDateTitle">When are you shopping?</h2>
    <form id="weeklyPlanForm" class="mission-start-form">
      ${field(
        "Shopping date",
        "nextShoppingDate",
        nextShoppingDate(state),
        `type="date" min="${todayISO()}" max="${addDays(todayISO(), 90)}" required`,
      )}
      ${field(
        "Remaining shopping budget (£)",
        "budget",
        state.prefs.budget / 100,
        'type="number" min="0" max="200" step="0.01" required',
      )}
      <label>Recommendation priority<select name="mode">${modeOptions(state.prefs.mode)}</select></label>
      <button class="primary" type="submit">Update this shop</button>
    </form>
    ${summary.planChanged
      ? '<p class="field-hint warning-text">The plan changed after this edit. Confirm it in Review the list before shopping.</p>'
      : ""}
    <p class="field-hint">
      Your monthly budget limit still applies.
    </p>
  </section>`;
}

function stockChecks(summary, state) {
  if (!summary.checks.length) {
    return /* HTML */ `<section class="panel mission-next-step">
      <h2 id="missionChecksTitle" tabindex="-1">Stock checks are done.</h2>
      <div class="actions">
        <button class="primary" type="button"
          ${summary.stage === "ready" ? 'data-mission-tab="review"' : 'data-mission-action="prepare"'}>
          ${summary.stage === "ready" ? "Review the list" : "Build my list"}</button
        >
      </div>
    </section>`;
  }
  return /* HTML */ `<section
    class="mission-check-section"
    aria-labelledby="missionChecksTitle"
  >
    <div class="section-heading">
      <div>
        <h2 id="missionChecksTitle" tabindex="-1">
          Check your stock
        </h2>
        <p class="muted">
          ${summary.checks.length} ${summary.checks.length === 1 ? "amount" : "amounts"} left to check.
        </p>
      </div>
    </div>
    <div class="mission-check-list" data-paged-list="mission-checks" data-page-size="3" data-mobile-size="1">
      ${summary.checks
        .map((item) => {
          const category = state.categories.find(
            (entry) => entry.id === item.categoryId,
          );
          return /* HTML */ `<article class="panel mission-check-card" data-page-item>
            <div class="product-art">${categoryImage(category)}</div>
            <div>
              <h3>${escapeHtml(item.name)}</h3>
              <p>${escapeHtml(item.reason)}</p>
              <p class="field-hint">
                Last recorded: ${formatNumber(item.stock)}
                ${escapeHtml(item.unit)} ·
                ${escapeHtml(item.stockDate)}${Number.isFinite(item.daysLeft)
                  ? ` · about ${formatNumber(item.daysLeft)} days left`
                  : ""}
              </p>
              <div class="actions">
                ${item.needsUsage
                  ? `<button class="primary" type="button" data-edit="${escapeHtml(item.categoryId)}">Set a usage estimate</button>`
                  : `<button class="primary" type="button" data-mission-check-stock="${escapeHtml(item.categoryId)}">Check actual amount</button>`}${item.needsUsage
                  ? '<p class="field-hint">Add a daily-use estimate before accepting this check.</p>'
                  : `<button class="secondary" type="button" data-mission-confirm="${escapeHtml(item.categoryId)}">Use current estimate</button>`}
              </div>
            </div>
          </article>`;
        })
        .join("")}
    </div>
    ${workspacePager("mission-checks", "Stock check pagination")}
    <div class="mission-plan-next">
      <button
        class="primary"
        type="button"
        data-mission-action="prepare"
        data-unavailable
        aria-disabled="true"
      >
        Build my list
      </button>
    </div>
  </section>`;
}

function previewItems(summary, state = null) {
  if (!summary.items.length) {
    return '<p class="mission-empty">No purchase is needed for this shopping visit under the current estimates.</p>';
  }
  const plan = state ? currentPlan(state) : [];
  const tasks = state ? taskList(state) : [];
  return /* HTML */ `<ul class="mission-preview-list" data-paged-list="mission-preview" data-page-size="6" data-mobile-size="1">
    ${summary.items
      .map(
        (item) => {
          const task = tasks.find((entry) => entry.id === item.taskId);
          const forecast = plan.find((entry) => entry.forecast.category.id === item.categoryId)?.forecast;
          return /* HTML */ `<li data-page-item>
            <div class="product-art mission-preview-art">${categoryImage({ id: item.categoryId, name: item.name })}</div>
            <span
              ><strong>${escapeHtml(item.name)}</strong
              ><small
                >${item.count} × ${escapeHtml(item.productName)} ·
                ${formatNumber(item.pack)} ${escapeHtml(item.unit)} per pack</small
              >${forecast ? `<small>${task?.manual ? "Your selection" : "Recommended"} · Forecast gap ${formatNumber(forecast.need)} ${escapeHtml(item.unit)}</small>` : ""}</span
            ><strong>${money(item.cost)}</strong>
            ${state ? `<button class="secondary" type="button" data-mission-edit="${escapeHtml(item.taskId)}"
              ${task ? "" : "disabled data-unavailable"}>Compare / change</button>` : ""}
          </li>`;
        },
      )
      .join("")}
  </ul>${workspacePager("mission-preview", "Shopping preview pagination")}`;
}

function reviewPreview(state, summary) {
  if (!summary.planChanged || summary.checks.length) {
    return { items: summary.items, error: "" };
  }
  try {
    return { items: previewMissionPlan(state), error: "" };
  } catch (cause) {
    return {
      items: [],
      error: cause instanceof Error
        ? cause.message
        : "The updated list could not be prepared. Review your shopping plan.",
    };
  }
}

function reviewPreviewMarkup(preview, changed, state = null) {
  if (preview.error) {
    return `<p class="warning-text" role="alert">${escapeHtml(preview.error)} The updated list has not been confirmed.</p>`;
  }
  return `${changed ? '<p class="field-hint">Updated list to confirm</p>' : ""}${previewItems(preview, state)}${changed
    ? `<p class="field-hint"><strong>Updated list total: ${money(preview.items.reduce((sum, item) => sum + item.cost, 0))}</strong></p>`
    : ""}`;
}

function readyPanel(state, summary) {
  const needsChecks = summary.checks.length > 0;
  const changed = summary.planChanged;
  const preview = reviewPreview(state, summary);
  return /* HTML */ `<section class="panel mission-next-step">
    <span class="pill ${changed || needsChecks ? "warn" : ""}"
      >${changed || needsChecks ? "Review needed" : "Your list is ready"}</span
    >
    <h2>
      ${changed
        ? "Review your changes"
        : "Your shopping list"}
    </h2>
    <p>
      ${needsChecks
        ? "Some stock information changed. Finish Check what is left before starting."
        : changed
          ? "Confirm this updated list before starting."
          : ""}
    </p>
    ${reviewPreviewMarkup(preview, changed && !needsChecks, needsChecks ? null : state)}
    <div class="actions">
      ${needsChecks
        ? '<button class="primary" type="button" data-mission-checks>Finish stock checks</button>'
        : preview.error
          ? '<button class="primary" type="button" data-go="inventory">Review household stock</button>'
        : changed
          ? '<button class="primary" type="button" data-mission-action="prepare">Confirm the updated list</button>'
          : summary.items.length
            ? '<button class="primary" type="button" data-mission-action="shop">Start shopping</button>'
            : '<button class="primary" type="button" data-mission-action="finish-empty">Finish without buying</button>'}
    </div>
  </section>`;
}

function outcomeLabel(item) {
  if (item.status === "purchased") return "Recorded purchase";
  if (item.status === "unavailable") return "Not bought";
  return "Still to buy";
}

function outcomeActions(item, task, selectionIssue = "") {
  if (item.status === "purchased") {
    return '<span class="field-hint">Stock and budget updated</span>';
  }
  if (item.status === "unavailable") {
    return `<button class="text-button" type="button" data-mission-available="${escapeHtml(item.categoryId)}">Put back on my list</button>`;
  }
  const canRecord =
    item.status === "pending" && Boolean(item.taskId) && !selectionIssue;
  return /* HTML */ `<div class="actions">
    <button
      class="primary"
      type="button"
      data-complete-task="${escapeHtml(item.taskId)}"
      data-purchase-source="mission"
      ${canRecord ? "" : "disabled data-unavailable"}
    >
      Record purchased
    </button>
    ${task
      ? `<button class="secondary" type="button" data-mission-edit="${escapeHtml(item.taskId)}">Compare / change</button>`
      : ""}
    <button
      class="text-button"
      type="button"
      data-mission-unavailable="${escapeHtml(item.categoryId)}"
    >
      Not bought
    </button>
  </div>`;
}

function resultTable(summary, controls = false, state = null) {
  const tasks = controls ? taskList(state) : [];
  const products = controls ? catalogue(state) : [];
  return /* HTML */ `<div class="mission-table-wrap">
    <table class="mission-review-table">
      <caption class="sr-only">
        Planned items and recorded shopping outcomes
      </caption>
      <thead>
        <tr>
          <th scope="col">Essential &amp; plan</th>
          <th scope="col">Result</th>
          <th scope="col">Actual spend</th>
          ${controls ? '<th scope="col">Next step</th>' : ""}
        </tr>
      </thead>
      <tbody data-paged-list="${controls ? "mission-purchases" : "mission-review"}" data-page-size="6" data-mobile-size="1">
        ${summary.items
          .map((item) => {
            const task = tasks.find((entry) => entry.id === item.taskId);
            const savedSelection =
              controls && item.status === "pending" &&
              task?.missionSelection?.missionId === state.mission.id;
            let selection = null;
            let selectionIssue = "";
            if (controls && item.status === "pending") {
              try {
                selection = taskPurchase(state, item.taskId, todayISO(), "mission");
              } catch (cause) {
                selectionIssue = cause.message;
              }
            }
            const product = controls && item.status === "pending"
              ? selection && { name: selection.productName }
              : products.find((entry) => entry.id === task?.productId);
            const currentTask = selection?.task ?? task;
            const changed =
              currentTask &&
              (currentTask.productId !== item.productId ||
                currentTask.count !== item.count ||
                currentTask.date !== item.date ||
                (selection &&
                  (selection.cost !== item.cost ||
                    selection.pack !== item.pack ||
                    selection.productName !== item.productName)));
            return /* HTML */ `<tr data-page-item>
              <th scope="row">
                <div class="mission-item-name">
                  <span class="product-art"
                    >${categoryImage({ id: item.categoryId })}</span
                  ><span
                    >${escapeHtml(item.name)}<small
                      >Original plan: ${item.count} ×
                      ${escapeHtml(item.productName)} ·
                      ${money(item.cost)}</small
                    >${controls &&
                    changed &&
                    item.status === "pending" &&
                    product
                      ? `<small class="mission-current-choice">Current selection: ${currentTask.count} × ${escapeHtml(product.name)} · ${money(selection.cost)} on ${escapeHtml(currentTask.date)}</small>`
                      : ""}${controls && (selectionIssue || (!savedSelection && task?.issue))
                      ? `<small class="warning-text">${escapeHtml(selectionIssue || task.issue)}</small>`
                      : ""}</span
                  >
                </div>
              </th>
              <td data-label="Result">
                <span
                  class="pill ${item.status === "unavailable"
                    ? "warn"
                    : item.status === "pending"
                      ? "neutral"
                      : ""}"
                  >${outcomeLabel(item)}</span
                >${item.actualQuantity > 0
                  ? `<small>${formatNumber(item.actualQuantity)} ${escapeHtml(item.unit)} recorded</small>`
                  : ""}
              </td>
              <td data-label="Actual spend">
                ${item.status === "purchased" ? money(item.actualCost) : "—"}
              </td>
              ${controls
                ? `<td data-label="Next step">${outcomeActions(item, task, selectionIssue)}</td>`
                : ""}
            </tr>`;
          })
          .join("")}
      </tbody>
    </table>
    ${workspacePager(controls ? "mission-purchases" : "mission-review", "Shopping list pagination")}
  </div>`;
}

function completedPanel(summary) {
  return /* HTML */ `<section
    class="panel mission-summary"
    aria-labelledby="missionSummaryTitle"
  >
    <span class="pill">Shop completed</span>
    <h2 id="missionSummaryTitle">Shopping summary</h2>
    <div class="cards">
      <section class="card">
        <div class="label">Planned basket</div>
        <div class="value">${money(summary.plannedCost)}</div>
      </section>
      <section class="card">
        <div class="label">Recorded spend</div>
        <div class="value">${money(summary.actualCost)}</div>
      </section>
      <section class="card">
        <div class="label">Not bought</div>
        <div class="value">${summary.unavailableCount}</div>
      </section>
    </div>
    ${summary.items.length
      ? resultTable(summary)
      : "<p>No outstanding items were on the confirmed list.</p>"}
    <p class="field-hint">Recorded spend includes extra receipt items.</p>
    <div class="actions">
      <button class="primary" type="button" data-mission-tab="date">Plan next shop</button>
      <button class="secondary" type="button" data-go="inventory">
        See updated stock</button
      >
    </div>
  </section>`;
}

function shoppingPanel(summary, full = false, state = null) {
  return /* HTML */ `<section
    class="panel mission-shopping-panel"
    aria-labelledby="missionShoppingTitle"
  >
    <span class="pill">Shop in progress</span>
    <div class="section-heading">
      <div>
        <h2 id="missionShoppingTitle">
          ${summary.purchasedCount} recorded · ${summary.pendingCount} still to
          check
        </h2>
      </div>
      <strong class="mission-actual-total"
        >${money(summary.actualCost)} recorded</strong
      >
    </div>
    ${full ? resultTable(summary, true, state) : ""}
    <div class="actions">
      ${summary.canFinish
        ? '<button class="primary" type="button" data-mission-action="finish">Finish this shop</button>'
        : !full
          ? '<button class="primary" type="button" data-go="shopping">Continue my shopping list</button>'
          : ""}
    </div>
  </section>`;
}

function householdSnapshot(state) {
  const decisions = weeklyDecisions(state);
  return /* HTML */ `<section class="mission-household-snapshot">
    <h3>A quick look at home</h3>
    <div class="mission-snapshot-counts">
      <span><strong>${decisions.urgent.length}</strong> need attention</span
      ><span><strong>${decisions.upcoming.length}</strong> can wait</span
      ><span><strong>${decisions.enough.length}</strong> already enough</span>
    </div>
    <button class="text-button" type="button" data-go="inventory">
      Open household stock
    </button>
  </section>`;
}

function householdContext(state, summary, overview = "") {
  return /* HTML */ `<details class="workspace-context" data-workspace-detail>
    <summary>Household details &amp; setup</summary>
    ${overview}
    ${!state.setupCompleted
      ? `<p class="field-hint">You are using example stock. Try it first, or enter three essentials from your own home.</p><button class="secondary" type="button" data-setup-household>Set up my cupboard</button>`
      : ""}
    ${householdSnapshot(state)}
    ${summary.mission?.note
      ? `<p class="field-hint">Your note: ${escapeHtml(summary.mission.note)}</p>`
      : ""}
  </details>`;
}

function checksPanel(state, summary) {
  if (summary.stage === "idle") {
    return /* HTML */ `<section class="panel mission-next-step">
      <h2>Choose your shopping date first.</h2>
      <p>Save the date and budget in the first tab to start this shop's stock checks.</p>
      <button class="primary" type="button" data-mission-tab="date">
        Choose date &amp; budget
      </button>
    </section>`;
  }
  if (["checking", "ready"].includes(summary.stage)) {
    return stockChecks(summary, state);
  }
  return /* HTML */ `<section class="panel mission-next-step">
    <h2>Stock checks are complete for this shop.</h2>
    <p>These are the amounts accepted before the list was confirmed. Purchases recorded later update household stock separately.</p>
    <ul class="mission-preview-list">
      ${summary.mission.checks.map((check) => {
        const category = state.categories.find((item) => item.id === check.categoryId);
        return `<li><span><strong>${escapeHtml(category?.name ?? check.categoryId)}</strong><small>Checked on ${escapeHtml(check.stockDate)}</small></span><strong>${formatNumber(check.stock)} ${escapeHtml(category?.unit ?? "")}</strong></li>`;
      }).join("")}
    </ul>
    ${summary.mission.checks.length ? "" : '<p class="field-hint">No stock checks were needed for this shop.</p>'}
    <button class="primary" type="button" data-mission-tab="review">
      ${summary.stage === "completed" ? "See this shop's result" : "Continue this shop"}
    </button>
  </section>`;
}

function reviewPanel(state, summary) {
  if (summary.stage === "idle") {
    return /* HTML */ `<section class="panel mission-next-step">
      <h2>Start this shop before building a list.</h2>
      <p>Choose a date and budget, then finish the stock checks. Opening this tab does not save or start a shop.</p>
      <button class="primary" type="button" data-mission-tab="date">
        Choose date &amp; budget
      </button>
    </section>`;
  }
  if (summary.stage === "checking") {
    return /* HTML */ `<section class="panel mission-next-step">
      <h2>${summary.checks.length ? "Finish the stock checks first." : "Your stock checks are done. Build your list."}</h2>
      <p>${summary.checks.length
        ? `${summary.checks.length} ${summary.checks.length === 1 ? "amount still needs" : "amounts still need"} checking. Accept them in Check what is left before saving this shop's list.`
        : "Build the list to review the products, quantities and cost for this visit."}</p>
      <button class="primary" type="button"
        ${summary.checks.length ? 'data-mission-tab="checks"' : 'data-mission-action="prepare"'}>
        ${summary.checks.length ? "Finish stock checks" : "Build my list"}
      </button>
    </section>`;
  }
  if (summary.stage === "ready") return readyPanel(state, summary);
  if (summary.stage === "shopping") return shoppingPanel(summary, true, state);
  return completedPanel(summary);
}

function homeMissionStatus(summary) {
  if (summary.stage === "idle") {
    return "No shop started yet. Choose a shopping date and budget to begin.";
  }
  if (summary.stage === "checking" || summary.checks.length) {
    return summary.checks.length
      ? `${summary.checks.length} stock ${summary.checks.length === 1 ? "amount needs" : "amounts need"} checking before you save this shop’s list.`
      : "Your stock check is ready. Build the list for this shopping visit.";
  }
  if (summary.stage === "ready") {
    return summary.planChanged
      ? "Your plan changed. Review and confirm the updated list before shopping."
      : "Your list is ready. Review the products before recording any purchases.";
  }
  if (summary.stage === "shopping") {
    return `${summary.purchasedCount} purchases recorded; ${summary.pendingCount} items still need a result.`;
  }
  return `Your last shop is complete, with ${money(summary.actualCost)} recorded.`;
}

function homeNextRoute(summary) {
  return "shopping";
}

function manualPath(summary) {
  const steps = [
    [
      "settings",
      "Household preferences",
      "Set your budget and household preferences.",
    ],
    [
      "inventory",
      "Check your stock",
      "Update what is left at home before you buy.",
    ],
    [
      "shopping",
      "Shop",
      "Plan, compare and record purchases in one place.",
    ],
  ];
  const nextRoute = homeNextRoute(summary);
  return /* HTML */ `<ol
    class="shopping-path"
    aria-label="Manual shopping steps"
  >
    ${steps
      .map(([route, title, description], index) => {
        const next = route === nextRoute;
        return /* HTML */ `<li
          class="shopping-path-step ${next ? "current" : ""}"
        >
          <button
            type="button"
            data-go="${route}"
            ${next ? 'aria-current="step"' : ""}
          >
            <span class="shopping-path-number" aria-hidden="true"
              >${index + 1}</span
            >
            <span class="shopping-path-copy"
              ><strong>${title}</strong><span>${description}</span></span
            >
            ${next ? '<span class="shopping-path-next">Next step</span>' : ""}
          </button>
        </li>`;
      })
      .join("")}
  </ol>`;
}

export function renderMissionHome(state, assistantSupport = "") {
  const summary = missionSummary(state);
  const nextRoute = homeNextRoute(summary);
  return /* HTML */ `<section class="workspace-intro">
      <div>
        <h1>Let’s plan this shop together.</h1>
        <p>Ask the assistant, or use your household setup below.</p>
        <button class="text-button" type="button" data-manual-start>
          Set it up myself ↓
        </button>
      </div>
      <img
        src="./images/household-hero.png"
        alt="An illustrated basket of household essentials"
        width="640"
        height="440"
      />
    </section>
    ${workspaceTabs("home", [{ id: "assistant", label: "Shopping assistant", content: `
    <section
      id="workspaceAssistant"
      class="workspace-assistant-panel"
      role="region"
      tabindex="-1"
      aria-label="Shopping assistant"
    >
      ${assistantSupport}
    </section>` }, { id: "manual", label: "Setup & progress", content: `
    <section
      id="workspaceTask"
      class="manual-shopping-panel"
      role="region"
      tabindex="-1"
      aria-labelledby="manualShoppingTitle"
    >
      <div class="manual-shopping-heading path-heading">
        <span class="pill path-label">PATH 2 · MANUAL SETUP</span>
        <h2 id="manualShoppingTitle">Prefer to set it up yourself?</h2>
        <p>Follow these steps. The highlighted step is where to go next.</p>
      </div>
      ${manualPath(summary)}
      <div class="manual-shop-status">
        <p><strong>This shop:</strong> ${homeMissionStatus(summary)}</p>
        <button class="primary" type="button" data-go="${nextRoute}">
          ${summary.stage === "idle"
            ? "Plan this shop"
            : summary.stage === "completed"
              ? "Review last shop"
              : "Continue this shop"}
        </button>
      </div>
      ${householdContext(state, summary)}
    </section>` }])}`;
}

export function renderMissionSetup(state) {
  const summary = missionSummary(state);
  const active = summary.stage !== "idle" && summary.stage !== "completed";
  const idle = summary.stage === "idle";
  const selected = idle ? "date" : summary.stage === "checking" ? "checks" : "review";
  const panels = {
    date: `<div class="mission-setup-layout"><div class="mission-setup-main">${active ? datePanel(state, summary) : startForm(state, !idle)}</div></div>`,
    checks: checksPanel(state, summary),
    review: reviewPanel(state, summary),
  };
  return /* HTML */ `<section
    class="mission-setup-page"
    aria-labelledby="crumb"
  >
    <div
      class="panel mission-setup-card"
    >
      <div class="shop-tools actions">
        <button class="secondary" type="button" data-open-capture="barcode">Scan product</button>
        <button class="secondary" type="button" data-open-capture="receipt">Record receipt</button>
      </div>
      ${progress(summary, selected)}
      <div class="mission-tab-panels">
        ${planStages.map(([value]) => `<div
          id="missionPanel-${value}"
          class="mission-tab-panel"
          role="tabpanel"
          data-mission-panel="${value}"
          aria-labelledby="missionTab-${value}"
          tabindex="0"
          ${value === selected ? "" : "hidden"}
        >${panels[value]}</div>`).join("")}
      </div>
      ${!state.setupCompleted && idle ? '<div class="shop-demo-note"><span>Using example stock</span><button class="text-button" type="button" data-setup-household>Set up my stock</button></div>' : ""}
    </div>
  </section>`;
}

export function renderMissionShopping(state) {
  return reviewPanel(state, missionSummary(state));
}
