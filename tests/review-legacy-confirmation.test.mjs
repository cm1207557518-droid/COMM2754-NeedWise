import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import * as sourceHousehold from "../src/household.js";
import * as publishedHousehold from "../docs/assets/household.js";
import * as sourcePlanning from "../src/planning.js";
import * as publishedPlanning from "../docs/assets/planning.js";
import * as sourceMission from "../src/mission.js";
import * as publishedMission from "../docs/assets/mission.js";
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
  sourceMission.startMission(state);
  for (const check of sourceMission.missionSummary(state).checks)
    sourceMission.confirmMissionCheck(state, check.categoryId);
  sourceMission.prepareMission(state);
  sourceMission.startMissionShopping(state);
  state.tasks = state.mission.plan.map((item) => {
    const task = { id: item.taskId, categoryId: item.categoryId, productId: item.productId,
      count: item.count, date: item.date, status: "postponed", manual: true,
      updatedAt: addDays(todayISO(), -1) + "T12:00:00.000Z" };
    task.missionSelection = { missionId: "legacy-trip",
      task: { id: task.id, categoryId: task.categoryId, productId: task.productId,
        count: task.count, date: addDays(task.date, -1) },
      productName: "Unknown older price", pack: 50, unit: "ml",
      quantity: task.count * 50, cost: 1 };
    return task;
  });
  return state;
}

function items(state) {
  return ["soap", "cleaner"].map((id) => state.mission.plan.find((item) => item.categoryId === id));
}

function editFor(state, item) {
  const task = state.tasks.find((entry) => entry.id === item.taskId);
  return { id: task.id, productId: task.productId, count: task.count,
    date: task.date, status: "planned" };
}

function reviewed(planning, state, item, edit = editFor(state, item)) {
  return planning.previewTaskChange(state, edit, todayISO(), "confirmation");
}

function reviewButton(ui, id) {
  return ui.get(`[data-edit-task="${id}"][data-confirm-mission-task="true"]`);
}

function freeze(state, item, cost = item.cost, pending = false) {
  const task = state.tasks.find((entry) => entry.id === item.taskId);
  const snapshot = { missionId: state.mission.id,
    task: { id: task.id, categoryId: task.categoryId, productId: task.productId,
      count: task.count, date: task.date },
    productName: "Checked frozen " + item.categoryId, pack: item.pack, unit: item.unit,
    quantity: item.count * item.pack, cost };
  task[pending ? "pendingMissionSelection" : "missionSelection"] = snapshot;
  return snapshot;
}

