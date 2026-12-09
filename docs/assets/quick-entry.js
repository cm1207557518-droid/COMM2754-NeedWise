import { seedCategories, products as seedProducts } from "./data.js?v=0.4.19";
import { addDays, isISODate, predict, todayISO } from "./engine.js?v=0.4.19";
import { recordStock } from "./household.js?v=0.4.19";
import { categoryImage, escapeHtml, field, formatNumber } from "./ui.js?v=0.4.19";

export const remainingLevels = [
  { value: 1, label: "Full" },
  { value: 0.5, label: "About half" },
  { value: 0.25, label: "About a quarter" },
  { value: 0.1, label: "Running low" },
  { value: 0, label: "Empty" },
];

function validNumber(value, minimum, maximum, integer = false) {
  return (
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum &&
    (!integer || Number.isInteger(value))
  );
}

function requirePack(value) {
  if (!validNumber(value, 0.01, 100000)) {
    throw new Error(
      "Choose a pack amount between 0.01 and 100,000 in the essential’s unit.",
    );
  }
}

function remainingAmount(pack, remaining) {
  requirePack(pack);
  if (!remainingLevels.some((level) => level.value === remaining)) {
    throw new Error("Choose full, half, a quarter, running low or empty.");
  }
  return Number((pack * remaining).toFixed(6));
}

// Existing essentials win over the templates, including a user's own units.
export function setupChoices(state) {
  const choices = new Map(
    seedCategories.map((category) => [category.id, structuredClone(category)]),
  );
  for (const category of state.categories)
    choices.set(category.id, structuredClone(category));
  const products = [
    ...new Map(
      [...seedProducts, ...(state.customProducts || [])].map((product) => [
        product.id,
        product,
      ]),
    ).values(),
  ];
  return [...choices.values()].map((category) => {
    const packs = products
      .filter((product) => product.category === category.id)
      .map((product) => product.pack)
      .filter((pack) => Number.isFinite(pack) && pack > 0);
    const packSize =
      category.packSize ||
      (packs.length ? Math.min(...packs) : category.stock || 1);
    return { ...category, packSize };
  });
}

// These helpers build an editable next state. app.js is responsible for the
// review/confirmation and the revision-checked save.
export function setupHousehold(state, input) {
  if (!validNumber(input.householdSize, 1, 20, true))
    throw new Error("Choose a household size from 1 to 20.");
  if (!validNumber(input.budget, 0, 20000, true))
    throw new Error("Choose a planning budget between £0 and £200.");
  const monthlyBudget = input.monthlyBudget ?? input.budget;
  if (!validNumber(monthlyBudget, 0, 20000, true))
    throw new Error("Choose a monthly budget between £0 and £200.");
  if (
    !isISODate(input.nextShoppingDate) ||
    input.nextShoppingDate < todayISO() ||
    input.nextShoppingDate > addDays(todayISO(), 90)
  ) {
    throw new Error("Choose your next shopping date within the next 90 days.");
  }
  if (
    !Array.isArray(input.items) ||
    !input.items.length ||
    input.items.length > 30
  ) {
    throw new Error(
      "Choose at least one essential. Start with three to five if you prefer.",
    );
  }
  const selectedIds = new Set(input.items.map((item) => item.id));
  if (selectedIds.size !== input.items.length)
    throw new Error("Each essential can appear only once.");
  const choices = setupChoices(state);
  const next = structuredClone(state);
  const oldHouseholdSize = next.prefs.householdSize || 1;
  next.prefs = {
    ...next.prefs,
    householdSize: input.householdSize,
    budget: input.budget,
    monthlyBudget,
    nextShoppingDate: input.nextShoppingDate,
  };
  for (const category of next.categories) {
    if (!category.observations?.length && !category.history.length)
      category.daily *= input.householdSize / oldHouseholdSize;
  }
  for (const item of input.items) {
    const template = choices.find((choice) => choice.id === item.id);
    if (!template)
      throw new Error(
        "One selected essential is no longer available. Reopen setup.",
      );
    let category = next.categories.find((category) => category.id === item.id);
    const isNew = !category;
    const keepStock = item.remaining === "keep";
    requirePack(item.packSize);
    if (keepStock && isNew)
      throw new Error("Choose a remaining amount for a new essential.");
    const amount = keepStock
      ? category.stock
      : remainingAmount(item.packSize, item.remaining);
    if (!category) {
      category = {
        ...structuredClone(template),
        stock: 0,
        history: [],
        observations: [],
        daily: template.daily * input.householdSize,
      };
      next.categories.push(category);
    }
    if (item.daily !== undefined) {
      if (!validNumber(item.daily, 0, 1000))
        throw new Error("Daily usage must be between 0 and 1,000.");
      category.daily = item.daily;
    }
    if (!validNumber(category.daily, 0, 1000))
      throw new Error(
        "This household estimate exceeds the daily usage limit. Enter a smaller daily estimate in details.",
      );
    if (item.priority !== undefined) {
      if (!validNumber(item.priority, 1, 3, true))
        throw new Error("Choose a priority from 1 to 3.");
      category.priority = item.priority;
    }
    category.packSize = item.packSize;
    if (!keepStock) {
      category.stockMethod = "estimated";
      recordStock(next, {
        categoryId: category.id,
        kind: isNew ? "create" : "correction",
        quantity: amount,
        date: todayISO(),
        stockMethod: "estimated",
        note: `Setup estimate: ${category.name}, ${Math.round(item.remaining * 100)}% of ${item.packSize} ${category.unit}`,
      });
    }
  }
  if (input.replace === true) {
    for (const category of [...next.categories]) {
      if (!selectedIds.has(category.id)) {
        recordStock(next, {
          categoryId: category.id,
          kind: "delete",
          quantity: category.stock,
          note: `Removed during reviewed cupboard setup: ${category.name}`,
        });
      }
    }
  }
  next.setupCompleted = true;
  return next;
}

