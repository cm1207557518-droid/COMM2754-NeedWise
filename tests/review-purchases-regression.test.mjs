import { test } from "node:test";
import assert from "node:assert/strict";
import { todayISO } from "../src/engine.js";
import { initialState } from "../src/storage.js";
import {
  catalogue,
  completeTask,
  missionSelectionContext,
  saveMissionSelection,
  taskPurchase,
} from "../src/household.js";
import { previewTaskChange } from "../src/planning.js";

function shoppingState(budget = 1000) {
  const state = initialState();
  const date = todayISO();
  const template = catalogue(state).find((product) => product.category === "soap");
  state.categories = ["a", "b"].map((id, index) => ({
    id,
    name: `Essential ${id}`,
    unit: "ml",
    stock: 0,
    daily: 1,
    stockDate: date,
    stockMethod: "measured",
    priority: 3 - index,
    history: [],
    observations: [],
    safetyStock: 0,
  }));
  state.prefs = {
    ...state.prefs,
    budget,
    monthlyBudget: budget,
    horizon: 7,
    nextShoppingDate: date,
    fragranceFree: false,
    preferredBrands: [],
    excludedBrands: [],
    excludedIngredients: [],
  };
  state.customProducts = state.categories.map((category, index) => ({
    ...template,
    id: `review-${category.id}`,
    category: category.id,
    name: `Confirmed ${category.id}`,
    pack: 100,
    price: index === 0 ? 600 : 400,
    priceType: "snapshot",
    priceDate: date,
  }));
  state.tasks = [];
  state.ledger = [];
  state.mission = {
    id: "review-shop",
    stage: "shopping",
    startedAt: date,
    shoppingDate: date,
    note: "",
    checks: [],
    checkCategoryIds: [],
    unavailableCategoryIds: [],
    completedAt: null,
    plan: state.customProducts.map((product) => ({
      taskId: `auto-${product.category}-0`,
      categoryId: product.category,
      name: `Essential ${product.category}`,
      unit: "ml",
      productId: product.id,
      productName: product.name,
      count: 1,
      pack: product.pack,
      cost: product.price,
      date,
    })),
  };
  return state;
}

function legacyTask(state, edit = {}) {
  const item = state.mission.plan[1];
  return {
    id: item.taskId,
    categoryId: item.categoryId,
    productId: item.productId,
    count: 2,
    date: item.date,
    status: "planned",
    manual: true,
    updatedAt: new Date().toISOString(),
    ...edit,
  };
}

test("a validated legacy count edit keeps its choice and the original product terms", () => {
  const state = shoppingState(2000);
  const original = structuredClone(state.mission.plan[1]);
  state.tasks = [legacyTask(state)];
  state.customProducts[1] = {
    ...state.customProducts[1],
    name: "Later catalogue name",
    price: 900,
    pack: 250,
  };
  const beforePreview = structuredClone(state);
  const purchase = taskPurchase(state, original.taskId, todayISO(), "mission");

  assert.equal(purchase.task.count, 2);
  assert.equal(purchase.productName, original.productName);
  assert.equal(purchase.pack, 100);
  assert.equal(purchase.quantity, 200);
  assert.equal(purchase.cost, 800);
  assert.equal(purchase.task.missionSelection.missionId, state.mission.id);
  assert.deepEqual(state, beforePreview);
  completeTask(state, original.taskId, todayISO(), "mission");
  assert.equal(state.ledger[0].quantity, 200);
  assert.equal(state.ledger[0].cost, 800);
  assert.equal(state.categories[1].stock, 200);
  assert.equal(state.prefs.budget, 1200);
  assert.equal(state.tasks[0].count, 2);
  assert.equal(state.tasks[0].missionSelection.cost, 800);
  assert.deepEqual(state.mission.plan[1], original);
});

test("legacy edits with unknown provenance require confirmation instead of reverting", () => {
  for (const edit of [
    { manual: false },
    { updatedAt: "" },
    { productId: "different-product" },
    { pendingMissionSelection: { missionId: "older-shop" } },
  ]) {
    const state = shoppingState(2000);
    const task = legacyTask(state, edit);
    state.tasks = [task];
    const beforePreview = structuredClone(state);

    assert.throws(() => taskPurchase(state, task.id, todayISO(), "mission"), /confirmation/);
    assert.deepEqual(state, beforePreview);
  }
});

test("legacy task fields are validated before a purchase snapshot is used", () => {
  for (const edit of [{ count: "2" }, { count: 0 }, { count: 101 }, { date: "invalid" }]) {
    const state = shoppingState(2000);
    const task = legacyTask(state, edit);
    state.tasks = [task];
    const beforePurchase = structuredClone(state);

    assert.throws(() => completeTask(state, task.id, todayISO(), "mission"), /matches its task/);
    assert.deepEqual(state, beforePurchase);
  }
});

test("a shopping edit cannot discard another confirmed row to fit the budget", () => {
  const state = shoppingState();
  const edit = { id: "auto-b-0", productId: "review-b", count: 2, date: todayISO(), status: "planned" };
  const beforePreview = structuredClone(state);
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(preview.valid, false);
  assert.match(preview.issue, /budget/);
  assert.equal(preview.before.totalCost, 1000);
  assert.equal(preview.after.cost, 800);
  assert.equal(preview.after.totalCost, 1400);
  assert.equal(preview.after.budgetRemaining, -400);
  assert.equal(preview.nextState, null);
  assert.deepEqual(state, beforePreview);

  const submitted = structuredClone(state);
  submitted.tasks = [legacyTask(submitted)];
  const beforeSave = structuredClone(submitted);
  assert.throws(() => saveMissionSelection(submitted, edit.id, submitted.mission.id), /budget/);
  assert.deepEqual(submitted, beforeSave);
});

