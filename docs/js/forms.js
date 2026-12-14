import { isISODate, todayISO, validNumber } from "./engine.js";
import { catalogue, recordStock } from "./household.js";
import { readPreferenceSelections } from "./preference-options.js";
import { sameBarcode } from "./product-provider.js";

function text(data, field) {
  return String(data.get(field) ?? "").trim();
}

// 预览和保存使用同一套设置，避免两边算出不同的预算和用量。
export function updatePreferences(state, data) {
  const budget = Math.round(Number(data.get("budget")) * 100);
  const monthlyBudget = Math.round(Number(data.get("monthlyBudget")) * 100);
  const householdSize = Number(data.get("householdSize"));
  const horizon = Number(data.get("horizon"));
  const lead = Number(data.get("lead"));
  const shoppingDay = Number(data.get("shoppingDay"));
  const shoppingFrequency = Number(data.get("shoppingFrequency"));
  const nextShoppingDate = text(data, "nextShoppingDate");

  if (
    !validNumber(budget, 0, 20000, true) ||
    !validNumber(monthlyBudget, 0, 20000, true) ||
    !validNumber(householdSize, 1, 20, true) ||
    !validNumber(horizon, 1, 90, true) ||
    !validNumber(lead, 0, 14, true) ||
    !validNumber(shoppingDay, -1, 6, true) ||
    !validNumber(shoppingFrequency, 1, 30, true) ||
    !isISODate(nextShoppingDate)
  ) {
    return false;
  }

  // 有实际用量记录时，以记录为准，不再按人数成倍调整。
  const sizeChange = householdSize / (state.prefs.householdSize || 1);
  state.prefs = {
    ...state.prefs,
    budget,
    monthlyBudget,
    householdSize,
    horizon,
    lead,
    shoppingDay,
    shoppingFrequency,
    nextShoppingDate,
    fragranceFree: data.has("fragranceFree"),
    ecoPackaging: data.has("ecoPackaging"),
    ...readPreferenceSelections(state, data),
  };
  for (const item of state.categories) {
    if (!item.observations?.length && !item.history.length) {
      item.daily *= sizeChange;
    }
  }
  return true;
}

export function updateEssential(state, data) {
  const id = text(data, "categoryId");
  const name = text(data, "itemName");
  const unit = text(data, "unit");
  const stock = Number(data.get("stock"));
  const daily = Number(data.get("daily"));
  const safetyStock = Number(data.get("safetyStock"));
  const priority = Number(data.get("priority"));
  const date = text(data, "stockDate");
  const purchaseDate = text(data, "purchaseDate");

  if (
    !name ||
    !unit ||
    !validNumber(stock, 0, 100000) ||
    !validNumber(daily, 0, 1000) ||
    !validNumber(safetyStock, 0, 100000) ||
    !validNumber(priority, 1, 3, true)
  ) {
    throw new Error("Please enter valid stock, usage and safety values.");
  }
  if (purchaseDate > todayISO()) {
    throw new Error("A purchase date cannot be in the future.");
  }

  let item;
  if (id) {
    item = state.categories.find((item) => item.id === id);
    if (!item) {
      throw new Error("This essential was removed. Reload the latest inventory.");
    }
  } else {
    item = { id: "item-" + crypto.randomUUID(), unit, stock, history: [], observations: [] };
    state.categories.push(item);
  }
  item.name = name;
  item.daily = daily;
  item.priority = priority;
  item.safetyStock = safetyStock;
  recordStock(state, {
    categoryId: item.id,
    stockMethod: "measured",
    kind: id ? "correction" : "create",
    quantity: stock,
    date,
    note: (id ? "Updated " : "Created ") + name,
  });

  if (purchaseDate) item.purchaseDate = purchaseDate;
  else delete item.purchaseDate;
  if (text(data, "observation") === "") return;

  const amount = Number(data.get("observation"));
  if (!validNumber(amount, 0, 1000)) {
    throw new Error("Daily usage must be between 0 and 1,000.");
  }
  item.history = [...item.history, amount].slice(-30);
  item.observations = [...(item.observations || []), { date, amount, days: 1 }];
}

export function addStockRecord(state, data) {
  const record = {
    categoryId: text(data, "categoryId"),
    kind: text(data, "kind"),
    quantity: Number(data.get("quantity")),
    date: text(data, "date"),
    days: Number(data.get("days")),
    note: text(data, "note"),
  };
  const productId = text(data, "productId");
  if (productId) record.productId = productId;
  if (record.kind === "correction") record.stockMethod = "measured";
  if (record.kind === "purchase" && text(data, "cost")) {
    record.cost = Math.round(Number(data.get("cost")) * 100);
  }
  recordStock(state, record);
}

export function updateProduct(state, data) {
  const id = text(data, "productId");
  const category = text(data, "category");
  const pack = Number(data.get("pack"));
  const price = Number(data.get("price"));
  const barcode = text(data, "barcode");
  if (!data.has("detailsConfirmed")) {
    throw new Error("Check the essential, unit, pack amount, GBP price and label before saving.");
  }
  if (
    !state.categories.some((item) => item.id === category) ||
    !validNumber(pack, 0.01, 100000) ||
    !validNumber(price, 0.01, 200)
  ) {
    throw new Error("Check the essential, pack amount and price.");
  }

  const duplicate = catalogue(state).some(
    (product) => product.id !== id && sameBarcode(product.barcode, barcode),
  );
  if (duplicate) {
    throw new Error("This barcode already has a local product. Look it up to review its details.");
  }

  const index = state.customProducts.findIndex((product) => product.id === id);
  if (id && index === -1) {
    throw new Error("This local product changed. Look it up again before editing.");
  }
  const ingredients = text(data, "ingredients")
    .split(",")
    .map((name) => name.trim());
  const product = {
    id: id || "local-" + crypto.randomUUID(),
    category,
    name: text(data, "productName"),
    pack,
    price: Math.round(price * 100),
    fragrance: text(data, "fragrance"),
    barcode,
    ingredients: [...new Set(ingredients.filter(Boolean))],
    ingredientsKnown: data.has("ingredientsKnown"),
    brand: text(data, "brand"),
    eco: text(data, "eco"),
    discount: 0,
    source: text(data, "source"),
    priceDate: todayISO(),
    priceType: "snapshot",
  };
  if (id) state.customProducts[index] = product;
  else state.customProducts.push(product);
  return product;
}
