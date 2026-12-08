import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { addDays, todayISO } from "../src/engine.js";
import { initialState, load, save } from "../src/storage.js";
import {
  currentPlan,
  nextShoppingDate,
  recordStock,
  taskList,
} from "../src/household.js";
import {
  getTaskImpact,
  previewTaskChange,
  taskSupplyGap,
  weeklyDecisions,
} from "../src/planning.js";

function household() {
  const state = initialState();
  state.prefs = {
    ...state.prefs,
    budget: 10000,
    monthlyBudget: 20000,
    horizon: 30,
    lead: 1,
    shoppingFrequency: 7,
    nextShoppingDate: addDays(todayISO(), 3),
  };
  state.categories = [
    ["soon", 5],
    ["between", 50],
    ["later", 250],
    ["enough", 1000],
  ].map(([id, stock]) => ({
    id,
    name: id,
    unit: "ml",
    stock,
    daily: 10,
    priority: 3,
    history: [],
    observations: [],
    stockDate: todayISO(),
    safetyStock: 0,
  }));
  state.customProducts = state.categories.map((category) => ({
    id: "product-" + category.id,
    category: category.id,
    name: "Pack " + category.id,
    pack: 100,
    price: 100,
    fragrance: "no",
    ingredients: [],
    ingredientsKnown: true,
    discount: 0,
    barcode: category.id,
  }));
  return state;
}

test("weekly decisions include essentials that would run low between two shopping visits", () => {
  const state = household();
  const result = weeklyDecisions(state);
  assert.deepEqual(
    result.urgent.map((item) => item.category.id),
    ["soon", "between"],
  );
  assert.deepEqual(
    result.upcoming.map((item) => item.category.id),
    ["later"],
  );
  assert.deepEqual(
    result.enough.map((item) => item.category.id),
    ["enough"],
  );
  assert.match(result.urgent[0].reason, /before your/);
  assert.match(result.urgent[1].reason, /next visit.*too late/);
  assert.match(result.enough[0].reason, /Skip this purchase/);
  assert.equal(result.summary.thisShopCost, 600);
  assert.equal(result.summary.plannedCost, 700);
  assert.equal(result.summary.skipCount, 1);
  assert.equal(result.summary.followingShoppingDate, addDays(todayISO(), 10));
});

test("next-shopping anchors roll forward without delaying an urgent exceptional top-up", () => {
  const state = household();
  state.prefs.nextShoppingDate = addDays(todayISO(), -1);
  assert.equal(nextShoppingDate(state), addDays(todayISO(), 6));
  const tasks = taskList(state);
  assert.equal(
    tasks.find((task) => task.categoryId === "soon").date,
    todayISO(),
  );
  assert.equal(
    tasks.find((task) => task.categoryId === "between").date,
    addDays(todayISO(), 4),
  );
  assert.ok(
    tasks.find((task) => task.categoryId === "later").date >=
      nextShoppingDate(state),
  );
});

test("an absent consumption estimate is a visible review action rather than a confident enough-stock recommendation", () => {
  const state = household();
  state.categories[3].daily = 0;
  const result = weeklyDecisions(state);
  assert.ok(
    result.urgent.find((item) => item.category.id === "enough").needsEstimate,
  );
  assert.equal(result.enough.length, 0);
  assert.match(
    result.urgent.find((item) => item.needsEstimate).reason,
    /estimate is missing/,
  );
});

test("zero-consumption observations do not label empty or uncertain stock as enough", () => {
  const state = household();
  const category = state.categories[3];
  category.daily = 0;
  category.stock = 0;
  category.observations = [{ date: todayISO(), amount: 0, days: 1 }];
  let result = weeklyDecisions(state);
  assert.ok(
    result.urgent.find((item) => item.category.id === category.id)
      .needsEstimate,
  );
  assert.equal(result.enough.length, 0);
  category.stock = 100;
  result = weeklyDecisions(state);
  assert.ok(
    result.urgent.find((item) => item.category.id === category.id)
      .needsEstimate,
  );
  category.observations[0].days = 5;
  result = weeklyDecisions(state);
  assert.match(result.enough[0].reason, /No consumption is predicted/);
  assert.doesNotMatch(result.enough[0].reason, /stock covers/);
  category.stock = 0;
  result = weeklyDecisions(state);
  assert.ok(
    result.urgent.find((item) => item.category.id === category.id)
      .needsEstimate,
  );
});

test("changing a task date previews real shortage days without saving or inventing consumption during travel", () => {
  const state = household();
  const task = taskList(state).find((item) => item.categoryId === "soon");
  const original = structuredClone(state);
  const preview = previewTaskChange(state, {
    id: task.id,
    date: addDays(todayISO(), 3),
    status: "postponed",
  });
  assert.equal(preview.valid, true);
  assert.equal(preview.before.daysSupplyGap, 0);
  assert.equal(preview.after.daysSupplyGap, 3);
  assert.equal(preview.before.cost, preview.after.cost);
  assert.equal(preview.before.totalCost, preview.after.totalCost);
  assert.equal(preview.after.budgetRemaining, 9300);
  assert.deepEqual(state, original);
  const changedTask = taskList(preview.nextState).find(
    (item) => item.id === task.id,
  );
  assert.equal(changedTask.date, addDays(todayISO(), 3));
  state.prefs.adjustments = [
    {
      id: "away",
      label: "Away",
      start: todayISO(),
      end: addDays(todayISO(), 6),
      multiplier: 0,
    },
  ];
  assert.equal(
    taskSupplyGap(state, { ...task, date: addDays(todayISO(), 3) })
      .daysSupplyGap,
    0,
  );
});