test("shopping comparison and save reserve a valid newer snapshot rather than its catalogue price", () => {
  const state = shoppingState();
  const a = state.mission.plan[0];
  const task = legacyTask(state, {
    id: a.taskId, categoryId: a.categoryId, productId: a.productId, count: 1,
  });
  task.missionSelection = {
    missionId: state.mission.id,
    task: { id: task.id, categoryId: task.categoryId, productId: task.productId, count: task.count, date: task.date },
    productName: "Selection a",
    pack: 100,
    unit: "ml",
    quantity: 100,
    cost: 700,
  };
  state.tasks = [task];
  state.customProducts[0].price = 100;
  state.customProducts[1].price = 300;
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 1, date: todayISO(), status: "planned" };
  const context = missionSelectionContext(state, edit.id);
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(context.reservedCost, 700);
  assert.equal(context.validationState.prefs.budget, 300);
  assert.equal(preview.valid, true);
  assert.equal(preview.before.totalCost, 1100);
  assert.equal(preview.after.cost, 300);
  assert.equal(preview.after.totalCost, 1000);
  assert.equal(preview.after.budgetRemaining, 0);
  assert.deepEqual(state, beforePreview);
  assert.deepEqual(preview.nextState.prefs, state.prefs);
  assert.deepEqual(preview.nextState.mission.plan, state.mission.plan);
  saveMissionSelection(preview.nextState, edit.id, state.mission.id);
  assert.equal(taskPurchase(preview.nextState, edit.id, todayISO(), "mission").cost, 300);
  assert.deepEqual(preview.nextState.tasks.find((entry) => entry.id === a.taskId), task);
});

test("another validated legacy choice keeps its reserved confirmed cost", () => {
  const state = shoppingState(1600);
  const a = state.mission.plan[0];
  state.tasks = [legacyTask(state, {
    id: a.taskId, categoryId: a.categoryId, productId: a.productId,
  })];
  state.customProducts[0].price = 100;
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 2, date: todayISO(), status: "planned" };
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(missionSelectionContext(state, edit.id).reservedCost, 1200);
  assert.equal(preview.valid, false);
  assert.equal(preview.before.totalCost, 1600);
  assert.equal(preview.after.totalCost, 2000);
  assert.equal(preview.after.budgetRemaining, -400);
  assert.deepEqual(state, beforePreview);
});

test("recorded rows consume allowance once and are no longer reserved", () => {
  const state = shoppingState();
  completeTask(state, "auto-a-0", todayISO(), "mission");
  state.customProducts[1].price = 200;
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 2, date: todayISO(), status: "planned" };
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(missionSelectionContext(state, edit.id).reservedCost, 0);
  assert.equal(preview.valid, true);
  assert.equal(preview.after.totalCost, 400);
  assert.equal(preview.after.budgetRemaining, 0);
  assert.deepEqual(state, beforePreview);
  completeTask(preview.nextState, edit.id, todayISO(), "mission");
  assert.equal(preview.nextState.prefs.budget, 0);
  assert.equal(preview.nextState.ledger.reduce((sum, event) => sum + event.cost, 0), 1000);
});

test("only explicitly not-bought rows release their reservation", () => {
  const state = shoppingState();
  state.mission.unavailableCategoryIds = ["a"];
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 2, date: todayISO(), status: "planned" };
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(missionSelectionContext(state, edit.id).reservedCost, 0);
  assert.equal(preview.valid, true);
  assert.equal(preview.before.totalCost, 400);
  assert.equal(preview.after.totalCost, 800);
  assert.equal(preview.after.budgetRemaining, 200);
  assert.deepEqual(state, beforePreview);
});

test("shopping candidate validation keeps the monthly allowance and recorded spending", () => {
  const state = shoppingState();
  state.prefs.monthlyBudget = 900;
  state.ledger = [{ kind: "purchase", categoryId: "previous", date: todayISO(), quantity: 1, cost: 100 }];
  state.customProducts[1].price = 200;
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 1, date: todayISO(), status: "planned" };
  const context = missionSelectionContext(state, edit.id);
  const preview = previewTaskChange(state, edit, todayISO(), "mission");

  assert.equal(context.budget, 800);
  assert.equal(context.reservedCost, 600);
  assert.equal(context.validationState.prefs.budget, 200);
  assert.equal(preview.valid, true);
  assert.equal(preview.after.totalCost, 800);
  assert.equal(preview.after.budgetRemaining, 0);
  assert.deepEqual(state, beforePreview);
  assert.deepEqual(preview.nextState.prefs, state.prefs);
  assert.deepEqual(preview.nextState.ledger, state.ledger);
});

test("ordinary planning previews keep their existing optimizer behavior", () => {
  const state = shoppingState();
  const beforePreview = structuredClone(state);
  const edit = { id: "auto-b-0", productId: "review-b", count: 2, date: todayISO(), status: "planned" };
  const preview = previewTaskChange(state, edit);

  assert.equal(preview.valid, true);
  assert.equal(preview.after.totalCost, 800);
  assert.equal(preview.after.budgetRemaining, 200);
  assert.equal(preview.nextState.tasks.find((task) => task.id === edit.id).missionSelection, undefined);
  assert.deepEqual(state, beforePreview);
});
