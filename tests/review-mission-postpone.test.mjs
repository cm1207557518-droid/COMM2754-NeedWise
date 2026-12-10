import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import { saveMissionSelection, taskList, taskPurchase } from "../src/household.js";
import {
  confirmMissionCheck, missionSummary, prepareMission, startMission,
  startMissionShopping,
} from "../src/mission.js";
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

function shoppingState() {
  const state = household();
  startMission(state);
  for (const check of missionSummary(state).checks)
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state);
  startMissionShopping(state);
  assert.equal(state.mission.plan[0].count, 2);
  assert.equal(state.mission.plan[0].cost, 1000);
  return state;
}

function alternative(state) {
  return {
    ...state.customProducts[0], id: "alternative-soap",
    name: "Alternative hand wash", barcode: "alternative-soap", price: 400,
  };
}

function savedAlternative(state) {
  const item = state.mission.plan[0];
  state.customProducts.push(alternative(state));
  state.tasks = [{
    id: item.taskId, categoryId: item.categoryId, productId: "alternative-soap",
    count: 1, date: item.date, status: "planned", manual: true,
    updatedAt: todayISO() + "T12:00:00.000Z",
  }];
  saveMissionSelection(state, item.taskId, state.mission.id);
  return state.tasks[0].missionSelection;
}

function postpone(state) {
  const item = state.mission.plan[0];
  const purchase = taskPurchase(state, item.taskId, todayISO(), "mission");
  return previewTaskChange(state, {
    id: item.taskId, date: addDays(purchase.task.date, 1), status: "postponed",
  }, todayISO(), "mission");
}

function assertNoPurchaseChanges(before, after) {
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(after.ledger, before.ledger);
  assert.deepEqual(after.prefs, before.prefs);
  assert.deepEqual(after.mission, before.mission);
  assert.equal(after.revision, before.revision);
}

test("confirmed postponement keeps saved alternative price, pack, count and immutable selection", () => {
  const state = shoppingState();
  const selection = structuredClone(savedAlternative(state));
  const product = state.customProducts.find((item) => item.id === "alternative-soap");
  product.price = 500;
  product.pack = 250;
  product.name = "Renamed catalogue product";
  const original = structuredClone(state);
  const preview = postpone(state);
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, 400);
  assert.equal(preview.after.cost, 400);
  assert.equal(preview.before.count, 1);
  assert.equal(preview.after.count, 1);
  assert.equal(preview.after.productName, selection.productName);
  const task = preview.nextState.tasks.find((item) => item.id === selection.task.id);
  assert.equal(task.date, addDays(selection.task.date, 1));
  assert.equal(task.status, "postponed");
  assert.deepEqual(task.missionSelection, selection);
  const purchase = taskPurchase(preview.nextState, task.id, todayISO(), "mission");
  assert.equal(purchase.pack, 100);
  assert.equal(purchase.quantity, 100);
  assert.equal(purchase.cost, 400);
  assertNoPurchaseChanges(state, preview.nextState);
  assert.deepEqual(state, original);
});

test("confirmed postponement freezes the original two packs when live recommendations switch product and count", () => {
  const state = shoppingState();
  const item = structuredClone(state.mission.plan[0]);
  state.tasks = [];
  state.categories[0].stock = 60;
  state.customProducts = [alternative(state)];
  const liveTask = taskList(state)[0];
  assert.equal(liveTask.productId, "alternative-soap");
  assert.equal(liveTask.count, 1);
  const original = structuredClone(state);
  const preview = postpone(state);
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, 1000);
  assert.equal(preview.after.cost, 1000);
  assert.equal(preview.after.count, 2);
  const purchase = taskPurchase(preview.nextState, item.taskId, todayISO(), "mission");
  assert.equal(purchase.task.productId, item.productId);
  assert.equal(purchase.task.count, item.count);
  assert.equal(purchase.pack, item.pack);
  assert.equal(purchase.quantity, item.count * item.pack);
  assert.equal(purchase.cost, item.cost);
  assert.ok(purchase.task.missionSelection);
  assertNoPurchaseChanges(state, preview.nextState);
  assert.deepEqual(state, original);
});

test("confirmed postponement stays available when live recommendations no longer contain the task", () => {
  const state = shoppingState();
  state.tasks = [];
  state.categories[0].stock = 1000;
  assert.equal(taskList(state).length, 0);
  const preview = postpone(state);
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, 1000);
  assert.equal(preview.after.cost, 1000);
  assert.equal(preview.after.count, 2);
  assertNoPurchaseChanges(state, preview.nextState);
});

