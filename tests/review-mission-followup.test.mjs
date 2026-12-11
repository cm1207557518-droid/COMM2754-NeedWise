import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import {
  completeTask, missionSelectionContext, postponeMissionSelection,
  saveMissionSelection, taskList, taskPurchase,
} from "../src/household.js";
import {
  confirmMissionCheck, finishMission, missionSummary, prepareMission,
  setMissionUnavailable, startMission, startMissionShopping,
} from "../src/mission.js";
import { renderMissionShopping } from "../src/mission-view.js";
import { previewTaskChange } from "../src/planning.js";
import { mount, rawState } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories = [{
    id: "soap", name: "Hand wash", unit: "ml", stock: 10,
    stockDate: todayISO(), stockMethod: "measured", packSize: 100,
    daily: 10, priority: 3, history: [], observations: [], safetyStock: 5,
  }];
  state.prefs = {
    ...state.prefs, budget: 3000, monthlyBudget: 5000, horizon: 14,
    nextShoppingDate: todayISO(), shoppingDay: -1, shoppingFrequency: 7,
  };
  state.customProducts = [{
    id: "local-soap", category: "soap", name: "Local hand wash",
    pack: 100, price: 500, fragrance: "no", barcode: "local-soap",
    ingredients: [], ingredientsKnown: true, discount: 0, brand: "Local",
    eco: "unknown", source: "Checked local price", priceDate: todayISO(),
    priceType: "snapshot",
  }];
  return state;
}

function shoppingState(state = household(), asOf = todayISO()) {
  startMission(state, asOf);
  for (const check of missionSummary(state, asOf).checks)
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state, asOf);
  startMissionShopping(state, asOf);
  return state;
}

function nextTripWithPostponedTask() {
  const state = shoppingState();
  const item = structuredClone(state.mission.plan[0]);
  const date = addDays(item.date, 1);
  const before = structuredClone(state);
  postponeMissionSelection(state, { id: item.taskId, date, status: "postponed" });
  assert.deepEqual(state.categories, before.categories);
  assert.deepEqual(state.ledger, before.ledger);
  assert.deepEqual(state.prefs, before.prefs);
  const task = state.tasks.find((entry) => entry.id === item.taskId);
  const selection = structuredClone(task.missionSelection);
  setMissionUnavailable(state, item.categoryId);
  finishMission(state);
  state.prefs.nextShoppingDate = date;
  state.customProducts[0].price = 700;
  state.customProducts[0].priceDate = date;
  shoppingState(state, date);
  return { state, item, task, selection, date };
}

test("a postponed not-bought task uses the next trip's confirmed price and enabled purchase button", (t) => {
  const { state, item, task, selection, date } = nextTripWithPostponedTask();
  const confirmed = state.mission.plan.find((entry) => entry.taskId === item.taskId);
  assert.equal(task.date, date);
  assert.equal(task.status, "postponed");
  assert.deepEqual(task.missionSelection, selection);
  assert.notEqual(selection.missionId, state.mission.id);
  assert.equal(selection.cost, 1000);
  assert.equal(confirmed.cost, 1400);
  const purchase = taskPurchase(state, item.taskId, date, "mission");
  assert.equal(purchase.cost, confirmed.cost);
  assert.equal(purchase.pack, confirmed.pack);
  assert.equal(purchase.quantity, confirmed.count * confirmed.pack);
  const dom = new JSDOM(renderMissionShopping(state));
  t.after(() => dom.window.close());
  const button = dom.window.document.querySelector(`[data-complete-task="${item.taskId}"]`);
  assert.ok(button);
  assert.equal(button.disabled, false);
  assert.equal(button.dataset.purchaseSource, "mission");
  completeTask(state, item.taskId, date, "mission");
  const event = state.ledger.find((entry) => entry.kind === "purchase");
  assert.equal(event.cost, confirmed.cost);
  assert.equal(event.missionId, state.mission.id);
  assert.equal(state.tasks.find((entry) => entry.id === item.taskId).status, "completed");
});

test("a general foreign mission selection is still rejected instead of reused", () => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  postponeMissionSelection(state, {
    id: item.taskId, date: addDays(item.date, 1), status: "postponed",
  });
  state.tasks[0].status = "planned";
  state.mission.id = "unrelated-trip";
  const original = structuredClone(state);
  assert.throws(() => taskPurchase(state, item.taskId, todayISO(), "mission"), /another trip/);
  assert.deepEqual(state, original);
});