export function quickStockChange(state, input) {
  const next = structuredClone(state);
  const category = next.categories.find(
    (category) => category.id === input.categoryId,
  );
  if (!category)
    throw new Error("This essential was removed. Reopen your cupboard.");
  if (!["bought", "low", "recount"].includes(input.action))
    throw new Error("Choose a stock action.");
  const fallback =
    setupChoices(state).find((choice) => choice.id === category.id)?.packSize ||
    1;
  const packSize = input.packSize ?? category.packSize ?? fallback;
  requirePack(packSize);
  category.packSize = packSize;
  let quantity;
  let kind = "correction";
  if (input.action === "bought") {
    if (!validNumber(input.count, 1, 100, true))
      throw new Error("Choose between 1 and 100 packs.");
    quantity = packSize * input.count;
    kind = "purchase";
    // A known purchase does not turn an earlier approximate total into a measurement.
    category.stockMethod =
      category.stockMethod === "estimated" ? "estimated" : "measured";
  } else if (input.action === "recount" && input.quantity !== undefined) {
    if (!validNumber(input.quantity, 0, 100000))
      throw new Error("Enter a measured amount from 0 to 100,000.");
    quantity = input.quantity;
    category.stockMethod = "measured";
  } else {
    quantity = remainingAmount(
      packSize,
      input.remaining ?? (input.action === "low" ? 0.1 : 0.5),
    );
    category.stockMethod = "estimated";
  }
  recordStock(next, {
    categoryId: category.id,
    kind,
    quantity,
    date: input.date || todayISO(),
    stockMethod: category.stockMethod,
    ...(kind === "purchase" && input.cost !== undefined
      ? { cost: input.cost }
      : {}),
    note:
      input.note ||
      (kind === "purchase"
        ? `Quick purchase: ${input.count} pack(s) of ${category.name}`
        : category.stockMethod === "estimated"
          ? `Quick estimate: ${category.name}`
          : `Measured recount: ${category.name}`),
  });
  return next;
}

function levelOptions(value = 0.5) {
  return remainingLevels
    .map(
      (level) =>
        `<option value="${level.value}" ${level.value === value ? "selected" : ""}>${level.label}</option>`,
    )
    .join("");
}

