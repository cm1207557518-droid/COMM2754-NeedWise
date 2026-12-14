import { defaultPrefs, isISODate, todayISO } from "./engine.js";

// 首次打开网站时展示的日用品和商品价格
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
// Entire catalogue is synthetic. Barcodes are internal demo identifiers, not real GTINs.
const row = (id, category, name, pack, price, fragrance, discount, ingredients = []) => ({
  id,
  category,
  name,
  pack,
  price,
  fragrance,
  discount,
  ingredients,
  barcode: `DEMO-${id}`,
  brand:
    name.startsWith("Family") || name.startsWith("Bulk")
      ? "Family Home"
      : ["Simple", "Sensitive", "Gentle", "Plain"].some((word) => name.startsWith(word))
        ? "Gentle Home"
        : "Everyday Home",
  eco: ["05", "08", "11", "12", "13", "16", "17"].includes(id)
    ? "yes"
    : ["03", "06", "09", "15", "18"].includes(id)
      ? "no"
      : "unknown",
  ingredientsKnown: true,
  source: "NeedWise synthetic teaching dataset; attributes are illustrative",
  priceDate: "2026-12-07",
  priceType: "demo",
});
export const products = [
  row("01", "toothpaste", "Everyday Mint", 75, 190, "yes", 10, ["Flavour"]),
  row("02", "toothpaste", "Simple Paste", 100, 310, "no", 5),
  row("03", "toothpaste", "Family Mint", 150, 420, "yes", 25, ["Flavour"]),
  row("04", "laundry", "Everyday Wash", 750, 360, "yes", 8, ["Fragrance"]),
  row("05", "laundry", "Sensitive Wash", 1000, 520, "no", 5),
  row("06", "laundry", "Family Wash", 2000, 790, "yes", 35, ["Fragrance"]),
  row("07", "shampoo", "Daily Shampoo", 250, 250, "yes", 12, ["Fragrance"]),
  row("08", "shampoo", "Gentle Shampoo", 300, 430, "no", 5),
  row("09", "shampoo", "Family Shampoo", 750, 650, "yes", 40, ["Fragrance"]),
  row("10", "soap", "Fresh Hand Wash", 250, 145, "yes", 10, ["Fragrance"]),
  row("11", "soap", "Plain Hand Wash", 300, 250, "no", 0),
  row("12", "soap", "Refill Pouch", 500, 320, "no", 30),
  row("13", "paper", "Essential Rolls", 4, 220, "no", 5),
  row("14", "paper", "Soft Rolls", 6, 380, "no", 15),
  row("15", "paper", "Bulk Rolls", 12, 650, "no", 35),
  row("16", "bags", "Small Pack", 15, 150, "no", 0),
  row("17", "bags", "Standard Pack", 30, 270, "no", 10),
  row("18", "bags", "Bulk Pack", 60, 490, "no", 30),
];

