import { addDays, money, todayISO } from "./engine.js?v=0.4.12";
import {
  availableBudget,
  catalogue,
  nextShoppingDate,
  taskList,
} from "./household.js?v=0.4.12";
import { missionChecks, missionSummary } from "./mission.js?v=0.4.12";
import { weeklyDecisions } from "./planning.js?v=0.4.12";
import { categoryImage, escapeHtml, field, formatNumber } from "./ui.js?v=0.4.12";

// All three planning steps happen on the Plan this shop page. Recording
// purchases and seeing the result belong to the separate Review & shop page.
const planStages = [
  ["date", "When are you shopping?"],
  ["checks", "Check what is left"],
  ["review", "Review the list"],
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

function progress(summary) {
  let current = null;
  if (summary.checks.length) {
    current = "checks";
  } else if (summary.stage === "checking" || summary.stage === "ready") {
    current = "review";
  }
  const currentIndex = planStages.findIndex(([value]) => value === current);
  return /* HTML */ `<div class="mission-plan-track">
    <span class="mission-plan-track-label">ON THIS PAGE</span>
    <ol
      id="missionTaskRegion"
      class="mission-progress"
      aria-label="Planning steps on this page"
      tabindex="-1"
    >
      ${planStages
        .map(([value, label], index) => {
          const status =
            currentIndex === -1 || index < currentIndex
              ? "done"
              : index === currentIndex
                ? "current"
                : "upcoming";
          return /* HTML */ `<li
            class="mission-stage ${status}"
            ${value === current ? 'aria-current="step"' : ""}
          >
            <span class="mission-step-number" aria-hidden="true"
              >${status === "done" ? "✓" : index + 1}</span
            ><span>${label}</span>
          </li>`;
        })
        .join("")}
    </ol>
    <p class="mission-progress-note">
      All three planning steps happen on this page. Recording purchases and
      seeing the result come after you start shopping.
    </p>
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
    <p class="muted">
      Choose a date and the amount you have left to spend. Your monthly limit
      still applies.
    </p>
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
      <label class="mission-note-field"
        >Anything to remember?
        <span class="field-hint">Optional note, saved with this shop</span
        ><input
          type="text"
          name="note"
          maxlength="300"
          placeholder="For example: check the bathroom cupboard first"
      /></label>
      <button class="primary" type="submit">
        ${completed ? "Start the next shop" : "Start this shop"}
      </button>
    </form>
  </section>`;
}

function datePanel(state, summary) {
  return /* HTML */ `<section
    class="panel mission-start-panel mission-date-panel"
    aria-labelledby="missionDateTitle"
  >
    <div class="eyebrow">STEP 1 OF 3 · WHEN ARE YOU SHOPPING?</div>
    <h2 id="missionDateTitle">When are you shopping?</h2>
    <p class="muted">
      Choose a date and the amount you have left to spend. Change them here and
      the list recalculates.
    </p>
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
      <button class="secondary" type="submit">Update this shop</button>
    </form>
    ${summary.planChanged
      ? '<p class="field-hint warning-text">The plan changed after this edit. Confirm the updated list below before shopping.</p>'
      : ""}
    <p class="field-hint">
      Your monthly limit still applies. Changing this date does not record a
      purchase.
    </p>
  </section>`;
}

function stockChecks(summary, state) {
  if (!summary.checks.length) {
    return /* HTML */ `<section class="panel mission-next-step">
      <span class="eyebrow">STEP 2 COMPLETE · STOCK CHECKS</span>
      <h2 id="missionChecksTitle" tabindex="-1">Stock checks are done.</h2>
      <p>
        Build this shop’s list to see what you are buying, what it costs and
        what is still covered at home.
      </p>
      <div class="actions">
        <button class="primary" type="button" data-mission-action="prepare">
          Build my list</button
        ><button class="secondary" type="button" data-go="inventory">
          Check another essential
        </button>
      </div>
    </section>`;
  }
  return /* HTML */ `<section
    class="mission-check-section"
    aria-labelledby="missionChecksTitle"
  >
    <div class="section-heading">
      <div>
        <div class="eyebrow">STEP 2 OF 3 · CHECK WHAT IS LEFT</div>
        <h2 id="missionChecksTitle" tabindex="-1">
          Check the amounts that matter most.
        </h2>
        <p class="muted">
          ${summary.checks.length}
          ${summary.checks.length === 1 ? "amount needs" : "amounts need"} a
          quick check. You can accept them all on this page.
        </p>
      </div>
    </div>
    <div class="mission-check-list">
      ${summary.checks
        .map((item) => {
          const category = state.categories.find(
            (entry) => entry.id === item.categoryId,
          );
          return /* HTML */ `<article class="panel mission-check-card">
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
      <span class="field-hint"
        >${summary.checks.length}
        ${summary.checks.length === 1 ? "check" : "checks"} left. Accept each
        amount above; this button unlocks when the last check is done.</span
      >
    </div>
    <p class="field-hint">
      Checking stock does not record a purchase. You can change the shopping
      date or budget above at any time.
    </p>
  </section>`;
}

function previewItems(summary) {
  if (!summary.items.length) {
    return '<p class="mission-empty">No purchase is needed for this shopping visit under the current estimates.</p>';
  }
  return /* HTML */ `<ul class="mission-preview-list">
    ${summary.items
      .map(
        (item) =>
          /* HTML */ `<li>
            <span
              ><strong>${escapeHtml(item.name)}</strong
              ><small
                >${item.count} × ${escapeHtml(item.productName)} ·
                ${escapeHtml(item.date)}</small
              ></span
            ><strong>${money(item.cost)}</strong>
          </li>`,
      )
      .join("")}
  </ul>`;
}

function readyPanel(summary) {
  const needsChecks = summary.checks.length > 0;
  const changed = summary.planChanged;
  return /* HTML */ `<section class="panel mission-next-step">
    <span class="eyebrow">STEP 3 OF 3 · REVIEW THE LIST</span>
    <span class="pill ${changed || needsChecks ? "warn" : ""}"
      >${changed || needsChecks ? "Review needed" : "Your list is ready"}</span
    >
    <h2>
      ${changed
        ? "Your plan changed. Check the new list."
        : "A short list for this shopping visit."}
    </h2>
    <p>
      ${needsChecks
        ? "Some stock information changed. Finish the checks below before starting."
        : changed
          ? "A date, quantity or product changed since you prepared this list. Review and save an updated list first."
          : "Review the products and quantities, then start recording the purchases you actually make."}
    </p>
    ${previewItems(summary)}
    <div class="actions">
      ${needsChecks
        ? '<button class="primary" type="button" data-mission-checks>Finish stock checks</button>'
        : changed
          ? '<button class="primary" type="button" data-mission-action="prepare">Confirm the updated list</button>'
          : summary.items.length
            ? '<button class="primary" type="button" data-mission-action="shop">Start shopping</button>'
            : '<button class="primary" type="button" data-mission-action="finish-empty">Finish without buying</button>'}<button
        class="text-button"
        type="button"
        data-go="calendar"
      >
        See the dates
      </button>
    </div>
    <p class="field-hint">
      Next: record what you actually buy on the Review &amp; shop page. Nothing
      is marked as bought until you save it there.
    </p>
  </section>`;
}

function outcomeLabel(item) {
  if (item.status === "purchased") return "Recorded purchase";
  if (item.status === "unavailable") return "Not bought";
  return "Still to buy";
}

function outcomeActions(item, task) {
  if (item.status === "purchased") {
    return '<span class="field-hint">Stock and budget updated</span>';
  }
  if (item.status === "unavailable") {
    return `<button class="text-button" type="button" data-mission-available="${escapeHtml(item.categoryId)}">Put back on my list</button>`;
  }
  const canRecord =
    task && ["planned", "postponed"].includes(task.status) && !task.issue;
  return /* HTML */ `<div class="actions">
    <button
      class="primary"
      type="button"
      data-complete-task="${escapeHtml(item.taskId)}"
      ${canRecord ? "" : "disabled data-unavailable"}
    >
      Record purchased
    </button>
    ${task
      ? `<button class="secondary" type="button" data-mission-edit="${escapeHtml(item.taskId)}">Change product / quantity</button>`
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
      <tbody>
        ${summary.items
          .map((item) => {
            const task = tasks.find((entry) => entry.id === item.taskId);
            const product = products.find(
              (entry) => entry.id === task?.productId,
            );
            const changed =
              task &&
              (task.productId !== item.productId ||
                task.count !== item.count ||
                task.date !== item.date);
            return /* HTML */ `<tr>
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
                      ? `<small class="mission-current-choice">Current selection: ${task.count} × ${escapeHtml(product.name)} · ${money(task.count * product.price)} on ${escapeHtml(task.date)}</small>`
                      : ""}${controls && task?.issue
                      ? `<small class="warning-text">${escapeHtml(task.issue)}</small>`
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
                ? `<td data-label="Next step">${outcomeActions(item, task)}</td>`
                : ""}
            </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  </div>`;
}

function completedPanel(summary) {
  return /* HTML */ `<section
    class="panel mission-summary"
    aria-labelledby="missionSummaryTitle"
  >
    <span class="pill">Shop completed</span>
    <h2 id="missionSummaryTitle">Here is what actually happened.</h2>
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
    <p class="field-hint">
      Recorded purchases changed your stock and budget. Items marked “Not
      bought” did not. Starting another shop keeps your purchase history.
    </p>
    <p class="field-hint">
      Recorded spend includes all purchases saved during this shop. The table
      follows the original list; household stock keeps the full purchase
      history.
    </p>
    <div class="actions">
      <button class="secondary" type="button" data-go="inventory">
        See updated stock</button
      ><button class="text-button" type="button" data-open-capture="receipt">
        Record another receipt
      </button>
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
        <p class="muted">
          Save an actual purchase, or mark an item “Not bought”. You can come
          back and continue later.
        </p>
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
          : ""}<button
        class="secondary"
        type="button"
        data-open-capture="receipt"
      >
        Read a receipt</button
      ><button class="secondary" type="button" data-open-capture="barcode">
        Scan a product
      </button>
    </div>
    <p class="field-hint">
      A checked item needs a recorded purchase; opening the scanner or reviewing
      a plan does not mark it as bought.
    </p>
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

function setupPreview(state) {
  const decisions = weeklyDecisions(state);
  const checks = missionChecks(state);
  const checkStep = checks.length
    ? [
        "Answer a few checks.",
        "We only ask about essentials that may run out.",
      ]
    : [
        "Build the list.",
        "No stock check is needed right now, so you can prepare the list straight away.",
      ];
  return /* HTML */ `<div
    class="mission-setup-preview"
    role="complementary"
    aria-labelledby="missionSetupPreviewTitle"
  >
    <div class="mission-setup-preview-head">
      <span class="eyebrow">THIS SHOP AT A GLANCE</span>
      <h2 id="missionSetupPreviewTitle">Before you start</h2>
      <p class="muted">
        Your saved household details shape this list. Nothing is recorded until
        you start the shop.
      </p>
    </div>
    <dl class="mission-setup-facts">
      <div>
        <dt>Next shopping date</dt>
        <dd>${escapeHtml(shopDateLabel(nextShoppingDate(state)))}</dd>
      </div>
      <div>
        <dt>Available to spend</dt>
        <dd>${money(availableBudget(state))}</dd>
      </div>
      <div>
        <dt>Needs attention</dt>
        <dd>${decisions.urgent.length}</dd>
      </div>
      <div>
        <dt>Already enough</dt>
        <dd>${decisions.enough.length}</dd>
      </div>
    </dl>
    <div class="mission-setup-next">
      <h3>What happens next</h3>
      <ol>
        <li>
          <span class="mission-setup-next-number" aria-hidden="true">1</span>
          <p>
            <strong>Start the shop.</strong> Choose the date and amount that fit
            this visit.
          </p>
        </li>
        <li>
          <span class="mission-setup-next-number" aria-hidden="true">2</span>
          <p>
            <strong>${checkStep[0]}</strong> ${checkStep[1]}
          </p>
        </li>
        <li>
          <span class="mission-setup-next-number" aria-hidden="true">3</span>
          <p>
            <strong>Review the list.</strong> Adjust products or quantities
            before you shop.
          </p>
        </li>
      </ol>
    </div>
    <button class="text-button" type="button" data-go="inventory">
      Review household stock
    </button>
  </div>`;
}

function householdContext(state, summary) {
  return /* HTML */ `<details class="workspace-context">
    <summary>Household details &amp; setup</summary>
    ${!state.setupCompleted
      ? `<p class="field-hint">You are using example stock. Try it first, or enter three essentials from your own home.</p><button class="secondary" type="button" data-setup-household>Set up my cupboard</button>`
      : ""}
    ${householdSnapshot(state)}
    ${summary.mission?.note
      ? `<p class="field-hint">Your note: ${escapeHtml(summary.mission.note)}</p>`
      : ""}
  </details>`;
}

function currentTask(state, summary) {
  if (summary.stage === "idle") return startForm(state);
  if (summary.stage === "checking") return stockChecks(summary, state);
  if (summary.stage === "ready") {
    return summary.checks.length
      ? stockChecks(summary, state)
      : readyPanel(summary);
  }
  if (summary.stage === "shopping") return shoppingPanel(summary);
  return completedPanel(summary) + startForm(state, true);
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
  if (summary.stage === "ready" && !summary.checks.length) return "shopping";
  if (summary.stage === "shopping" || summary.stage === "completed") {
    return "shopping";
  }
  return "shop-setup";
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
      "shop-setup",
      "Plan this shop",
      "Choose a date, check estimates and prepare a list.",
    ],
    [
      "shopping",
      "Review & shop",
      "Compare products, then record what you buy.",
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
        <p>Ask the assistant, or follow the four steps below.</p>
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
    <section
      id="workspaceAssistant"
      class="workspace-assistant-panel"
      role="region"
      tabindex="-1"
      aria-label="Shopping assistant"
    >
      ${assistantSupport}
    </section>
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
    </section>`;
}

export function renderMissionSetup(state) {
  const summary = missionSummary(state);
  const active = summary.stage !== "idle" && summary.stage !== "completed";
  const idle = summary.stage === "idle";
  return /* HTML */ `<section
    class="mission-setup-page"
    aria-labelledby="crumb"
  >
    <div
      class="panel mission-setup-card ${idle
        ? "mission-setup-card--idle"
        : ""}"
    >
      ${idle ? "" : progress(summary)}
      <div class="mission-setup-layout">
        <div class="mission-setup-main">
          ${active ? datePanel(state, summary) : ""}
          ${currentTask(state, summary)}
          ${householdContext(state, summary)}
        </div>
        ${idle ? setupPreview(state) : ""}
      </div>
    </div>
  </section>`;
}

export function renderMissionShopping(state) {
  const summary = missionSummary(state);
  if (summary.stage === "shopping") return shoppingPanel(summary, true, state);
  if (summary.stage === "completed") return completedPanel(summary);
  if (summary.stage === "ready") {
    const needsReview = summary.planChanged || summary.checks.length > 0;
    return /* HTML */ `<section class="panel mission-next-step">
      <span class="pill ${needsReview ? "warn" : ""}"
        >${needsReview ? "Review needed" : "Saved for this visit"}</span
      >
      <h2>
        ${needsReview
          ? "Check the changes before shopping"
          : "Your list is ready to use"}
      </h2>
      <p>
        ${summary.checks.length
          ? "A stock amount changed. Open this shop’s setup to finish the checks."
          : summary.planChanged
            ? "Review the products below, then confirm the updated list."
            : "Check the products and quantities below. Start shopping when you are ready to record actual purchases."}
      </p>
      <div class="actions">
        ${summary.checks.length
          ? '<button class="primary" type="button" data-go="shop-setup">Finish stock checks</button>'
          : summary.planChanged
            ? '<button class="primary" type="button" data-mission-action="prepare">Confirm the updated list</button>'
            : summary.items.length
              ? '<button class="primary" type="button" data-mission-action="shop">Start shopping</button>'
              : '<button class="primary" type="button" data-mission-action="finish-empty">Finish without buying</button>'}
      </div>
    </section>`;
  }
  return /* HTML */ `<section class="panel mission-next-step">
    <h2>
      ${summary.stage === "checking"
        ? "Finish the stock check first"
        : "Keep this shopping visit together"}
    </h2>
    <p>
      ${summary.stage === "checking"
        ? "A few amounts need checking before you save this visit's list."
        : "Start a shop to save your progress and compare the list with what you actually buy."}
    </p>
    <button class="primary" type="button" data-go="shop-setup">
      ${summary.stage === "checking"
        ? "Continue stock check"
        : "Plan this shop"}
    </button>
  </section>`;
}
