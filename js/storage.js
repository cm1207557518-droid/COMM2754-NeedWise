import { defaultPrefs, isISODate, todayISO, validNumber } from "./engine.js";

export const seedCategories = [
  {
    id: "toothpaste",
    name: "Toothpaste",
    unit: "ml",
    stock: 35,
    daily: 3,
    priority: 3,
    history: [],
  },
  {
    id: "laundry",
    name: "Laundry detergent",
    unit: "ml",
    stock: 240,
    daily: 35,
    priority: 3,
    history: [],
  },
  {
    id: "shampoo",
    name: "Shampoo",
    unit: "ml",
    stock: 400,
    daily: 8,
    priority: 2,
    history: [],
  },
  {
    id: "soap",
    name: "Hand wash",
    unit: "ml",
    stock: 120,
    daily: 9,
    priority: 2,
    history: [],
  },
  {
    id: "paper",
    name: "Toilet paper",
    unit: "rolls",
    stock: 4,
    daily: 0.3,
    priority: 3,
    history: [],
  },
  {
    id: "bags",
    name: "Bin bags",
    unit: "bags",
    stock: 15,
    daily: 0.5,
    priority: 1,
    history: [],
  },
];

function demoBrand(name) {
  if (name.startsWith("Family") || name.startsWith("Bulk")) return "Family Home";
  const gentle = ["Simple", "Sensitive", "Gentle", "Plain"];
  if (gentle.some((word) => name.startsWith(word))) return "Gentle Home";
  return "Everyday Home";
}

// Demo barcodes and prices are for planning examples only.
const row = (id, category, name, pack, price, fragrance, discount, eco, ingredients = []) => ({
  id,
  category,
  name,
  pack,
  price,
  fragrance,
  discount,
  ingredients,
  barcode: `DEMO-${id}`,
  brand: demoBrand(name),
  eco,
  ingredientsKnown: true,
  source: "NeedWise synthetic teaching dataset; attributes are illustrative",
  priceDate: "2026-12-07",
  priceType: "demo",
});

export const products = [
  row("01", "toothpaste", "Everyday Mint", 75, 190, "yes", 10, "unknown", ["Flavour"]),
  row("02", "toothpaste", "Simple Paste", 100, 310, "no", 5, "unknown"),
  row("03", "toothpaste", "Family Mint", 150, 420, "yes", 25, "no", ["Flavour"]),
  row("04", "laundry", "Everyday Wash", 750, 360, "yes", 8, "unknown", ["Fragrance"]),
  row("05", "laundry", "Sensitive Wash", 1000, 520, "no", 5, "yes"),
  row("06", "laundry", "Family Wash", 2000, 790, "yes", 35, "no", ["Fragrance"]),
  row("07", "shampoo", "Daily Shampoo", 250, 250, "yes", 12, "unknown", ["Fragrance"]),
  row("08", "shampoo", "Gentle Shampoo", 300, 430, "no", 5, "yes"),
  row("09", "shampoo", "Family Shampoo", 750, 650, "yes", 40, "no", ["Fragrance"]),
  row("10", "soap", "Fresh Hand Wash", 250, 145, "yes", 10, "unknown", ["Fragrance"]),
  row("11", "soap", "Plain Hand Wash", 300, 250, "no", 0, "yes"),
  row("12", "soap", "Refill Pouch", 500, 320, "no", 30, "yes"),
  row("13", "paper", "Essential Rolls", 4, 220, "no", 5, "yes"),
  row("14", "paper", "Soft Rolls", 6, 380, "no", 15, "unknown"),
  row("15", "paper", "Bulk Rolls", 12, 650, "no", 35, "no"),
  row("16", "bags", "Small Pack", 15, 150, "no", 0, "yes"),
  row("17", "bags", "Standard Pack", 30, 270, "no", 10, "yes"),
  row("18", "bags", "Bulk Pack", 60, 490, "no", 30, "no"),
];

export const initialState = () => ({
  categories: structuredClone(seedCategories).map((category) => ({
    ...category,
    safetyStock: category.safetyStock ?? 0,
    stockDate: todayISO(),
    observations: [],
  })),
  prefs: structuredClone(defaultPrefs),
  events: [],
  customProducts: [],
  ledger: [],
  tasks: [],
  mission: null,
  setupCompleted: false,
  revision: 0,
});

const DATABASE = "needwise-v01";
const DATABASE_VERSION = 5;
const STORE = "state";
const KEY = "household";

export class StorageConflictError extends Error {
  latestState;
  constructor(latestState) {
    super("Another NeedWise tab saved changes first. Review the latest data before saving again.");
    this.name = "StorageConflictError";
    this.latestState = latestState;
  }
}