test("a previous postponement cannot bypass malformed snapshots or mismatched new confirmations", () => {
  for (const reason of ["malformed", "mismatched", "same-day source"]) {
    const { state, item } = nextTripWithPostponedTask();
    if (reason === "malformed") state.tasks[0].missionSelection.quantity = -1;
    else if (reason === "mismatched") state.mission.plan[0].count += 1;
    else state.tasks[0].updatedAt = state.mission.startedAt + "T12:00:00.000Z";
    const original = structuredClone(state);
    assert.throws(() => taskPurchase(state, item.taskId, state.mission.startedAt, "mission"),
      reason === "malformed" ? /no longer matches/ : /another trip/);
    assert.deepEqual(state, original);
  }
});

function twoItemShoppingState() {
  const state = household();
  state.prefs.budget = 5000;
  state.categories.push({ ...structuredClone(state.categories[0]), id: "cleaner", name: "Cleaner" });
  state.customProducts.push({
    ...structuredClone(state.customProducts[0]), id: "local-cleaner",
    category: "cleaner", name: "Local cleaner", barcode: "local-cleaner",
  });
  shoppingState(state);
  const a = state.mission.plan.find((item) => item.categoryId === "soap");
  state.customProducts.push({
    ...structuredClone(state.customProducts[0]), id: "alternative-soap",
    name: "Alternative hand wash", barcode: "alternative-soap", price: 400,
  });
  state.tasks = [{
    id: a.taskId, categoryId: a.categoryId, productId: "alternative-soap",
    count: 1, date: a.date, status: "planned", manual: true,
    updatedAt: todayISO() + "T12:00:00.000Z",
  }];
  saveMissionSelection(state, a.taskId, state.mission.id);
  return state;
}

function unrelatedPendingSelection() {
  const state = twoItemShoppingState();
  const b = state.mission.plan.find((item) => item.categoryId === "cleaner");
  state.customProducts.push({
    ...structuredClone(state.customProducts[1]), id: "alternative-cleaner",
    name: "Alternative cleaner", barcode: "alternative-cleaner", price: 300,
  });
  state.tasks.push({
    id: b.taskId, categoryId: b.categoryId, productId: "alternative-cleaner",
    count: b.count, date: b.date, status: "planned", manual: true,
    updatedAt: todayISO() + "T12:00:00.000Z",
  });
  const a = state.customProducts.find((item) => item.id === "alternative-soap");
  a.price = 800;
  a.pack = 250;
  a.name = "Renamed live product";
  return state;
}

test("date-only preview and helper keep the target frozen without confirming an unrelated legacy selection", () => {
  const state = unrelatedPendingSelection();
  const a = state.mission.plan.find((item) => item.categoryId === "soap");
  const b = state.mission.plan.find((item) => item.categoryId === "cleaner");
  const selection = structuredClone(state.tasks[0].missionSelection);
  const original = structuredClone(state);
  const edit = { id: a.taskId, date: addDays(a.date, 1), status: "postponed" };
  assert.equal(taskList(state).every((task) => !task.issue), true);
  assert.throws(() => taskPurchase(state, b.taskId, todayISO(), "mission"), /confirmation/);
  const preview = previewTaskChange(state, edit, todayISO(), "mission");
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, selection.cost);
  assert.equal(preview.after.cost, selection.cost);
  assert.equal(preview.after.totalCost, selection.cost);
  assert.equal(preview.after.date, edit.date);
  assert.equal(preview.after.count, selection.task.count);
  assert.deepEqual(preview.nextState.tasks.find((task) => task.id === b.taskId), original.tasks[1]);
  assert.deepEqual(preview.nextState.tasks.find((task) => task.id === a.taskId).missionSelection, selection);
  const purchase = taskPurchase(preview.nextState, a.taskId, todayISO(), "mission");
  assert.equal(purchase.pack, selection.pack);
  assert.equal(purchase.quantity, selection.quantity);
  assert.equal(purchase.productName, selection.productName);
  for (const key of ["categories", "ledger", "prefs", "mission", "revision"])
    assert.deepEqual(preview.nextState[key], original[key]);
  assert.deepEqual(state, original);
  const direct = structuredClone(state);
  postponeMissionSelection(direct, edit);
  assert.deepEqual(direct.tasks, preview.nextState.tasks);
});