for (const [label, household, planning, mission] of [
  ["source", sourceHousehold, sourcePlanning, sourceMission],
  ["published", publishedHousehold, publishedPlanning, publishedMission],
]) {
  test(`${label}: two unknown legacy snapshots can be explicitly confirmed one at a time`, () => {
    const state = legacyShoppingState();
    const [a, b] = items(state);
    const original = structuredClone(state);
    const first = reviewed(planning, state, a);
    assert.equal(first.valid, true, first.issue);
    assert.equal(first.confirmation, true);
    assert.equal(first.estimatedReservations, true);
    assert.equal(first.after.totalCost, a.cost + b.cost);
    assert.deepEqual(state, original);
    assert.deepEqual(first.nextState.tasks.find((task) => task.id === b.taskId), original.tasks[1]);
    assert.throws(() => household.taskPurchase(first.nextState, b.taskId, todayISO(), "mission"), /another trip/);
    const second = reviewed(planning, first.nextState, b);
    assert.equal(second.valid, true, second.issue);
    assert.equal(second.estimatedReservations, false);
    for (const item of [a, b]) {
      const purchase = household.taskPurchase(second.nextState, item.taskId, todayISO(), "mission");
      assert.equal(purchase.cost, item.cost);
      assert.equal(purchase.quantity, item.count * item.pack);
      household.completeTask(second.nextState, item.taskId, todayISO(), "mission");
      const event = second.nextState.ledger.find((entry) => entry.categoryId === item.categoryId);
      assert.equal(event.cost, purchase.cost);
      assert.equal(event.quantity, purchase.quantity);
    }
    assert.equal(second.nextState.ledger.length, 2);
    assert.throws(() => household.completeTask(second.nextState, a.taskId, todayISO(), "mission"), /already recorded/);
  });

  test(`${label}: candidate plus all active reservations must fit the budget exactly`, () => {
    for (const difference of [0, -1]) {
      const state = legacyShoppingState();
      const [a, b] = items(state);
      state.prefs.budget = a.cost + b.cost + difference;
      const original = structuredClone(state);
      const preview = reviewed(planning, state, a);
      assert.equal(preview.valid, difference === 0, preview.issue);
      if (difference < 0) {
        assert.match(preview.issue, /budget/);
        assert.equal(preview.nextState, null);
      }
      assert.deepEqual(state, original);
    }
  });

  test(`${label}: other confirmed selections keep actual frozen costs after catalogue changes`, () => {
    const state = legacyShoppingState();
    const [a, b] = items(state);
    const frozen = structuredClone(freeze(state, b, b.cost + 50));
    const product = state.customProducts.find((entry) => entry.id === b.productId);
    product.price = 1900;
    product.pack = 333;
    const original = structuredClone(state);
    const preview = reviewed(planning, state, a);
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.after.totalCost, a.cost + frozen.cost);
    assert.equal(preview.estimatedReservations, false);
    assert.deepEqual(preview.nextState.tasks.find((task) => task.id === b.taskId).missionSelection, frozen);
    assert.deepEqual(state, original);
  });

  test(`${label}: unknown reservations use the confirmed plan, never old snapshots or current catalogues`, () => {
    const state = legacyShoppingState();
    const [a, b] = items(state);
    state.tasks.find((task) => task.id === b.taskId).missionSelection.cost = 99999;
    state.customProducts.find((product) => product.id === b.productId).price = 999;
    const original = structuredClone(state);
    const context = household.missionSelectionContext(state, a.taskId, todayISO(), "confirmation");
    assert.equal(context.reservedCost, b.cost);
    assert.equal(context.reservedPurchases[0].estimated, true);
    assert.equal(context.reservedPurchases[0].quantity, b.count * b.pack);
    const preview = reviewed(planning, state, a);
    assert.equal(preview.valid, true, preview.issue);
    assert.deepEqual(preview.nextState.tasks.find((task) => task.id === b.taskId), original.tasks[1]);
    assert.deepEqual(state, original);
  });

  test(`${label}: invalid confirmed-plan estimates cannot bypass integer and quantity checks`, () => {
    for (const damage of [
      (item) => { item.cost = 0.5; }, (item) => { item.cost = -1; },
      (item) => { item.count = 0; }, (item) => { item.pack = 0; },
      (item) => { item.unit = "wrong"; },
    ]) {
      const state = legacyShoppingState();
      const [a, b] = items(state);
      damage(b);
      const original = structuredClone(state);
      assert.throws(() => household.missionSelectionContext(state, a.taskId, todayISO(), "confirmation"), /valid quantity and cost/);
      assert.deepEqual(state, original);
    }
  });

  test(`${label}: recorded and explicitly not-bought rows do not reserve an active purchase twice`, () => {
    for (const outcome of ["recorded", "not bought"]) {
      const state = legacyShoppingState();
      const [a, b] = items(state);
      if (outcome === "recorded") state.ledger.push({ id: "recorded-cleaner", kind: "purchase",
        missionId: state.mission.id, categoryId: b.categoryId, date: todayISO(), cost: b.cost, quantity: 100 });
      else state.mission.unavailableCategoryIds.push(b.categoryId);
      const context = household.missionSelectionContext(state, a.taskId, todayISO(), "confirmation");
      assert.equal(context.reservedCost, 0);
      assert.equal(reviewed(planning, state, a).valid, true);
    }
  });

  test(`${label}: duplicate-ledger and completed targets are never given a confirmation shortcut`, () => {
    for (const outcome of ["recorded", "completed"]) {
      const state = legacyShoppingState();
      const [a] = items(state);
      if (outcome === "recorded") state.ledger.push({ id: "recorded-soap", kind: "purchase",
        missionId: state.mission.id, categoryId: a.categoryId, date: todayISO(), cost: a.cost, quantity: 100 });
      else state.tasks.find((task) => task.id === a.taskId).status = "completed";
      const original = structuredClone(state);
      assert.equal(household.missionSelectionNeedsConfirmation(state, a.taskId), false);
      assert.throws(() => reviewed(planning, state, a), /selection changed/);
      assert.throws(() => household.saveMissionSelection(state, a.taskId, state.mission.id, todayISO(), "confirmation"), /already.*recorded/);
      assert.throws(() => household.taskPurchase(state, a.taskId, todayISO(), "mission"), /already.*recorded/);
      assert.deepEqual(state, original);
    }
  });

  test(`${label}: review and put back confirms unchanged product and count without mutating the source`, () => {
    const state = legacyShoppingState();
    const [a] = items(state);
    mission.setMissionUnavailable(state, a.categoryId);
    const original = structuredClone(state);
    assert.throws(() => mission.setMissionUnavailable(state, a.categoryId, false), /another trip/);
    assert.deepEqual(state, original);
    const preview = reviewed(planning, state, a);
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.nextState.mission.unavailableCategoryIds.includes(a.categoryId), false);
    assert.equal(preview.nextState.tasks.find((task) => task.id === a.taskId).missionSelection.missionId, state.mission.id);
    assert.equal(household.taskPurchase(preview.nextState, a.taskId, todayISO(), "mission").cost, a.cost);
    assert.deepEqual(state, original);
    assert.deepEqual(preview.nextState.ledger, original.ledger);
    assert.deepEqual(preview.nextState.categories, original.categories);
  });

  test(`${label}: frozen pending and current put-back prices still reserve the whole active list`, () => {
    for (const pending of [true, false]) {
      for (const sufficient of [true, false]) {
        const state = legacyShoppingState();
        const [a, b] = items(state);
        freeze(state, a);
        const frozen = structuredClone(freeze(state, b, b.cost, pending));
        state.mission.unavailableCategoryIds.push(b.categoryId);
        state.customProducts.find((product) => product.id === b.productId).price = 1900;
        state.prefs.budget = a.cost + b.cost - (sufficient ? 0 : 1);
        const original = structuredClone(state);
        assert.equal(household.missionSelectionNeedsConfirmation(state, b.taskId), false);
        if (sufficient) {
          mission.setMissionUnavailable(state, b.categoryId, false);
          assert.equal(household.taskPurchase(state, b.taskId, todayISO(), "mission").cost, frozen.cost);
          assert.deepEqual(state.tasks.find((task) => task.id === b.taskId).missionSelection, frozen);
        } else {
          assert.throws(() => mission.setMissionUnavailable(state, b.categoryId, false), /budget/);
          assert.deepEqual(state, original);
        }
      }
    }
  });

  test(`${label}: ordinary true mission edits remain strict about other unknown selections`, () => {
    const state = legacyShoppingState();
    const [a] = items(state);
    freeze(state, a);
    const original = structuredClone(state);
    assert.throws(() => planning.previewTaskChange(state,
      { ...editFor(state, a), count: a.count + 1 }, todayISO(), "mission"), /another trip/);
    assert.throws(() => household.saveMissionSelection(state, a.taskId, state.mission.id), /another trip/);
    assert.deepEqual(state, original);
  });

  test(`${label}: invalid review inputs and later price changes never contaminate the original or displayed candidate`, () => {
    const state = legacyShoppingState();
    const [a] = items(state);
    const original = structuredClone(state);
    for (const edit of [
      { ...editFor(state, a), count: 0.5 }, { ...editFor(state, a), productId: "missing-product" },
      { ...editFor(state, a), date: "2026-02-30" },
    ]) {
      const preview = reviewed(planning, state, a, edit);
      assert.equal(preview.valid, false);
      assert.equal(preview.nextState, null);
      assert.deepEqual(state, original);
    }
    const preview = reviewed(planning, state, a);
    const snapshot = structuredClone(preview.nextState.tasks.find((task) => task.id === a.taskId).missionSelection);
    state.customProducts[0].price = 1900;
    state.customProducts[0].pack = 250;
    assert.deepEqual(preview.nextState.tasks.find((task) => task.id === a.taskId).missionSelection, snapshot);
    assert.equal(household.taskPurchase(preview.nextState, a.taskId, todayISO(), "mission").cost, snapshot.cost);
  });

  test(`${label}: raw legacy tasks missing from the live task list remain explicitly reviewable`, () => {
    const state = legacyShoppingState();
    const [a] = items(state);
    const task = state.tasks.find((entry) => entry.id === a.taskId);
    a.taskId = "imported-legacy-soap";
    task.id = a.taskId;
    task.missionSelection.task.id = a.taskId;
    assert.equal(household.taskList(state).some((entry) => entry.id === a.taskId), false);
    const original = structuredClone(state);
    assert.equal(household.missionSelectionNeedsConfirmation(state, a.taskId), true);
    const preview = reviewed(planning, state, a);
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(household.taskPurchase(preview.nextState, a.taskId, todayISO(), "mission").cost, a.cost);
    assert.deepEqual(state, original);
  });
}

