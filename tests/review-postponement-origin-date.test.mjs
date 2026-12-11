import test from "node:test";
import assert from "node:assert/strict";
import * as sourceHousehold from "../src/household.js";
import * as publishedHousehold from "../docs/assets/household.js";
import { initialState } from "../src/storage.js";

const NativeDate = Date;
const taskId = "auto-soap-0";

function browserClock(t, timestamp = "2026-12-08T23:30:00.000Z", hours = 0) {
  let instant = NativeDate.parse(timestamp);
  let offset = hours * 60 * 60 * 1000;
  let reads = 0;
  t.mock.method(globalThis, "Date", function (...args) {
    if (args.length) return new NativeDate(...args);
    reads += 1;
    return new NativeDate(instant);
  });
  t.mock.method(Date, "now", () => instant);
  // Model a browser calendar and clock without reading the host's timezone.
  for (const [local, utc] of [
    ["getFullYear", "getUTCFullYear"],
    ["getMonth", "getUTCMonth"],
    ["getDate", "getUTCDate"],
  ]) {
    t.mock.method(Date.prototype, local, function () {
      return new NativeDate(this.getTime() + offset)[utc]();
    });
  }
  return {
    set(timestamp, hours) {
      instant = NativeDate.parse(timestamp);
      offset = hours * 60 * 60 * 1000;
    },
    get reads() { return reads; },
  };
}

function shoppingState() {
  const originalTask = {
    id: taskId, categoryId: "soap", productId: "local-soap",
    count: 1, date: "2026-12-08",
  };
  return {
    categories: [{ id: "soap", name: "Hand wash", unit: "ml", stock: 10,
      stockDate: "2026-12-01", stockMethod: "measured", daily: 10,
      history: [], observations: [], priority: 2, safetyStock: 0 }],
    prefs: { budget: 3000, monthlyBudget: 5000, shoppingFrequency: 7 },
    customProducts: [{ id: "local-soap", category: "soap", name: "Catalogue hand wash",
      pack: 100, price: 100, priceType: "snapshot", eco: true,
      ingredients: [], ingredientsKnown: true, brand: "Local" }],
    ledger: [], events: [], revision: 7,
    tasks: [{ ...originalTask, status: "planned", manual: true,
      updatedAt: "2026-12-08T12:00:00.000Z",
      missionSelection: { missionId: "old-trip", task: { ...originalTask },
        productName: "Old confirmed hand wash", pack: 100, unit: "ml",
        quantity: 100, cost: 100 } }],
    mission: {
      id: "old-trip", stage: "shopping", startedAt: "2026-12-08",
      unavailableCategoryIds: [],
      plan: [{ taskId, categoryId: "soap", productId: "local-soap", count: 1,
        date: "2026-12-08", productName: "Old confirmed hand wash",
        pack: 100, unit: "ml", cost: 100 }],
    },
  };
}

function nextTrip(state, startedAt = "2026-12-09") {
  state.mission = {
    id: "new-trip", stage: "shopping", startedAt,
    unavailableCategoryIds: [],
    plan: [{ taskId, categoryId: "soap", productId: "local-soap", count: 1,
      date: state.tasks[0].date, productName: "New confirmed hand wash",
      pack: 200, unit: "ml", cost: 300 }],
  };
}

function postpone(household, asOf = "2026-12-08", date = "2026-12-09") {
  const state = shoppingState();
  household.postponeMissionSelection(state, { id: taskId, date }, asOf);
  return state;
}

function assertNextTerms(household, state) {
  const before = structuredClone(state);
  const purchase = household.taskPurchase(state, taskId, "2026-12-09", "mission");
  assert.equal(purchase.cost, 300);
  assert.equal(purchase.pack, 200);
  assert.equal(purchase.quantity, 200);
  assert.equal(purchase.productName, "New confirmed hand wash");
  assert.deepEqual(state, before);
}