test("Shop previews and atomically saves only the dated target while an unrelated selection awaits confirmation", async (t) => {
  const state = unrelatedPendingSelection();
  const a = state.mission.plan.find((item) => item.categoryId === "soap");
  const b = state.mission.plan.find((item) => item.categoryId === "cleaner");
  const original = structuredClone(state);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  ui.get(`#missionPanel-review [data-postpone-task="${a.taskId}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), false);
  assert.match(ui.get("#taskPreview").textContent, /Only this confirmed purchase is compared/);
  assert.match(ui.get("#taskPreview").textContent, /£4\.00/);
  assert.doesNotMatch(ui.get("#taskPreview").textContent, /Whole plan|£8\.00|Alternative cleaner/);
  assert.ok(ui.get("#taskPreview").textContent.includes(a.date));
  assert.ok(ui.get("#taskPreview").textContent.includes(addDays(a.date, 1)));
  assert.deepEqual(await rawState(factory), original);
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  const changed = saved.tasks.find((task) => task.id === a.taskId);
  assert.equal(changed.date, addDays(a.date, 1));
  assert.equal(changed.status, "postponed");
  assert.deepEqual(changed.missionSelection, original.tasks[0].missionSelection);
  assert.deepEqual(saved.tasks.find((task) => task.id === b.taskId), original.tasks[1]);
  for (const key of ["categories", "ledger", "prefs", "mission"])
    assert.deepEqual(saved[key], original[key]);
  assert.equal(saved.revision, original.revision + 1);
  assert.equal(ui.get(`[data-complete-task="${a.taskId}"]`).disabled, false);
  assert.throws(() => taskPurchase(saved, b.taskId, todayISO(), "mission"), /confirmation/);
});

test("date-only postponement still rejects its own unconfirmed choice or unknown frozen price", () => {
  for (const reason of ["unconfirmed", "unknown price"]) {
    const state = unrelatedPendingSelection();
    const a = state.mission.plan.find((item) => item.categoryId === "soap");
    if (reason === "unconfirmed") delete state.tasks[0].missionSelection;
    else state.tasks[0].missionSelection.cost = null;
    const original = structuredClone(state);
    const edit = { id: a.taskId, date: addDays(a.date, 1), status: "postponed" };
    const preview = previewTaskChange(state, edit, todayISO(), "mission");
    assert.equal(preview.valid, false, reason);
    assert.match(preview.issue, reason === "unconfirmed" ? /confirmation/ : /no longer matches/);
    assert.equal(preview.nextState, null);
    assert.throws(() => postponeMissionSelection(state, edit),
      reason === "unconfirmed" ? /confirmation/ : /no longer matches/);
    assert.deepEqual(state, original);
  }
});

test("real product or count changes marked postponed still reserve other confirmed purchase costs", () => {
  for (const reason of ["product", "count"]) {
    const state = twoItemShoppingState();
    state.prefs.budget = 1400;
    const a = state.mission.plan.find((item) => item.categoryId === "soap");
    state.customProducts.push({
      ...structuredClone(state.customProducts[0]), id: "expensive-soap", price: 600,
      name: "Expensive soap", barcode: "expensive-soap",
    });
    const original = structuredClone(state);
    const edit = {
      id: a.taskId, date: addDays(a.date, 1), status: "postponed",
      productId: reason === "product" ? "expensive-soap" : "alternative-soap",
      count: reason === "count" ? 2 : 1,
    };
    assert.equal(missionSelectionContext(state, a.taskId).reservedCost, 1000);
    const preview = previewTaskChange(state, edit, todayISO(), "mission");
    assert.equal(preview.valid, false, reason);
    assert.match(preview.issue, /budget/);
    assert.equal(preview.nextState, null);
    assert.deepEqual(state, original);
  }
});

test("real shopping changes still reject an unrelated unconfirmed selection", () => {
  const state = unrelatedPendingSelection();
  const a = state.mission.plan.find((item) => item.categoryId === "soap");
  const original = structuredClone(state);
  assert.throws(() => previewTaskChange(state, {
    id: a.taskId, productId: "alternative-soap", count: 2,
    date: addDays(a.date, 1), status: "postponed",
  }, todayISO(), "mission"), /confirmation/);
  assert.deepEqual(state, original);
});