test("a purchase arriving after the horizon gives no fictional supply coverage", () => {
  const state = household();
  const task = taskList(state).find((item) => item.categoryId === "soon");
  const gap = taskSupplyGap(state, { ...task, date: addDays(todayISO(), 31) });
  assert.equal(gap.daysSupplyGap, 30);
  assert.equal(gap.firstGapDate, todayISO());
});

test("preview rejects overspending or hard-filter failures and preserves both the original plan and its drafts", () => {
  const state = household();
  const task = taskList(state).find((item) => item.categoryId === "soon");
  const original = structuredClone(state);
  const invalid = previewTaskChange(state, { id: task.id, count: 101 });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.nextState, null);
  assert.match(invalid.issue, /between 1 and 100/);
  assert.deepEqual(state, original);
  state.prefs.fragranceFree = true;
  state.customProducts.push({
    ...state.customProducts[0],
    id: "unknown",
    fragrance: "unknown",
  });
  const blocked = previewTaskChange(state, {
    id: task.id,
    productId: "unknown",
    count: 1,
  });
  assert.equal(blocked.valid, false);
  assert.match(blocked.issue, /preferences|budget/);
  assert.equal(blocked.after.productName, "Pack soon");
});

test("invalid quantities never display negative or nonfinite comparison costs or coverage", () => {
  const state = household();
  const task = taskList(state).find((item) => item.categoryId === "soon");
  const original = structuredClone(state);
  for (const count of [-1, NaN, Infinity]) {
    const preview = previewTaskChange(state, { id: task.id, count });
    assert.equal(preview.valid, false);
    assert.equal(preview.nextState, null);
    assert.equal(preview.after.count, 0);
    assert.equal(preview.after.cost, 0);
    assert.equal(preview.after.coverage, 0);
    assert.ok(Number.isFinite(preview.after.totalCost));
    assert.ok(Number.isFinite(preview.after.budgetRemaining));
  }
  assert.deepEqual(state, original);
});

test("skip and restore previews recalculate totals and supply risks without recording a purchase", () => {
  const state = household();
  const task = taskList(state).find((item) => item.categoryId === "soon");
  const skipped = previewTaskChange(state, {
    id: task.id,
    status: "cancelled",
  });
  assert.equal(skipped.valid, true);
  assert.equal(skipped.after.count, 0);
  assert.equal(skipped.after.cost, 0);
  assert.equal(skipped.after.daysSupplyGap, 30);
  assert.equal(
    skipped.after.totalCost,
    skipped.before.totalCost - skipped.before.cost,
  );
  assert.equal(skipped.nextState.ledger.length, 0);
  const restored = previewTaskChange(skipped.nextState, {
    id: task.id,
    restore: true,
  });
  assert.equal(restored.valid, true);
  assert.equal(restored.after.totalCost, skipped.before.totalCost);
  assert.equal(restored.after.daysSupplyGap, 0);
  assert.equal(
    restored.nextState.tasks.some((item) => item.status === "cancelled"),
    false,
  );
  assert.equal(getTaskImpact(state, task).coverage, 1);
});

test("estimated and measured stock updates remain explicit in the category and event history", () => {
  const state = household();
  recordStock(state, {
    categoryId: "soon",
    kind: "correction",
    quantity: 25,
    stockMethod: "estimated",
    note: "About a quarter",
  });
  assert.equal(state.categories[0].stockMethod, "estimated");
  assert.equal(state.ledger[0].stockMethod, "estimated");
  recordStock(state, {
    categoryId: "soon",
    kind: "purchase",
    quantity: 100,
    cost: 100,
  });
  assert.equal(
    state.categories[0].stockMethod,
    "estimated",
    "A precise addition does not make a rough snapshot measured",
  );
  recordStock(state, { categoryId: "soon", kind: "correction", quantity: 120 });
  assert.equal(state.categories[0].stockMethod, "measured");
  assert.equal(state.ledger[0].stockMethod, "measured");
});

test("the new storage version preserves v0.2 data and rejects writes by older v3 pages", async (t) => {
  const previousDatabase = globalThis.indexedDB;
  globalThis.indexedDB = new IDBFactory();
  t.after(() => {
    if (previousDatabase) globalThis.indexedDB = previousDatabase;
    else delete globalThis.indexedDB;
  });
  const previous = household();
  delete previous.setupCompleted;
  previous.revision = 7;
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("needwise-v01", 3);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("state", "readwrite");
      transaction.objectStore("state").put(previous, "household");
      transaction.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });
  const migrated = await load();
  assert.equal(migrated.setupCompleted, true);
  assert.equal(migrated.revision, 7);
  assert.deepEqual(migrated.categories, previous.categories);
  await assert.rejects(
    new Promise((resolve, reject) => {
      const request = indexedDB.open("needwise-v01", 3);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    }),
    (error) => error.name === "VersionError",
  );
  migrated.categories[0].packSize = 100;
  migrated.categories[0].stockMethod = "estimated";
  const saved = await save(migrated);
  assert.equal(saved.revision, 8);
  assert.equal((await load()).categories[0].stockMethod, "estimated");
});