for (const [label, household] of [
  ["source", sourceHousehold], ["published", publishedHousehold],
]) {
  test(`${label}: postponement stores its business date with one UTC timestamp`, (t) => {
    const clock = browserClock(t);
    const state = shoppingState();
    const before = structuredClone(state);
    const selection = state.tasks[0].missionSelection;
    Object.freeze(selection.task);
    Object.freeze(selection);
    household.postponeMissionSelection(state, { id: taskId, date: "2026-12-09" }, "2026-12-08");
    assert.equal(clock.reads, 1);
    assert.equal(state.tasks[0].updatedAt, "2026-12-08T23:30:00.000Z");
    assert.deepEqual(state.tasks[0].postponementOrigin, {
      version: 1, missionId: "old-trip", taskId, date: "2026-12-08",
      updatedAt: state.tasks[0].updatedAt,
    });
    assert.equal(state.tasks[0].date, "2026-12-09");
    assert.equal(state.tasks[0].status, "postponed");
    assert.equal(state.tasks[0].manual, true);
    assert.equal(state.tasks[0].missionSelection, selection);
    assert.deepEqual(selection, before.tasks[0].missionSelection);
    assert.equal(Object.hasOwn(selection, "postponementOrigin"), false);
    for (const key of ["categories", "ledger", "events", "prefs", "mission", "revision"])
      assert.deepEqual(state[key], before[key]);
  });

  test(`${label}: moving east after writing keeps the original previous business day`, (t) => {
    const clock = browserClock(t);
    const state = postpone(household);
    nextTrip(state);
    clock.set("2026-12-09T12:00:00.000Z", 1);
    assertNextTerms(household, state);
  });

  test(`${label}: moving west after writing keeps the original previous business day`, (t) => {
    const clock = browserClock(t, "2026-12-08T21:30:00.000Z", 1);
    const state = postpone(household);
    nextTrip(state);
    clock.set("2026-12-09T12:00:00.000Z", -8);
    assertNextTerms(household, state);
  });

  test(`${label}: east and west travel never authorize an original same-day selection`, (t) => {
    const clock = browserClock(t);
    for (const [timestamp, originalOffset, newOffset] of [
      ["2026-12-08T23:30:00.000Z", 1, 0],
      ["2026-12-09T00:30:00.000Z", 0, -8],
      ["2026-12-09T00:30:00.000Z", 0, 8],
    ]) {
      clock.set(timestamp, originalOffset);
      const state = postpone(household, "2026-12-09", "2026-12-12");
      nextTrip(state);
      clock.set("2026-12-09T12:00:00.000Z", newOffset);
      const before = structuredClone(state);
      assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
        /another trip/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: only a stored business day strictly before the trip start permits reuse`, (t) => {
    const clock = browserClock(t);
    for (const date of ["2026-12-08", "2026-12-09", "2026-12-10"]) {
      clock.set(`${date}T12:00:00.000Z`, 0);
      const state = postpone(household, date, "2026-12-12");
      nextTrip(state);
      clock.set("2026-12-12T12:00:00.000Z", -8);
      if (date === "2026-12-08") assertNextTerms(household, state);
      else {
        const before = structuredClone(state);
        assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
          /another trip/);
        assert.deepEqual(state, before);
      }
    }
  });

  test(`${label}: repeating postponement refreshes provenance without changing frozen terms`, (t) => {
    const clock = browserClock(t);
    const state = postpone(household);
    const selection = state.tasks[0].missionSelection;
    const original = structuredClone(selection);
    const firstOrigin = structuredClone(state.tasks[0].postponementOrigin);
    clock.set("2026-12-09T10:00:00.000Z", 1);
    household.postponeMissionSelection(state, { id: taskId, date: "2026-12-20" }, "2026-12-09");
    assert.equal(state.tasks[0].missionSelection, selection);
    assert.deepEqual(selection, original);
    assert.equal(state.tasks[0].date, "2026-12-20");
    assert.equal(state.tasks[0].status, "postponed");
    assert.equal(state.tasks[0].postponementOrigin.date, "2026-12-09");
    assert.equal(state.tasks[0].postponementOrigin.updatedAt, state.tasks[0].updatedAt);
    assert.notEqual(state.tasks[0].postponementOrigin.updatedAt, firstOrigin.updatedAt);
    nextTrip(state);
    assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
      /another trip/);
  });

  test(`${label}: missing or damaged provenance cannot authorize a foreign snapshot`, (t) => {
    browserClock(t);
    for (const damage of [
      (task) => { delete task.postponementOrigin; },
      (task) => { task.postponementOrigin = null; },
      (task) => { task.postponementOrigin = []; },
      (task) => { task.postponementOrigin = "2026-12-08"; },
      (task) => { task.postponementOrigin = {}; },
      (task) => { task.postponementOrigin.version = 0; },
      (task) => { task.postponementOrigin.version = 2; },
      (task) => { task.postponementOrigin.version = "1"; },
      (task) => { task.postponementOrigin.date = "2026-02-30"; },
      (task) => { task.postponementOrigin.date = "2026-12-08T00:00:00Z"; },
      (task) => { delete task.postponementOrigin.date; },
      (task) => { task.postponementOrigin.taskId = "another-task"; },
      (task) => { task.postponementOrigin.missionId = "new-trip"; },
      (task) => { task.postponementOrigin.missionId = ""; },
      (task) => { task.postponementOrigin.updatedAt = "2026-12-08T23:31:00.000Z"; },
      (task) => { task.updatedAt = "2026-12-09T12:00:00.000Z"; },
      (task) => { task.updatedAt = task.postponementOrigin.updatedAt = "not-a-timestamp"; },
      (task) => { task.updatedAt = task.postponementOrigin.updatedAt = "2026-12-08T23:30:00+00:00"; },
    ]) {
      const state = postpone(household);
      nextTrip(state);
      damage(state.tasks[0]);
      const before = structuredClone(state);
      assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
        /another trip/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: unknown historical records have one conservative result in every timezone`, (t) => {
    const clock = browserClock(t);
    for (const timestamp of ["2026-12-08T23:30:00.000Z", "2026-12-09T02:30:00.000Z"]) {
      const state = postpone(household);
      nextTrip(state);
      delete state.tasks[0].postponementOrigin;
      state.tasks[0].updatedAt = timestamp;
      const before = structuredClone(state);
      for (const hours of [-12, -8, 0, 1, 8, 14]) {
        clock.set("2026-12-09T12:00:00.000Z", hours);
        assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
          /another trip/);
        assert.deepEqual(state, before);
      }
    }
  });

  test(`${label}: a missing snapshot cannot use provenance to invent edited purchase terms`, (t) => {
    const clock = browserClock(t);
    for (const edit of [
      (task) => { task.count = 2; },
      (task) => { task.date = "2026-12-12"; },
      (task) => { task.productId = "different-product"; },
    ]) {
      const state = postpone(household);
      nextTrip(state);
      delete state.tasks[0].missionSelection;
      state.tasks[0].postponementOrigin.missionId = "new-trip";
      edit(state.tasks[0]);
      const before = structuredClone(state);
      for (const hours of [-8, 0, 8]) {
        clock.set("2026-12-09T12:00:00.000Z", hours);
        assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
          /confirmation/);
        assert.deepEqual(state, before);
      }
    }
  });

  test(`${label}: an unchanged original plan needs no historical provenance or snapshot`, (t) => {
    const clock = browserClock(t);
    const state = postpone(household);
    nextTrip(state);
    delete state.tasks[0].missionSelection;
    delete state.tasks[0].postponementOrigin;
    for (const hours of [-8, 0, 8]) {
      clock.set("2026-12-09T12:00:00.000Z", hours);
      assertNextTerms(household, state);
    }
  });

  test(`${label}: a valid current-trip snapshot keeps frozen prices without provenance`, (t) => {
    const clock = browserClock(t);
    const state = postpone(household);
    const selection = state.tasks[0].missionSelection;
    const original = structuredClone(selection);
    state.customProducts[0].price = 900;
    state.mission.plan[0].cost = 700;
    for (const origin of [undefined, { version: 99 }, state.tasks[0].postponementOrigin]) {
      state.tasks[0].postponementOrigin = origin;
      const before = structuredClone(state);
      for (const hours of [-8, 0, 8]) {
        clock.set("2026-12-09T12:00:00.000Z", hours);
        const purchase = household.taskPurchase(state, taskId, "2026-12-09", "mission");
        assert.equal(purchase.cost, 100);
        assert.equal(purchase.quantity, 100);
        assert.equal(purchase.task.missionSelection, selection);
        assert.deepEqual(state, before);
      }
      assert.deepEqual(selection, original);
    }
  });

  test(`${label}: valid provenance never bypasses snapshot integrity`, (t) => {
    browserClock(t);
    for (const damage of [
      (selection) => { selection.task.id = "another-task"; },
      (selection) => { selection.task.categoryId = "other-category"; },
      (selection) => { selection.task.productId = "other-product"; },
      (selection) => { selection.task.count = 2; },
      (selection) => { selection.task.date = "2026-02-30"; },
      (selection) => { selection.productName = ""; },
      (selection) => { selection.unit = "packs"; },
      (selection) => { selection.pack = 0; },
      (selection) => { selection.quantity = -1; },
      (selection) => { selection.cost = null; },
      (selection) => { selection.cost = 0.5; },
    ]) {
      const state = postpone(household);
      nextTrip(state);
      damage(state.tasks[0].missionSelection);
      const before = structuredClone(state);
      assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
        /no longer matches/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: provenance never authorizes genuinely changed selections or inactive tasks`, (t) => {
    browserClock(t);
    for (const change of [
      (state) => { state.mission.plan[0].productId = "different-product"; },
      (state) => { state.mission.plan[0].count = 2; },
      (state) => { state.mission.plan[0].date = "2026-12-12"; },
      (state) => { state.tasks[0].status = "planned"; },
      (state) => { state.tasks[0].manual = false; },
      (state) => { state.mission.startedAt = "2026-02-30"; },
    ]) {
      const state = postpone(household);
      nextTrip(state);
      change(state);
      const before = structuredClone(state);
      assert.throws(() => household.taskPurchase(state, taskId, "2026-12-09", "mission"),
        /another trip/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: a timezone-switched purchase records the new trip exactly once`, (t) => {
    const clock = browserClock(t);
    const state = postpone(household);
    nextTrip(state);
    clock.set("2026-12-09T12:00:00.000Z", 1);
    const mission = structuredClone(state.mission);
    household.completeTask(state, taskId, "2026-12-09", "mission");
    assert.equal(state.categories[0].stock, 210);
    assert.equal(state.ledger.length, 1);
    assert.equal(state.ledger[0].cost, 300);
    assert.equal(state.ledger[0].quantity, 200);
    assert.equal(state.ledger[0].missionId, "new-trip");
    assert.equal(state.prefs.budget, 2700);
    assert.equal(state.tasks[0].status, "completed");
    assert.equal(state.revision, 7);
    assert.deepEqual(state.mission, mission);
    const beforeDuplicate = structuredClone(state);
    assert.throws(() => household.completeTask(state, taskId, "2026-12-09", "mission"),
      /already recorded/);
    assert.deepEqual(state, beforeDuplicate);
  });

  test(`${label}: other current-trip frozen selections still reserve their original budget`, (t) => {
    browserClock(t);
    const state = shoppingState();
    const otherTask = { ...state.tasks[0], id: "auto-refill-0", categoryId: "refill",
      productId: "local-refill" };
    otherTask.missionSelection = {
      ...state.tasks[0].missionSelection,
      task: { ...state.tasks[0].missionSelection.task, id: otherTask.id,
        categoryId: "refill", productId: "local-refill" },
      cost: 2900,
    };
    state.categories.push({ ...state.categories[0], id: "refill" });
    state.tasks.push(otherTask);
    state.mission.plan.push({ ...state.mission.plan[0], taskId: otherTask.id,
      categoryId: "refill", productId: "local-refill", cost: 100 });
    const before = structuredClone(state);
    const context = household.missionSelectionContext(state, taskId, "2026-12-08");
    assert.equal(context.reservedCost, 2900);
    assert.equal(context.validationState.prefs.budget, 100);
    assert.deepEqual(state, before);
    state.prefs.budget = 50;
    const insufficient = structuredClone(state);
    assert.throws(() => household.postponeMissionSelection(state,
      { id: taskId, date: "2026-12-09" }, "2026-12-08"), /remaining budget/);
    assert.deepEqual(state, insufficient);
  });

  test(`${label}: an invalid writing business date fails before changing the task`, (t) => {
    browserClock(t);
    for (const asOf of ["2026-02-30", "", "2026-12-08T12:00:00Z"]) {
      const state = shoppingState();
      const before = structuredClone(state);
      assert.throws(() => household.postponeMissionSelection(state,
        { id: taskId, date: "2026-12-09" }, asOf), /valid date/);
      assert.deepEqual(state, before);
    }
  });

  test(`${label}: ordinary tasks still buy catalogue terms regardless of provenance`, (t) => {
    browserClock(t, "2026-12-09T12:00:00.000Z", 0);
    for (const origin of [undefined, { version: 99, date: "not-a-date" }]) {
      const state = initialState();
      state.setupCompleted = true;
      state.categories = [{ id: "soap", name: "Hand wash", unit: "ml", stock: 10,
        stockDate: "2026-12-09", stockMethod: "measured", packSize: 100,
        daily: 10, priority: 3, history: [], observations: [], safetyStock: 5 }];
      state.prefs = { ...state.prefs, budget: 3000, monthlyBudget: 5000,
        horizon: 14, nextShoppingDate: "2026-12-09", shoppingDay: -1,
        shoppingFrequency: 7 };
      state.customProducts = [{ id: "local-soap", category: "soap", name: "Local hand wash",
        pack: 100, price: 500, fragrance: "no", barcode: "local-soap",
        ingredients: [], ingredientsKnown: true, discount: 0, brand: "Local",
        eco: "unknown", source: "Checked local price", priceDate: "2026-12-09",
        priceType: "snapshot" }];
      state.tasks = [];
      state.ledger = [];
      state.events = [];
      state.mission = null;
      const task = household.taskList(state, "2026-12-09")[0];
      assert.ok(task, "The complete planning fixture must produce an ordinary purchase task.");
      state.tasks = [{ ...task, ...(origin ? { postponementOrigin: origin } : {}) }];
      const before = structuredClone(state);
      const purchase = household.taskPurchase(state, task.id, "2026-12-09", "task");
      assert.equal(purchase.quantity, task.count * 100);
      assert.equal(purchase.cost, task.count * 500);
      assert.deepEqual(state, before);
      household.completeTask(state, task.id, "2026-12-09", "task");
      assert.equal(state.categories[0].stock, 10 + task.count * 100);
      assert.equal(state.prefs.budget, 3000 - task.count * 500);
      assert.equal(state.ledger.length, 1);
      assert.equal(state.ledger[0].quantity, task.count * 100);
      assert.equal(state.ledger[0].cost, task.count * 500);
      assert.equal(Object.hasOwn(state.ledger[0], "missionId"), false);
      assert.equal(state.tasks[0].status, "completed");
      assert.equal(state.revision, before.revision);
    }
  });
}