// 浏览器中的家庭记录和多标签页保存检查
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
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const nonNegativeNumber = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
// Validate without repairing or overwriting an existing user's records.
function assertState(value) {
  const invalid = () => {
    throw new Error("Saved NeedWise data is invalid. The stored data has not been changed.");
  };
  if (
    !isRecord(value) ||
    !Array.isArray(value.categories) ||
    !isRecord(value.prefs) ||
    !Array.isArray(value.events)
  )
    return invalid();
  if (value.revision !== undefined && (!Number.isSafeInteger(value.revision) || Number(value.revision) < 0))
    return invalid();
  if (value.setupCompleted !== undefined && typeof value.setupCompleted !== "boolean") return invalid();
  const ids = new Set();
  for (const category of value.categories) {
    if (
      !isRecord(category) ||
      typeof category.id !== "string" ||
      typeof category.name !== "string" ||
      typeof category.unit !== "string" ||
      !nonNegativeNumber(category.stock) ||
      !nonNegativeNumber(category.daily) ||
      !nonNegativeNumber(category.priority) ||
      !Array.isArray(category.history) ||
      !category.history.every(nonNegativeNumber) ||
      ids.has(category.id)
    )
      return invalid();
    ids.add(category.id);
  }
  const prefs = value.prefs;
  for (const field of ["budget", "horizon", "lead", "priceWeight", "needWeight", "preferenceWeight"]) {
    if (!nonNegativeNumber(prefs[field])) return invalid();
  }
  if (
    !Number.isSafeInteger(prefs.budget) ||
    !Number.isSafeInteger(prefs.horizon) ||
    !Number.isSafeInteger(prefs.lead) ||
    prefs.horizon === 0 ||
    typeof prefs.fragranceFree !== "boolean"
  )
    return invalid();
  if (
    !value.events.every(
      (event) => isRecord(event) && typeof event.date === "string" && typeof event.message === "string",
    )
  )
    return invalid();
  const textList = (items) => Array.isArray(items) && items.every((item) => typeof item === "string");
  for (const category of value.categories) {
    if (
      (category.packSize !== undefined &&
        (!nonNegativeNumber(category.packSize) || category.packSize === 0)) ||
      (category.stockMethod !== undefined && !["estimated", "measured"].includes(category.stockMethod)) ||
      (category.safetyStock !== undefined && !nonNegativeNumber(category.safetyStock)) ||
      (category.stockDate !== undefined && !isISODate(category.stockDate)) ||
      (category.purchaseDate !== undefined && !isISODate(category.purchaseDate)) ||
      (category.observations !== undefined &&
        (!Array.isArray(category.observations) ||
          !category.observations.every(
            (observation) =>
              isRecord(observation) &&
              isISODate(observation.date) &&
              nonNegativeNumber(observation.amount) &&
              Number.isInteger(observation.days) &&
              Number(observation.days) >= 1 &&
              Number(observation.days) <= 365,
          )))
    )
      return invalid();
  }
  if (prefs.nextShoppingDate !== undefined && !isISODate(prefs.nextShoppingDate)) return invalid();
  if (
    prefs.monthlyBudget !== undefined &&
    (!Number.isSafeInteger(prefs.monthlyBudget) ||
      Number(prefs.monthlyBudget) < 0 ||
      Number(prefs.monthlyBudget) > 20000)
  )
    return invalid();
  for (const field of ["householdSize", "shoppingFrequency", "ecoWeight"]) {
    if (prefs[field] !== undefined && !nonNegativeNumber(prefs[field])) return invalid();
  }
  if (
    prefs.householdSize !== undefined &&
    (!Number.isInteger(prefs.householdSize) || Number(prefs.householdSize) < 1)
  )
    return invalid();
  if (
    prefs.shoppingFrequency !== undefined &&
    (!Number.isInteger(prefs.shoppingFrequency) || Number(prefs.shoppingFrequency) < 1)
  )
    return invalid();
  if (
    prefs.shoppingDay !== undefined &&
    (!Number.isInteger(prefs.shoppingDay) ||
      Number(prefs.shoppingDay) < -1 ||
      Number(prefs.shoppingDay) > 6)
  )
    return invalid();
  for (const field of ["preferredBrands", "excludedBrands", "excludedIngredients"]) {
    if (prefs[field] !== undefined && !textList(prefs[field])) return invalid();
  }
  if (prefs.ecoPackaging !== undefined && typeof prefs.ecoPackaging !== "boolean") return invalid();
  if (
    prefs.mode !== undefined &&
    !["lowest-cost", "preference-first", "minimal-waste", "balanced"].includes(String(prefs.mode))
  )
    return invalid();
  if (
    prefs.adjustments !== undefined &&
    (!Array.isArray(prefs.adjustments) ||
      !prefs.adjustments.every(
        (item) =>
          isRecord(item) &&
          typeof item.id === "string" &&
          typeof item.label === "string" &&
          (item.scenarioType === undefined || ["visitors", "away", "custom"].includes(item.scenarioType)) &&
          (item.scenarioType !== "away" || item.multiplier === 0) &&
          isISODate(item.start) &&
          isISODate(item.end) &&
          String(item.start) <= String(item.end) &&
          nonNegativeNumber(item.multiplier),
      ))
  )
    return invalid();
  if (value.customProducts !== undefined) {
    if (!Array.isArray(value.customProducts)) return invalid();
    const productIds = new Set();
    for (const product of value.customProducts) {
      if (
        !isRecord(product) ||
        typeof product.id !== "string" ||
        productIds.has(product.id) ||
        typeof product.category !== "string" ||
        typeof product.name !== "string" ||
        !nonNegativeNumber(product.pack) ||
        product.pack <= 0 ||
        !nonNegativeNumber(product.price) ||
        !Number.isInteger(product.price) ||
        product.price <= 0 ||
        !["yes", "no", "unknown"].includes(String(product.fragrance)) ||
        typeof product.barcode !== "string" ||
        !textList(product.ingredients) ||
        !nonNegativeNumber(product.discount)
      )
        return invalid();
      if (
        (product.eco !== undefined && !["yes", "no", "unknown"].includes(String(product.eco))) ||
        (product.brand !== undefined && typeof product.brand !== "string") ||
        (product.ingredientsKnown !== undefined && typeof product.ingredientsKnown !== "boolean") ||
        (product.source !== undefined && typeof product.source !== "string") ||
        (product.priceDate !== undefined && !isISODate(product.priceDate)) ||
        (product.priceType !== undefined && !["demo", "snapshot"].includes(String(product.priceType)))
      )
        return invalid();
      productIds.add(product.id);
    }
  }
  if (value.ledger !== undefined) {
    if (!Array.isArray(value.ledger)) return invalid();
    const eventIds = new Set();
    for (const event of value.ledger) {
      if (
        !isRecord(event) ||
        typeof event.id !== "string" ||
        eventIds.has(event.id) ||
        typeof event.categoryId !== "string" ||
        !["purchase", "use", "discard", "correction", "create", "delete"].includes(String(event.kind)) ||
        !isISODate(event.date) ||
        !nonNegativeNumber(event.quantity) ||
        !nonNegativeNumber(event.before) ||
        !nonNegativeNumber(event.after) ||
        typeof event.note !== "string" ||
        (event.cost !== undefined && (!nonNegativeNumber(event.cost) || !Number.isInteger(event.cost))) ||
        (event.productId !== undefined && typeof event.productId !== "string") ||
        (event.missionId !== undefined && (typeof event.missionId !== "string" || !event.missionId)) ||
        (event.stockMethod !== undefined && !["estimated", "measured"].includes(event.stockMethod))
      )
        return invalid();
      eventIds.add(event.id);
    }
  }
  if (value.tasks !== undefined) {
    if (!Array.isArray(value.tasks)) return invalid();
    const taskIds = new Set();
    for (const task of value.tasks) {
      if (
        !isRecord(task) ||
        typeof task.id !== "string" ||
        taskIds.has(task.id) ||
        typeof task.categoryId !== "string" ||
        typeof task.productId !== "string" ||
        !Number.isInteger(task.count) ||
        Number(task.count) < 0 ||
        !isISODate(task.date) ||
        !["planned", "postponed", "cancelled", "completed"].includes(String(task.status)) ||
        typeof task.manual !== "boolean" ||
        typeof task.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(task.updatedAt))
      )
        return invalid();
      taskIds.add(task.id);
    }
  }
  if (value.mission !== undefined && value.mission !== null) {
    const mission = value.mission;
    const uniqueTextList = (items) =>
      textList(items) && items.every((item) => item.length > 0) && new Set(items).size === items.length;
    if (
      !isRecord(mission) ||
      typeof mission.id !== "string" ||
      !mission.id ||
      !isISODate(mission.startedAt) ||
      !isISODate(mission.shoppingDate) ||
      !["checking", "ready", "shopping", "completed"].includes(mission.stage) ||
      typeof mission.note !== "string" ||
      mission.note.length > 300 ||
      !uniqueTextList(mission.checkCategoryIds) ||
      mission.checkCategoryIds.length > 3 ||
      !Array.isArray(mission.checks) ||
      !Array.isArray(mission.plan) ||
      !uniqueTextList(mission.unavailableCategoryIds) ||
      (mission.stage === "completed" ? !isISODate(mission.completedAt) : mission.completedAt !== null)
    )
      return invalid();
    const checkIds = new Set();
    for (const check of mission.checks) {
      if (
        !isRecord(check) ||
        typeof check.categoryId !== "string" ||
        !mission.checkCategoryIds.includes(check.categoryId) ||
        checkIds.has(check.categoryId) ||
        !isISODate(check.stockDate) ||
        !nonNegativeNumber(check.stock) ||
        !nonNegativeNumber(check.daily)
      )
        return invalid();
      checkIds.add(check.categoryId);
    }
    const itemIds = new Set();
    const taskIds = new Set();
    for (const item of mission.plan) {
      if (
        !isRecord(item) ||
        !["taskId", "categoryId", "name", "unit", "productId", "productName"].every(
          (field) => typeof item[field] === "string" && item[field].length > 0,
        ) ||
        itemIds.has(item.categoryId) ||
        taskIds.has(item.taskId) ||
        !Number.isInteger(item.count) ||
        item.count < 1 ||
        item.count > 100 ||
        !nonNegativeNumber(item.pack) ||
        item.pack === 0 ||
        !Number.isSafeInteger(item.cost) ||
        item.cost < 0 ||
        !isISODate(item.date)
      )
        return invalid();
      itemIds.add(item.categoryId);
      taskIds.add(item.taskId);
    }
    if (!mission.unavailableCategoryIds.every((id) => itemIds.has(id))) return invalid();
  }
}
// Migration only changes the in-memory copy. The old record remains until a successful save.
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
    // Keep the store/key while preventing older pages from saving the old shape.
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
// 初次打开页面和保存前，都要读出同一份家庭记录。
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
      // transaction(), get(), or put() can throw synchronously too.
      try {
        tx?.abort();
      } catch {
        /* The transaction may already have ended. */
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
        // An injected storage failure may have already aborted the transaction.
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
      // A successful put request is insufficient: its transaction can still abort.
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
          // The read and write share one transaction. Another tab must wait
          // until this transaction finishes before checking its own revision.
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
