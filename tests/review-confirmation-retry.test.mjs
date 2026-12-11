import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import {
  confirmMissionCheck,
  missionSummary,
  prepareMission,
  setMissionUnavailable,
  startMission,
  startMissionShopping,
} from "../src/mission.js";
import { taskPurchase } from "../src/household.js";
import { mount, rawState } from "./dom-helper.mjs";

function legacyShoppingState() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories = ["soap", "cleaner"].map((id) => ({
    id, name: id === "soap" ? "Hand wash" : "Cleaner", unit: "ml",
    stock: 10, stockDate: todayISO(), stockMethod: "measured", packSize: 100,
    daily: 5, priority: 3, history: [], observations: [], safetyStock: 0,
  }));
  state.prefs = { ...state.prefs, budget: 3000, monthlyBudget: 5000,
    horizon: 14, nextShoppingDate: todayISO(), shoppingDay: -1, shoppingFrequency: 7 };
  state.customProducts = state.categories.map((category, index) => ({
    id: "local-" + category.id, category: category.id, name: "Local " + category.name,
    pack: 100, price: index === 0 ? 300 : 400, fragrance: "no",
    barcode: "local-" + category.id, ingredients: [], ingredientsKnown: true,
    discount: 0, brand: "Local", eco: "unknown", source: "Checked local price",
    priceDate: todayISO(), priceType: "snapshot",
  }));
  startMission(state);
  for (const check of missionSummary(state).checks)
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state);
  startMissionShopping(state);
  state.tasks = state.mission.plan.map((item) => ({
    id: item.taskId, categoryId: item.categoryId, productId: item.productId,
    count: item.count, date: item.date, status: "postponed", manual: true,
    updatedAt: addDays(todayISO(), -1) + "T12:00:00.000Z",
    missionSelection: {
      missionId: "legacy-trip",
      task: { id: item.taskId, categoryId: item.categoryId, productId: item.productId,
        count: item.count, date: addDays(item.date, -1) },
      productName: "Unknown older price", pack: 50, unit: "ml",
      quantity: item.count * 50, cost: 1,
    },
  }));
  return state;
}

function reviewButton(ui, id) {
  return ui.get(`[data-edit-task="${id}"][data-confirm-mission-task="true"]`);
}

function abortFirstWrite(t) {
  const originalPut = IDBObjectStore.prototype.put;
  let writes = 0;
  t.mock.method(IDBObjectStore.prototype, "put", function (...args) {
    const request = originalPut.apply(this, args);
    writes += 1;
    if (writes === 1)
      request.addEventListener("success", () => this.transaction.abort(), { once: true });
    return request;
  });
  return () => writes;
}

for (const unavailable of [false, true]) {
  test(`Shop ${unavailable ? "put-back" : "confirmation"} retries the same failed comparison once`, async (t) => {
    const state = legacyShoppingState();
    const item = state.mission.plan.find((entry) => entry.categoryId === "soap");
    if (unavailable) setMissionUnavailable(state, item.categoryId);
    const factory = new IDBFactory();
    await rawState(factory, state);
    const ui = await mount(t, factory, "#shopping");
    reviewButton(ui, item.taskId).click();
    assert.equal(ui.get("#taskTitle").textContent,
      unavailable ? "Review & put back" : "Review & confirm");
    const preview = ui.get("#taskPreview").innerHTML;
    const entries = [...new ui.window.FormData(ui.get("#taskForm"))];
    const writes = abortFirstWrite(t);

    ui.submit("#taskForm");
    ui.submit("#taskForm");
    await ui.settled();
    assert.equal(writes(), 1);
    assert.deepEqual(await rawState(factory), state);
    assert.equal(ui.get("#taskDialog").open, true);
    assert.equal(ui.get("#taskPreview").innerHTML, preview);
    assert.deepEqual([...new ui.window.FormData(ui.get("#taskForm"))], entries);
    assert.match(ui.status(), /save failed|cancelled|abort/i);

    ui.submit("#taskForm");
    ui.submit("#taskForm");
    await ui.settled();
    const saved = await rawState(factory);
    assert.equal(writes(), 2);
    assert.equal(saved.revision, state.revision + 1);
    assert.equal(ui.get("#taskDialog").open, false);
    assert.doesNotMatch(ui.status(), /comparison changed/i);
    assert.equal(saved.mission.unavailableCategoryIds.includes(item.categoryId), false);
    assert.equal(taskPurchase(saved, item.taskId, todayISO(), "mission").cost, item.cost);
    assert.deepEqual(saved.ledger, state.ledger);
    assert.deepEqual(saved.categories, state.categories);
    const other = state.tasks.find((task) => task.id !== item.taskId);
    assert.deepEqual(saved.tasks.find((task) => task.id === other.id), other);
  });
}

test("Shop rejects an expired failed comparison even if the date becomes current again", async (t) => {
  const state = legacyShoppingState();
  const item = state.mission.plan.find((entry) => entry.categoryId === "soap");
  const factory = new IDBFactory();
  await rawState(factory, state);
  const initialTime = Date.now();
  let currentTime = initialTime;
  const ui = await mount(t, factory, "#shopping", (window) => {
    const NativeDate = window.Date;
    window.Date = class extends NativeDate {
      constructor(...args) {
        super(...(args.length ? args : [currentTime]));
      }
      static now() { return currentTime; }
    };
  });
  reviewButton(ui, item.taskId).click();
  const writes = abortFirstWrite(t);
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(writes(), 1);
  assert.deepEqual(await rawState(factory), state);

  currentTime += 2 * 24 * 60 * 60 * 1000;
  ui.submit("#taskForm");
  await ui.settled();
  assert.match(ui.status(), /comparison changed/i);
  assert.equal(writes(), 1);
  currentTime = initialTime;
  ui.submit("#taskForm");
  await ui.settled();
  assert.match(ui.status(), /comparison changed/i);
  assert.equal(writes(), 1);
  assert.deepEqual(await rawState(factory), state);

  ui.fill("count", item.count, "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(writes(), 2);
  assert.equal((await rawState(factory)).revision, state.revision + 1);
});

test("Shop closes a failed comparison without saving and requires a fresh review", async (t) => {
  const state = legacyShoppingState();
  const item = state.mission.plan.find((entry) => entry.categoryId === "soap");
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  reviewButton(ui, item.taskId).click();
  const writes = abortFirstWrite(t);
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(writes(), 1);

  ui.get("#taskDialog [data-close]").click();
  // The helper's close() shim does not emit the native close event.
  ui.get("#taskDialog").dispatchEvent(new ui.window.Event("close"));
  assert.equal(ui.get("#taskDialog").open, false);
  ui.submit("#taskForm");
  await ui.settled();
  assert.match(ui.status(), /comparison changed/i);
  assert.equal(writes(), 1);
  assert.deepEqual(await rawState(factory), state);

  reviewButton(ui, item.taskId).click();
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(writes(), 2);
  assert.equal((await rawState(factory)).revision, state.revision + 1);
});