function invalid() {
  throw new Error("Saved NeedWise data is invalid. The stored data has not been changed.");
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegative(value) {
  return Number.isFinite(value) && value >= 0;
}

function textList(items) {
  return Array.isArray(items) && items.every((item) => typeof item === "string");
}

function uniqueTextList(items) {
  return textList(items) && items.every((item) => item.length > 0) && new Set(items).size === items.length;
}

function checkRecords(records, checkItem) {
  if (!Array.isArray(records)) invalid();
  const ids = new Set();
  for (const item of records) {
    if (!isRecord(item) || typeof item.id !== "string" || ids.has(item.id)) invalid();
    ids.add(item.id);
    checkItem(item);
  }
}

function validObservation(record) {
  return (
    isRecord(record) &&
    isISODate(record.date) &&
    nonNegative(record.amount) &&
    validNumber(record.days, 1, 365, true)
  );
}

function checkCategory(category) {
  if (typeof category.name !== "string" || typeof category.unit !== "string") invalid();
  if (!nonNegative(category.stock) || !nonNegative(category.daily) || !nonNegative(category.priority)) {
    invalid();
  }
  if (!Array.isArray(category.history) || !category.history.every(nonNegative)) invalid();

  const { packSize, stockMethod, safetyStock, stockDate, purchaseDate, observations } = category;
  if (packSize !== undefined && (!Number.isFinite(packSize) || packSize <= 0)) invalid();
  if (stockMethod !== undefined && !["estimated", "measured"].includes(stockMethod)) invalid();
  if (safetyStock !== undefined && !nonNegative(safetyStock)) invalid();
  if (stockDate !== undefined && !isISODate(stockDate)) invalid();
  if (purchaseDate !== undefined && !isISODate(purchaseDate)) invalid();
  if (observations !== undefined && (!Array.isArray(observations) || !observations.every(validObservation))) {
    invalid();
  }
}

function validAdjustment(item) {
  if (!isRecord(item) || typeof item.id !== "string" || typeof item.label !== "string") return false;
  if (!isISODate(item.start) || !isISODate(item.end) || item.start > item.end) return false;
  if (item.scenarioType !== undefined && !["visitors", "away", "custom"].includes(item.scenarioType)) {
    return false;
  }
  if (item.scenarioType === "away") return item.multiplier === 0;
  return nonNegative(item.multiplier);
}

function checkPreferences(prefs) {
  if (!isRecord(prefs)) invalid();
  if (!Number.isSafeInteger(prefs.budget) || prefs.budget < 0) invalid();
  if (!Number.isSafeInteger(prefs.horizon) || prefs.horizon < 1) invalid();
  if (!Number.isSafeInteger(prefs.lead) || prefs.lead < 0) invalid();
  if (typeof prefs.fragranceFree !== "boolean") invalid();
  for (const field of ["priceWeight", "needWeight", "preferenceWeight"]) {
    if (!nonNegative(prefs[field])) invalid();
  }

  if (prefs.nextShoppingDate !== undefined && !isISODate(prefs.nextShoppingDate)) invalid();
  if (prefs.monthlyBudget !== undefined && !validNumber(prefs.monthlyBudget, 0, 20000, true)) invalid();
  if (prefs.shoppingDay !== undefined && !validNumber(prefs.shoppingDay, -1, 6, true)) invalid();
  for (const field of ["householdSize", "shoppingFrequency"]) {
    const number = prefs[field];
    if (number !== undefined && (!Number.isInteger(number) || number < 1)) invalid();
  }
  for (const field of ["preferredBrands", "excludedBrands", "excludedIngredients"]) {
    if (prefs[field] !== undefined && !textList(prefs[field])) invalid();
  }
  if (prefs.ecoWeight !== undefined && !nonNegative(prefs.ecoWeight)) invalid();
  if (prefs.ecoPackaging !== undefined && typeof prefs.ecoPackaging !== "boolean") invalid();
  const modes = ["lowest-cost", "preference-first", "minimal-waste", "balanced"];
  if (prefs.mode !== undefined && !modes.includes(String(prefs.mode))) invalid();
  if (prefs.adjustments !== undefined) {
    if (!Array.isArray(prefs.adjustments) || !prefs.adjustments.every(validAdjustment)) invalid();
  }
}

function checkProduct(product) {
  const answers = ["yes", "no", "unknown"];
  if (typeof product.category !== "string" || typeof product.name !== "string") invalid();
  if (!Number.isFinite(product.pack) || product.pack <= 0) invalid();
  if (!Number.isInteger(product.price) || product.price <= 0) invalid();
  if (!nonNegative(product.discount) || typeof product.barcode !== "string") invalid();
  if (!textList(product.ingredients) || !answers.includes(String(product.fragrance))) invalid();

  const { eco, brand, ingredientsKnown, source, priceDate, priceType } = product;
  if (eco !== undefined && !answers.includes(String(eco))) invalid();
  if (brand !== undefined && typeof brand !== "string") invalid();
  if (ingredientsKnown !== undefined && typeof ingredientsKnown !== "boolean") invalid();
  if (source !== undefined && typeof source !== "string") invalid();
  if (priceDate !== undefined && !isISODate(priceDate)) invalid();
  if (priceType !== undefined && !["demo", "snapshot"].includes(String(priceType))) invalid();
}

function checkStockEvent(event) {
  const kinds = ["purchase", "use", "discard", "correction", "create", "delete"];
  if (!kinds.includes(String(event.kind)) || !isISODate(event.date)) invalid();
  if (typeof event.categoryId !== "string" || typeof event.note !== "string") invalid();
  if (!nonNegative(event.quantity) || !nonNegative(event.before) || !nonNegative(event.after)) invalid();

  const { cost, productId, missionId, stockMethod } = event;
  if (cost !== undefined && (!Number.isInteger(cost) || cost < 0)) invalid();
  if (productId !== undefined && typeof productId !== "string") invalid();
  if (missionId !== undefined && (typeof missionId !== "string" || !missionId)) invalid();
  if (stockMethod !== undefined && !["estimated", "measured"].includes(stockMethod)) invalid();
}

function checkTask(task) {
  const statuses = ["planned", "postponed", "cancelled", "completed"];
  if (typeof task.categoryId !== "string" || typeof task.productId !== "string") invalid();
  if (!Number.isInteger(task.count) || task.count < 0) invalid();
  if (!isISODate(task.date) || !statuses.includes(String(task.status))) invalid();
  if (typeof task.manual !== "boolean") invalid();
  if (typeof task.updatedAt !== "string" || !Number.isFinite(Date.parse(task.updatedAt))) invalid();
}

function checkMissionStock(mission) {
  if (!uniqueTextList(mission.checkCategoryIds) || mission.checkCategoryIds.length > 3) invalid();
  if (!Array.isArray(mission.checks)) invalid();
  const checked = new Set();
  for (const check of mission.checks) {
    if (!isRecord(check) || typeof check.categoryId !== "string") invalid();
    if (!mission.checkCategoryIds.includes(check.categoryId) || checked.has(check.categoryId)) invalid();
    if (!isISODate(check.stockDate) || !nonNegative(check.stock) || !nonNegative(check.daily)) invalid();
    checked.add(check.categoryId);
  }
}

function checkMissionPlan(mission) {
  if (!Array.isArray(mission.plan) || !uniqueTextList(mission.unavailableCategoryIds)) invalid();
  const categoryIds = new Set();
  const taskIds = new Set();
  for (const item of mission.plan) {
    if (!isRecord(item)) invalid();
    for (const field of ["taskId", "categoryId", "name", "unit", "productId", "productName"]) {
      if (typeof item[field] !== "string" || !item[field]) invalid();
    }
    if (categoryIds.has(item.categoryId) || taskIds.has(item.taskId)) invalid();
    if (!validNumber(item.count, 1, 100, true)) invalid();
    if (!Number.isFinite(item.pack) || item.pack <= 0) invalid();
    if (!Number.isSafeInteger(item.cost) || item.cost < 0 || !isISODate(item.date)) invalid();
    categoryIds.add(item.categoryId);
    taskIds.add(item.taskId);
  }
  if (!mission.unavailableCategoryIds.every((id) => categoryIds.has(id))) invalid();
}

function checkMission(mission) {
  if (!isRecord(mission) || typeof mission.id !== "string" || !mission.id) invalid();
  if (!isISODate(mission.startedAt) || !isISODate(mission.shoppingDate)) invalid();
  if (!["checking", "ready", "shopping", "completed"].includes(mission.stage)) invalid();
  if (typeof mission.note !== "string" || mission.note.length > 300) invalid();
  if (mission.stage === "completed") {
    if (!isISODate(mission.completedAt)) invalid();
  } else if (mission.completedAt !== null) {
    invalid();
  }
  checkMissionStock(mission);
  checkMissionPlan(mission);
}

function assertState(state) {
  if (!isRecord(state)) invalid();
  checkRecords(state.categories, checkCategory);
  checkPreferences(state.prefs);
  if (!Array.isArray(state.events)) invalid();
  const validEvent = (event) =>
    isRecord(event) && typeof event.date === "string" && typeof event.message === "string";
  if (!state.events.every(validEvent)) invalid();

  // Older saves may be missing these fields. Validate them before adding defaults.
  const { revision, setupCompleted, customProducts, ledger, tasks, mission } = state;
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0)) invalid();
  if (setupCompleted !== undefined && typeof setupCompleted !== "boolean") invalid();
  if (customProducts !== undefined) checkRecords(customProducts, checkProduct);
  if (ledger !== undefined) checkRecords(ledger, checkStockEvent);
  if (tasks !== undefined) checkRecords(tasks, checkTask);
  if (mission !== undefined && mission !== null) checkMission(mission);
}