export function renderSetupDialog(state) {
  const seedIds = new Set(seedCategories.map((category) => category.id));
  const hasRecords = Boolean(
    state.setupCompleted ||
      state.ledger.length ||
      state.events.length ||
      state.customProducts?.length ||
      state.revision > 0 ||
      state.categories.some((category) => !seedIds.has(category.id)),
  );
  const choices = setupChoices(state);
  const defaultIds = hasRecords
    ? state.categories.map((category) => category.id)
    : ["toothpaste", "laundry", "paper"];
  return /* HTML */ `<dialog id="setupDialog" aria-labelledby="setupTitle">
    <form id="setupForm" novalidate>
      <div class="eyebrow">A SMALL START</div>
      <h2 id="setupTitle">Make your first weekly plan</h2>
      <p class="muted">
        Start with a few essentials and roughly how much is left. You can refine
        the estimates later.
      </p>
      <div class="formgrid">
        ${field(
          "People at home",
          "householdSize",
          state.prefs.householdSize || 1,
          'type="number" min="1" max="20" required',
        )}${field(
          "Remaining planning budget (£)",
          "budget",
          state.prefs.budget / 100,
          'type="number" min="0" max="200" step="0.01" required',
        )}${field(
          "Monthly limit (£)",
          "monthlyBudget",
          (state.prefs.monthlyBudget ?? state.prefs.budget) / 100,
          'type="number" min="0" max="200" step="0.01" required',
        )}${field(
          "Next shopping date",
          "nextShoppingDate",
          state.prefs.nextShoppingDate || addDays(todayISO(), 3),
          `type="date" min="${todayISO()}" max="${addDays(todayISO(), 90)}" required`,
        )}
      </div>
      <fieldset>
        <legend>
          Choose your essentials · three to five is a useful start
        </legend>
        <div class="setup-essential-grid">
          ${choices
            .map((category) => {
              const ratio = Math.max(
                0,
                Math.min(1, category.stock / category.packSize),
              );
              const closest = remainingLevels.reduce(
                (best, level) =>
                  Math.abs(level.value - ratio) < Math.abs(best.value - ratio)
                    ? level
                    : best,
                remainingLevels[0],
              );
              const keepCurrent =
                hasRecords &&
                state.categories.some((item) => item.id === category.id);
              return /* HTML */ `<article class="setup-essential">
                <label class="checkbox-field"
                  ><input
                    type="checkbox"
                    name="itemIds"
                    value="${escapeHtml(category.id)}"
                    ${defaultIds.includes(category.id) ? "checked" : ""}
                  /><span>${escapeHtml(category.name)}</span></label
                >
                <div class="product-art mini">${categoryImage(category)}</div>
                ${field(
                  `Full pack (${escapeHtml(category.unit)})`,
                  escapeHtml(`pack-${category.id}`),
                  category.packSize,
                  'type="number" min="0.01" max="100000" step="any"',
                )}<label
                  >Roughly how much is left?<select
                    name="remaining-${escapeHtml(category.id)}"
                  >
                    ${keepCurrent
                      ? `<option value="keep" selected>Keep current: ${formatNumber(category.stock)} ${escapeHtml(category.unit)}</option>`
                      : ""}${levelOptions(keepCurrent ? null : closest.value)}
                  </select></label
                >
                <details>
                  <summary>Usage estimate</summary>
                  <p class="field-hint">
                    Leave blank to use the initial household estimate. Actual
                    use records will improve it.
                  </p>
                  ${field(
                    `Daily ${escapeHtml(category.unit)} (optional)`,
                    escapeHtml(`daily-${category.id}`),
                    "",
                    'type="number" min="0" max="1000" step="any"',
                  )}
                </details>
              </article>`;
            })
            .join("")}
        </div>
      </fieldset>
      <label class="checkbox-field"
        ><input
          type="checkbox"
          name="replace"
          ${hasRecords ? "" : "checked"}
        /><span
          >Keep only the selected essentials<small
            >Other essentials, their local products and active tasks are removed
            after confirmation. Stock history is retained. Leave unchecked to
            keep them unchanged.</small
          ></span
        ></label
      >
      <p class="notice">
        Proportions create approximate snapshots, not measured amounts. Review
        the selected essentials and budget before saving.
      </p>
      <div class="actions">
        <button class="primary" type="submit">Save my weekly setup</button
        ><button class="secondary" type="button" data-close>Cancel</button>
      </div>
    </form>
  </dialog>`;
}

