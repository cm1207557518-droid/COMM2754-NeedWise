import test from "node:test";
import assert from "node:assert/strict";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import * as sourceHousehold from "../src/household.js";
import * as publishedHousehold from "../docs/assets/household.js";
import * as sourcePlanning from "../src/planning.js";
import * as publishedPlanning from "../docs/assets/planning.js";
import * as sourceMission from "../src/mission.js";
import * as publishedMission from "../docs/assets/mission.js";

function putBackState(mission, { price = 500, targetNotBought = true, otherNotBought = false } = {}) {
  const state = initialState();
  const date = todayISO();
  state.setupCompleted = true;
  state.categories = ["active-preview", "put-back-preview"].map((id) => ({
    id, name: id, unit: "ml", stock: 10, stockDate: date,
    stockMethod: "measured", packSize: 100, daily: 5, priority: 3,
    history: [], observations: [], safetyStock: 0,
  }));
  state.prefs = { ...state.prefs, budget: 1000, monthlyBudget: 5000,
    horizon: 14, nextShoppingDate: date, shoppingDay: -1, shoppingFrequency: 7 };
  state.customProducts = state.categories.map((category, index) => ({
    id: "local-" + category.id, category: category.id, name: "Original " + category.name,
    pack: 100, price: index === 0 ? 400 : 500, fragrance: "no",
    barcode: "local-" + category.id, ingredients: [], ingredientsKnown: true,
    discount: 0, brand: "Local", eco: "unknown", source: "Checked local price",
    priceDate: date, priceType: "snapshot",
  }));
  mission.startMission(state);
  for (const check of mission.missionSummary(state).checks)
    mission.confirmMissionCheck(state, check.categoryId);
  mission.prepareMission(state);
  mission.startMissionShopping(state);
  const [active, target] = state.categories.map((category) =>
    state.mission.plan.find((item) => item.categoryId === category.id));
  state.tasks = state.mission.plan.map((item) => {
    const task = { id: item.taskId, categoryId: item.categoryId, productId: item.productId,
      count: item.count, date: item.date, status: "postponed", manual: true,
      updatedAt: addDays(date, -1) + "T12:00:00.000Z" };
    task.missionSelection = { missionId: item === target ? "legacy-trip" : state.mission.id,
      task: { id: task.id, categoryId: task.categoryId, productId: task.productId,
        count: task.count, date: task.date },
      productName: item.productName, pack: item.pack, unit: item.unit,
      quantity: item.count * item.pack, cost: item.cost };
    return task;
  });
  state.mission.unavailableCategoryIds = [
    ...(targetNotBought ? [target.categoryId] : []),
    ...(otherNotBought ? [active.categoryId] : []),
  ];
  state.customProducts.find((product) => product.id === target.productId).price = price;
  const edit = { id: target.taskId, productId: target.productId, count: target.count,
    date: target.date, status: "planned" };
  return { state, active, target, edit, date };
}

for (const [label, household, planning, mission] of [
  ["source", sourceHousehold, sourcePlanning, sourceMission],
  ["published", publishedHousehold, publishedPlanning, publishedMission],
]) {
  test(`${label}: putting back an unchanged item increases only the active-list total`, () => {
    const { state, active, target, edit, date } = putBackState(mission);
    const original = structuredClone(state);
    const preview = planning.previewTaskChange(state, edit, date, "confirmation");
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.before.cost, 500);
    assert.equal(preview.after.cost, 500);
    assert.equal(preview.before.totalCost, 400);
    assert.equal(preview.after.totalCost, 900);
    assert.equal(preview.before.budgetRemaining, 600);
    assert.equal(preview.after.budgetRemaining, 100);
    assert.equal(preview.before.productName, target.productName);
    assert.equal(preview.before.count, target.count);
    assert.equal(preview.before.date, target.date);
    assert.equal(preview.nextState.mission.unavailableCategoryIds.includes(target.categoryId), false);
    assert.deepEqual(preview.nextState.tasks.find((task) => task.id === active.taskId),
      original.tasks.find((task) => task.id === active.taskId));
    assert.equal(household.taskPurchase(preview.nextState, target.taskId, date, "mission").cost, 500);
    assert.deepEqual(preview.nextState.ledger, original.ledger);
    assert.deepEqual(preview.nextState.categories, original.categories);
    assert.deepEqual(state, original);
  });

  test(`${label}: a newly confirmed price preserves the frozen item comparison at the budget boundary`, () => {
    const { state, target, edit, date } = putBackState(mission, { price: 600 });
    const product = state.customProducts.find((item) => item.id === target.productId);
    product.name = "Current catalogue target";
    product.pack = 250;
    const original = structuredClone(state);
    const preview = planning.previewTaskChange(state, edit, date, "confirmation");
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.before.cost, 500);
    assert.equal(preview.before.productName, target.productName);
    assert.equal(preview.after.cost, 600);
    assert.equal(preview.after.productName, product.name);
    assert.equal(preview.before.totalCost, 400);
    assert.equal(preview.after.totalCost, 1000);
    assert.equal(preview.before.budgetRemaining, 600);
    assert.equal(preview.after.budgetRemaining, 0);
    assert.equal(household.taskPurchase(preview.nextState, target.taskId, date, "mission").quantity, 250);
    assert.deepEqual(state, original);
  });

  test(`${label}: a rejected put-back candidate keeps the active baseline and over-budget total`, () => {
    const { state, edit, date } = putBackState(mission, { price: 700 });
    const original = structuredClone(state);
    const preview = planning.previewTaskChange(state, edit, date, "confirmation");
    assert.equal(preview.valid, false);
    assert.match(preview.issue, /budget/);
    assert.equal(preview.nextState, null);
    assert.equal(preview.before.cost, 500);
    assert.equal(preview.before.totalCost, 400);
    assert.equal(preview.before.budgetRemaining, 600);
    assert.equal(preview.after.cost, 700);
    assert.equal(preview.after.totalCost, 1100);
    assert.equal(preview.after.budgetRemaining, -100);
    assert.deepEqual(state, original);
  });

  test(`${label}: an already active target stays in both whole-list totals`, () => {
    const { state, edit, date } = putBackState(mission, { price: 600, targetNotBought: false });
    const original = structuredClone(state);
    const preview = planning.previewTaskChange(state, edit, date, "confirmation");
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.before.totalCost, 900);
    assert.equal(preview.after.totalCost, 1000);
    assert.equal(preview.before.budgetRemaining, 100);
    assert.equal(preview.after.budgetRemaining, 0);
    assert.deepEqual(state, original);
  });

  test(`${label}: other not-bought items remain excluded when the target is put back`, () => {
    const { state, active, target, edit, date } = putBackState(mission, { otherNotBought: true });
    const original = structuredClone(state);
    const preview = planning.previewTaskChange(state, edit, date, "confirmation");
    assert.equal(preview.valid, true, preview.issue);
    assert.equal(preview.before.cost, 500);
    assert.equal(preview.before.totalCost, 0);
    assert.equal(preview.after.totalCost, 500);
    assert.equal(preview.before.budgetRemaining, 1000);
    assert.equal(preview.after.budgetRemaining, 500);
    assert.deepEqual(preview.nextState.mission.unavailableCategoryIds, [active.categoryId]);
    assert.equal(household.taskPurchase(preview.nextState, target.taskId, date, "mission").cost, 500);
    assert.deepEqual(preview.nextState.ledger, original.ledger);
    assert.deepEqual(state, original);
  });
}