test("Shop shows review actions and saves two legacy confirmations without a not-bought workaround", async (t) => {
  const state = legacyShoppingState();
  const [a, b] = items(state);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  for (const item of [a, b]) {
    const button = reviewButton(ui, item.taskId);
    assert.equal(button.textContent.trim(), "Review & confirm");
    assert.equal(ui.get(`[data-complete-task="${item.taskId}"]`).disabled, true);
  }
  reviewButton(ui, a.taskId).click();
  assert.match(ui.get("#taskTitle").textContent, /Review & confirm/);
  assert.match(ui.get("#taskPreview").textContent, /Whole plan \(estimate\)|current-plan estimates/);
  assert.match(ui.get("#taskPreview").textContent, /No purchase is recorded/);
  assert.deepEqual(await rawState(factory), state);
  ui.submit("#taskForm");
  await ui.settled();
  const first = await rawState(factory);
  assert.equal(first.revision, state.revision + 1);
  assert.equal(ui.get(`[data-complete-task="${a.taskId}"]`).disabled, false);
  assert.equal(ui.get(`[data-complete-task="${b.taskId}"]`).disabled, true);
  assert.throws(() => sourceHousehold.taskPurchase(first, b.taskId, todayISO(), "mission"), /another trip/);
  reviewButton(ui, b.taskId).click();
  ui.submit("#taskForm");
  await ui.settled();
  const second = await rawState(factory);
  assert.equal(second.revision, state.revision + 2);
  for (const item of [a, b]) {
    assert.equal(ui.get(`[data-complete-task="${item.taskId}"]`).disabled, false);
    assert.equal(sourceHousehold.taskPurchase(second, item.taskId, todayISO(), "mission").cost, item.cost);
  }
  assert.deepEqual(second.ledger, state.ledger);
  assert.deepEqual(second.categories, state.categories);
});