export function renderQuickStockSummary(category, prefs) {
  const forecast = predict(category, prefs);
  return /* HTML */ `<div class="quick-stock-illustration">${categoryImage(category)}</div>
    <div class="quick-stock-summary-copy">
      <h3>${escapeHtml(category.name)}</h3>
      <span class="small-label">Estimated today</span>
      <div class="quick-stock-amount">${formatNumber(forecast.estimatedStock)} <span>${escapeHtml(category.unit)}</span></div>
      <p>${Number.isFinite(forecast.days) ? `About ${Math.max(0, Math.floor(forecast.days))} days left` : "No depletion predicted"}</p>
      <span class="pill ${forecast.status === "In stock" ? "" : "warn"}">${forecast.status}</span>
    </div>`;
}

export function renderQuickStockDialog(state) {
  return /* HTML */ `<dialog
    id="quickStockDialog"
    class="quick-stock-dialog"
    aria-labelledby="quickStockTitle"
  >
    <form id="quickStockForm">
      <div class="dialog-header">
        <h2 id="quickStockTitle">Update stock</h2>
        <button class="dialog-close" type="button" data-close aria-label="Close stock update">×</button>
      </div>
      <div class="quick-stock-dialog-body">
      <div id="quickStockSummary" class="quick-stock-summary"></div>
      <p id="quickStockUnits" class="field-hint"></p>
      <input type="hidden" name="categoryId" />
      <label
        >What changed?<select name="action">
          <option value="bought">I bought some</option>
          <option value="low">It is running low</option>
          <option value="recount">I checked what is left</option>
        </select></label
      >
      <div class="formgrid">
        ${field(
          "Full pack amount",
          "packSize",
          1,
          'type="number" min="0.01" max="100000" step="any" required',
        )}${field(
          "Date",
          "date",
          todayISO(),
          `type="date" max="${todayISO()}" required`,
        )}
      </div>
      <div data-quick-fields="bought">
        <div class="formgrid">
          ${field(
            "Number of packs",
            "count",
            1,
            'type="number" min="1" max="100"',
          )}${field(
            "Total paid (£, optional)",
            "cost",
            "",
            'type="number" min="0" max="200" step="0.01"',
          )}
        </div>
        <p class="field-hint">
          Adds known purchased units to the last recorded amount. Check the real
          cupboard if that snapshot is old.
        </p>
      </div>
      <div data-quick-fields="estimate">
        <label
          >Approximate amount remaining<select name="remaining">
            ${levelOptions(0.1)}
          </select></label
        >
        <p class="field-hint">
          This replaces the last snapshot with an estimate of the remaining
          proportion.
        </p>
      </div>
      <div data-quick-fields="recount">
        <details>
          <summary>I know the exact amount</summary>
          ${field(
            "Exact remaining amount (optional)",
            "quantity",
            "",
            'type="number" min="0" max="100000" step="any"',
          )}
          <p class="field-hint">
            An exact amount takes priority over the proportion above.
          </p>
        </details>
      </div>
      ${field("Note (optional)", "note", "", 'type="text" maxlength="160"')}
      <div class="actions">
        <button class="primary" type="submit">Save cupboard update</button
        ><button class="secondary" type="button" data-close>Cancel</button>
      </div>
      <details class="quick-stock-advanced">
        <summary>More options</summary>
        <div class="actions">
          <button class="text-button" type="button" data-quick-edit data-edit="">Edit essential settings</button>
          <button class="text-button" type="button" data-quick-record data-record="">Record use / disposal</button>
          <button class="text-button danger-text" type="button" data-quick-delete data-delete-item="">Delete essential</button>
        </div>
      </details>
      </div>
    </form>
  </dialog>`;
}