function migrateState(value) {
  const next = structuredClone(value);
  next.revision ??= 0;
  next.customProducts ??= [];
  next.ledger ??= [];
  next.tasks ??= [];
  next.mission ??= null;
  next.setupCompleted ??= Boolean(next.revision > 0 || next.events.length || next.ledger.length);
  next.prefs = { ...structuredClone(defaultPrefs), ...next.prefs };
  next.categories = next.categories.map((category) => ({
    ...category,
    safetyStock: category.safetyStock ?? 0,
    stockDate: category.stockDate ?? todayISO(),
    observations: category.observations ?? [],
  }));
  return next;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, DATABASE_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      // A previously blocked request may resume after its caller has failed.
      if (settled) {
        request.transaction?.abort();
        return;
      }
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE);
      }
    };
    request.onblocked = () => {
      settled = true;
      reject(new Error("Browser storage is blocked by another NeedWise tab. Close that tab and reload."));
    };
    request.onerror = () => {
      settled = true;
      reject(request.error ?? new Error("Browser storage could not be opened."));
    };
    request.onsuccess = () => {
      const connection = request.result;
      if (settled) {
        connection.close();
        return;
      }
      settled = true;
      connection.onversionchange = () => connection.close();
      resolve(connection);
    };
  });
}

function readHousehold(value) {
  if (value === undefined) return initialState();
  assertState(value);
  return migrateState(value);
}