test("confirmed postponement retains a verifiable legacy count and its confirmed unit price", () => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  state.tasks = [{
    id: item.taskId, categoryId: item.categoryId, productId: item.productId,
    count: 3, date: addDays(item.date, 1), status: "planned", manual: true,
    updatedAt: todayISO() + "T12:00:00.000Z",
  }];
  state.customProducts[0].price = 900;
  const preview = postpone(state);
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, 1500);
  assert.equal(preview.after.cost, 1500);
  assert.equal(preview.after.count, 3);
  const purchase = taskPurchase(preview.nextState, item.taskId, todayISO(), "mission");
  assert.equal(purchase.task.date, addDays(item.date, 2));
  assert.equal(purchase.quantity, 300);
  assert.equal(purchase.cost, 1500);
  assert.equal(state.tasks[0].missionSelection, undefined);
  assertNoPurchaseChanges(state, preview.nextState);
});

test("postponement does not confirm a legacy product change or bypass budget and duplicate-purchase guards", () => {
  for (const reason of ["legacy", "budget", "duplicate"]) {
    const state = shoppingState();
    const item = state.mission.plan[0];
    state.tasks = [];
    if (reason === "legacy") {
      state.customProducts.push(alternative(state));
      state.tasks.push({
        id: item.taskId, categoryId: item.categoryId, productId: "alternative-soap",
        count: 1, date: item.date, status: "planned", manual: true,
        updatedAt: todayISO() + "T12:00:00.000Z",
      });
    } else if (reason === "budget") state.prefs.budget = item.cost - 1;
    else state.ledger.push({
      kind: "purchase", categoryId: item.categoryId, missionId: state.mission.id,
      date: todayISO(), cost: 0,
    });
    const original = structuredClone(state);
    const preview = previewTaskChange(state, {
      id: item.taskId, date: addDays(item.date, 1), status: "postponed",
    }, todayISO(), "mission");
    assert.equal(preview.valid, false, reason);
    assert.match(preview.issue, reason === "legacy" ? /confirmation/ : reason === "budget" ? /budget/ : /already recorded/);
    assert.equal(preview.nextState, null);
    assert.equal(preview.before.cost, item.cost);
    assert.equal(preview.after.cost, item.cost);
    assert.deepEqual(state, original);
  }
});

test("ordinary task postponement continues to use the current plan without adding a mission selection", () => {
  const state = household();
  const task = taskList(state)[0];
  state.customProducts[0].price = 400;
  const preview = previewTaskChange(state, {
    id: task.id, date: addDays(task.date, 1), status: "postponed",
  });
  assert.equal(preview.valid, true, preview.issue);
  assert.equal(preview.before.cost, 800);
  assert.equal(preview.after.cost, 800);
  const updated = preview.nextState.tasks.find((item) => item.id === task.id);
  assert.equal(updated.status, "postponed");
  assert.equal(updated.missionSelection, undefined);
  assertNoPurchaseChanges(state, preview.nextState);
});

test("Shop previews and atomically saves the same frozen alternative after a catalogue price change", async (t) => {
  const state = shoppingState();
  const selection = structuredClone(savedAlternative(state));
  state.customProducts.find((item) => item.id === "alternative-soap").price = 500;
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  ui.get(`#missionPanel-review [data-postpone-task="${selection.task.id}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), false);
  assert.match(ui.get("#taskPreview").textContent, /£4\.00/);
  assert.doesNotMatch(ui.get("#taskPreview").textContent, /£5\.00/);
  assert.deepEqual(await rawState(factory), state);
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  const task = saved.tasks.find((item) => item.id === selection.task.id);
  assert.equal(task.date, addDays(selection.task.date, 1));
  assert.equal(task.status, "postponed");
  assert.deepEqual(task.missionSelection, selection);
  assert.equal(taskPurchase(saved, task.id, todayISO(), "mission").cost, 400);
  assert.deepEqual(saved.categories, state.categories);
  assert.deepEqual(saved.ledger, state.ledger);
  assert.deepEqual(saved.prefs, state.prefs);
  assert.deepEqual(saved.mission, state.mission);
  const button = ui.get(`[data-complete-task="${task.id}"]`);
  assert.equal(button.dataset.purchaseSource, "mission");
  assert.equal(button.disabled, false);
});

test("Shop can postpone an original confirmed task even when the live task list is empty", async (t) => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  state.tasks = [];
  state.categories[0].stock = 1000;
  assert.equal(taskList(state).length, 0);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  ui.get(`#missionPanel-review [data-postpone-task="${item.taskId}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.match(ui.get("#taskPreview").textContent, /£10\.00/);
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  const purchase = taskPurchase(saved, item.taskId, todayISO(), "mission");
  assert.equal(purchase.task.date, addDays(item.date, 1));
  assert.equal(purchase.task.count, 2);
  assert.equal(purchase.cost, 1000);
  assert.deepEqual(saved.mission, state.mission);
  assert.equal(ui.get(`[data-complete-task="${item.taskId}"]`).disabled, false);
});
