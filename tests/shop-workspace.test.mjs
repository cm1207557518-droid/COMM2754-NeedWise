import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { todayISO } from "../src/engine.js";
import { catalogue, taskPurchase } from "../src/household.js";
import { mount, rawState, prepareShop } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories = [{ ...state.categories[0], stock: 0, stockDate: todayISO(),
    daily: 10, safetyStock: 0, stockMethod: "measured" }];
  Object.assign(state.prefs, { horizon: 7, nextShoppingDate: todayISO(), budget: 2000,
    monthlyBudget: 2000, fragranceFree: false, excludedBrands: [], excludedIngredients: [] });
  state.customProducts = [
    { id: "small", name: "Small refill", category: "toothpaste", pack: 100, price: 100,
      brand: "Local", fragrance: "no", ingredients: [], ingredientsKnown: true, discount: 0,
      eco: "unknown", priceType: "snapshot", priceDate: todayISO(), source: "Shop label", barcode: "SMALL" },
    { id: "large", name: "Large refill", category: "toothpaste", pack: 200, price: 180,
      brand: "Local", fragrance: "no", ingredients: [], ingredientsKnown: true, discount: 0,
      eco: "unknown", priceType: "snapshot", priceDate: todayISO(), source: "Shop label", barcode: "LARGE" },
  ];
  return state;
}

test("the old planning URL opens one Shop with exactly three tabs and one task dialog", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#shop-setup");
  assert.equal(ui.window.location.hash, "#shopping");
  assert.equal(ui.get("#crumb").textContent, "Shop");
  assert.equal(ui.document.querySelectorAll('.mission-progress [role="tab"]').length, 3);
  assert.equal(ui.document.querySelectorAll("#taskDialog").length, 1);
  assert.equal(ui.document.querySelector('[data-page="shop-setup"]'), null);
  assert.equal(ui.document.querySelector('.mission-other-suggestions, .candidate-sort'), null);
  for (const id of ["checks", "review", "date"]) ui.get(`#missionTab-${id}`).click();
  assert.deepEqual(await rawState(factory), before);
  assert.equal(ui.document.querySelectorAll(".mission-stage.done").length, 0);
});

test("comparison is item-specific, paged on mobile and saved before the updated list is confirmed", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, household());
  const ui = await mount(t, factory, "#shopping", (window) => { window.innerWidth = 390; });
  await prepareShop(ui);
  const before = await rawState(factory);
  const id = before.mission.plan[0].taskId;
  ui.get(`[data-mission-edit="${id}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.document.querySelectorAll('#taskProducts [data-page-item]:not([hidden])').length, 1);
  assert.equal(ui.document.querySelector('#taskProducts [data-complete-task], #taskProducts .candidate-sort'), null);
  assert.equal(ui.document.querySelector('#taskForm select[name="productId"]'), null);
  const cards = [...ui.document.querySelectorAll('#taskProducts [data-page-item]')];
  const selectedIndex = cards.findIndex((card) => card.querySelector('[aria-pressed="true"]'));
  assert.equal(cards.length, catalogue(before).filter((product) => product.category === "toothpaste").length);
  assert.equal(cards[selectedIndex].hidden, false);
  assert.equal(ui.get('#taskProducts [data-workspace-pager] [role="status"]').textContent,
    `Page ${selectedIndex + 1} of ${cards.length}`);
  assert.deepEqual(await rawState(factory), before);
  while (ui.get('[data-task-product="large"]').closest('[hidden]'))
    ui.get('[data-workspace-pager="task-products"] [data-workspace-page="1"]').click();
  ui.get('[data-task-product="large"]').click();
  ui.fill("count", 2, "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  const edited = await rawState(factory);
  assert.deepEqual(edited.categories, before.categories);
  assert.deepEqual(edited.ledger, before.ledger);
  assert.equal(edited.prefs.budget, before.prefs.budget);
  assert.deepEqual(edited.mission.plan, before.mission.plan);
  assert.equal(ui.document.querySelector('[data-mission-action="shop"]'), null);
  assert.equal(ui.document.activeElement.dataset.missionEdit, id);
  ui.get('#missionPanel-review [data-mission-action="prepare"]').click();
  await ui.settled();
  const confirmed = await rawState(factory);
  assert.equal(confirmed.mission.plan[0].productId, "large");
  assert.equal(confirmed.mission.plan[0].count, 2);
  assert.equal(confirmed.mission.plan[0].cost, 360);
  assert.equal(confirmed.ledger.length, 0);
  const url = ui.window.location.hash;
  ui.get('[data-mission-action="shop"]').click();
  await ui.settled();
  assert.equal(ui.window.location.hash, url);
  assert.equal((await rawState(factory)).mission.stage, "shopping");
});

test("a shopping replacement is displayed and purchased from its saved selection without a second buying flow", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, household());
  const ui = await mount(t, factory, "#shopping");
  await prepareShop(ui, true);
  const before = await rawState(factory);
  const id = before.mission.plan[0].taskId;
  ui.get(`[data-mission-edit="${id}"]`).click();
  ui.get('[data-task-product="large"]').click();
  ui.fill("count", 2, "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(factory);
  const purchase = taskPurchase(saved, id, todayISO(), "mission");
  assert.equal(purchase.productName, "Large refill");
  assert.equal(purchase.quantity, 400);
  assert.equal(purchase.cost, 360);
  assert.deepEqual(saved.ledger, before.ledger);
  assert.equal(ui.get('.mission-current-choice').textContent,
    `Current selection: 2 × Large refill · £3.60 on ${todayISO()}`);
  ui.get(`[data-complete-task="${id}"]`).click();
  await ui.settled();
  const bought = await rawState(factory);
  assert.equal(bought.ledger.length, 1);
  assert.equal(bought.ledger[0].productId, "large");
  assert.equal(bought.ledger[0].quantity, 400);
  assert.equal(bought.ledger[0].cost, 360);
  assert.equal(bought.categories[0].stock, 400);
  assert.equal(bought.prefs.budget, before.prefs.budget - 360);
  assert.equal(ui.document.querySelector(`[data-complete-task="${id}"]`), null);
});