export async function load() {
  const connection = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    let request;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      connection.close();
      reject(error instanceof Error ? error : new Error("Browser storage transaction failed."));
    };
    try {
      tx = connection.transaction(STORE, "readonly");
      tx.onabort = () => fail(tx?.error ?? new Error("Browser storage transaction was cancelled."));
      tx.onerror = () =>
        fail(tx?.error ?? request?.error ?? new Error("Browser storage transaction failed."));
      tx.oncomplete = () => {
        if (settled) return;
        try {
          const value = readHousehold(request.result);
          settled = true;
          connection.close();
          resolve(value);
        } catch (error) {
          fail(error);
        }
      };
      request = tx.objectStore(STORE).get(KEY);
      request.onerror = () => fail(request?.error ?? new Error("Browser storage request failed."));
    } catch (error) {
      try {
        tx?.abort();
      } catch {
        // The transaction may already have ended.
      }
      fail(error);
    }
  });
}

export async function save(state, expectedRevision = state.revision ?? 0) {
  assertState(state);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error("The saved data revision is invalid. Reload NeedWise before trying again.");
  }
  const nextState = migrateState(state);
  const connection = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    let failure;
    let writeFinished = false;
    try {
      // Read the revision and write in one transaction so tabs cannot overwrite each other.
      tx = connection.transaction(STORE, "readwrite");
    } catch (error) {
      connection.close();
      reject(error);
      return;
    }
    function abort(error) {
      failure = error instanceof Error ? error : new Error("Browser storage transaction failed.");
      try {
        tx.abort();
      } catch {
        // The transaction may already have ended.
      }
    }
    tx.onabort = () => {
      connection.close();
      reject(failure ?? tx.error ?? new Error("Browser storage transaction was cancelled."));
    };
    tx.onerror = () => {
      failure ??= tx.error ?? new Error("Browser storage transaction failed.");
    };
    tx.oncomplete = () => {
      connection.close();
      if (!writeFinished) {
        reject(failure ?? new Error("Browser storage did not finish saving."));
        return;
      }
      resolve(nextState);
    };
    try {
      const store = tx.objectStore(STORE);
      const read = store.get(KEY);
      read.onerror = () => {
        failure = read.error ?? new Error("Browser storage could not be read.");
      };
      read.onsuccess = () => {
        try {
          const currentState = readHousehold(read.result);
          if (currentState.revision !== expectedRevision) {
            throw new StorageConflictError(currentState);
          }
          nextState.revision = expectedRevision + 1;
          if (!Number.isSafeInteger(nextState.revision)) {
            throw new Error("The saved data revision is too large. The stored data has not been changed.");
          }
          const write = store.put(nextState, KEY);
          write.onerror = () => {
            failure = write.error ?? new Error("Browser storage could not be saved.");
          };
          write.onsuccess = () => {
            writeFinished = true;
          };
        } catch (error) {
          abort(error);
        }
      };
    } catch (error) {
      abort(error);
    }
  });
}
