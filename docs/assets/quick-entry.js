import { seedCategories, products as seedProducts } from "./data.js?v=0.4.34";
import { addDays, isISODate, todayISO } from "./engine.js?v=0.4.34";
import { recordStock } from "./household.js?v=0.4.34";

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