test("Shop review and put back keeps not-bought state on cancel, then confirms unchanged terms atomically", async (t) => {
  const state = legacyShoppingState();
  const [a] = items(state);
  sourceMission.setMissionUnavailable(state, a.categoryId);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  assert.equal(ui.document.querySelector(`[data-mission-available="${a.categoryId}"]`), null);
  const button = reviewButton(ui, a.taskId);
  assert.equal(button.textContent.trim(), "Review & put back");
  button.click();
  ui.get("#taskDialog [data-close]").click();
  assert.deepEqual(await rawState(factory), state);
  reviewButton(ui, a.taskId).click();
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.mission.unavailableCategoryIds.includes(a.categoryId), false);
  assert.equal(saved.tasks.find((task) => task.id === a.taskId).count, a.count);
  assert.equal(saved.tasks.find((task) => task.id === a.taskId).productId, a.productId);
  assert.equal(saved.tasks.find((task) => task.id === a.taskId).missionSelection.missionId, saved.mission.id);
  assert.equal(saved.revision, state.revision + 1);
  assert.deepEqual(saved.ledger, state.ledger);
  assert.deepEqual(saved.categories, state.categories);
});

test("Shop keeps an invalid review draft and the complete source household unchanged", async (t) => {
  const state = legacyShoppingState();
  const [a] = items(state);
  sourceMission.setMissionUnavailable(state, a.categoryId);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  reviewButton(ui, a.taskId).click();
  ui.fill("count", 0, "#taskForm");
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), true);
  ui.submit("#taskForm");
  await ui.settled();
  assert.deepEqual(await rawState(factory), state);
  assert.equal(ui.get("#taskDialog").open, true);
});

test("Shop transaction abort preserves unknown snapshot and not-bought flag without partial confirmation", async (t) => {
  const state = legacyShoppingState();
  const [a] = items(state);
  sourceMission.setMissionUnavailable(state, a.categoryId);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  reviewButton(ui, a.taskId).click();
  const originalPut = IDBObjectStore.prototype.put;
  const failure = t.mock.method(IDBObjectStore.prototype, "put", function (...args) {
    const request = originalPut.apply(this, args);
    request.addEventListener("success", () => this.transaction.abort(), { once: true });
    return request;
  });
  ui.submit("#taskForm");
  await ui.settled();
  failure.mock.restore();
  assert.deepEqual(await rawState(factory), state);
  assert.equal(ui.get("#taskDialog").open, true);
  assert.match(ui.status(), /cancelled|abort|save/i);
});

test("Shop offers raw legacy task review even when current recommendations no longer contain its id", async (t) => {
  const state = legacyShoppingState();
  const [a] = items(state);
  const task = state.tasks.find((entry) => entry.id === a.taskId);
  task.id = a.taskId = "imported-legacy-soap";
  task.missionSelection.task.id = a.taskId;
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  reviewButton(ui, a.taskId).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), false);
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(sourceHousehold.taskPurchase(await rawState(factory), a.taskId, todayISO(), "mission").cost, a.cost);
});

test("ordinary task editing of a not-bought legacy row stays deferred rather than confirming and restoring it", async (t) => {
  const state = legacyShoppingState();
  const [a] = items(state);
  sourceMission.setMissionUnavailable(state, a.categoryId);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  const ordinaryEdit = reviewButton(ui, a.taskId);
  ordinaryEdit.removeAttribute("data-confirm-mission-task");
  ordinaryEdit.click();
  assert.equal(ui.get("#taskTitle").textContent, "Compare & change");
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  const task = saved.tasks.find((entry) => entry.id === a.taskId);
  assert.equal(saved.mission.unavailableCategoryIds.includes(a.categoryId), true);
  assert.equal(task.pendingMissionSelection.missionId, saved.mission.id);
  assert.deepEqual(task.missionSelection, state.tasks.find((entry) => entry.id === a.taskId).missionSelection);
  assert.deepEqual(saved.ledger, state.ledger);
});
