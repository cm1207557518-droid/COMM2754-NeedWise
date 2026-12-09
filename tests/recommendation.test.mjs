import test from "node:test";
import assert from "node:assert/strict";
import { initialState } from "../src/storage.js";
import { currentPlan, catalogue, recommendationCatalogue, taskList, modifyTask } from "../src/household.js";
import { compareProduct } from "../src/recommendation.js";
import { candidateDetails, predict, todayISO } from "../src/engine.js";

const product = (id, price, brand = "Other") => ({ id, category: "toothpaste", name: id, pack: 100, price, brand, fragrance: "no", eco: "yes", ingredients: ["Water"], ingredientsKnown: true, barcode: id, discount: 0, priceType: "snapshot", priceDate: todayISO(), source: "Test label" });
function fixture() {
  const state = initialState();
  state.categories = [{ ...state.categories[0], stock: 0, daily: 10, history: [], observations: [], safetyStock: 0, stockDate: todayISO() }];
  Object.assign(state.prefs, { horizon: 10, budget: 1000, monthlyBudget: 1000, mode: "balanced", priceWeight: 100, needWeight: 0, preferenceWeight: 0, ecoWeight: 0, preferredBrands: ["Favourite"] });
  state.customProducts = [product("cheap", 100), product("favourite", 200, "Favourite")];
  return state;
}

test("custom weights visibly change an equally covering product while keeping exact budget", () => {
  const state = fixture();
  assert.equal(currentPlan(state)[0].choice.product.id, "cheap");
  state.prefs.priceWeight = 0; state.prefs.preferenceWeight = 100;
  assert.equal(currentPlan(state)[0].choice.product.id, "favourite");
  assert.ok(currentPlan(state)[0].choice.cost <= state.prefs.budget);
});

test("snapshot products replace demo candidates without removing lookup or manual records", () => {
  const state = fixture();
  assert.deepEqual(recommendationCatalogue(state).map((item) => item.id), ["cheap", "favourite"]);
  assert.ok(catalogue(state).length > 2);
  state.prefs.excludedBrands = ["Other", "Favourite"];
  assert.equal(currentPlan(state)[0].choice.product, null);
});

test("packaging contributions need the opt-in and unknown ingredients cannot pass exclusions", () => {
  const state = fixture();
  Object.assign(state.prefs, { ecoWeight: 100, priceWeight: 0, ecoPackaging: false });
  let choices = candidateDetails(predict(state.categories[0], state.prefs), state.customProducts, state.prefs);
  assert.equal(choices[0].contributions.eco, 0);
  state.prefs.ecoPackaging = true;
  choices = candidateDetails(predict(state.categories[0], state.prefs), state.customProducts, state.prefs);
  assert.equal(choices[0].contributions.eco, 1);
  state.prefs.excludedIngredients = ["Parfum"];
  state.customProducts.forEach((item) => { item.ingredientsKnown = false; });
  assert.equal(currentPlan(state)[0].choice.product, null);
});

test("scan comparison pre-fills a reviewed replacement but never writes household records", () => {
  const state = fixture();
  const before = structuredClone(state);
  const comparison = compareProduct(state, "favourite");
  assert.equal(comparison.current.product.id, "cheap");
  assert.equal(comparison.scanned.cost, 200);
  assert.equal(comparison.scanned.count, 1);
  assert.equal(comparison.scanned.coverage, 1);
  assert.equal(comparison.scanned.extra, 0);
  assert.equal(comparison.canPreviewReplacement, true);
  assert.equal(comparison.replacement.productId, "favourite");
  assert.deepEqual(state, before);
});

test("a tight remaining allowance and a no-need forecast cannot become an automatic scan purchase", () => {
  const state = fixture(); state.prefs.budget = 50;
  assert.equal(compareProduct(state, "favourite").canPreviewReplacement, false);
  state.categories[0].stock = 500;
  assert.equal(compareProduct(state, "favourite").canPreviewReplacement, false);
  assert.equal(state.ledger.length, 0);
});

test("shopping comparison uses frozen task prices rather than newly edited catalogue prices", () => {
  const state = fixture();
  const task = taskList(state)[0];
  modifyTask(state, { id: task.id, productId: "cheap", count: 1, date: todayISO() });
  state.mission = { id: "trip", stage: "shopping", plan: [{ taskId: task.id, categoryId: "toothpaste", productId: "cheap", productName: "Confirmed item", pack: 100, count: 1, cost: 80, date: todayISO() }], unavailableCategoryIds: [] };
  state.customProducts[0].price = 300;
  const before = structuredClone(state);
  const comparison = compareProduct(state, "favourite");
  assert.equal(comparison.current.cost, 80);
  assert.equal(comparison.current.priceBasis, "confirmed-shopping-list");
  assert.equal(comparison.taskSource, "mission");
  assert.equal(comparison.canPreviewReplacement, false);
  assert.deepEqual(state, before);
});
