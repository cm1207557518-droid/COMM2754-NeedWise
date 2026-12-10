import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { mount, rawState, until } from "./dom-helper.mjs";
import { initialState } from "../src/storage.js";
import { todayISO } from "../src/engine.js";

function fixture() {
  const state = initialState();
  state.categories = [{ ...state.categories[0], stock: 0, daily: 10, history: [], observations: [], safetyStock: 0, stockDate: todayISO() }];
  Object.assign(state.prefs, { horizon: 10, budget: 1000, monthlyBudget: 1000, mode: "lowest-cost" });
  state.customProducts = [100, 200].map((price, index) => ({ id: `real-${index}`, category: "toothpaste", name: `Checked product ${index}`, pack: 100, price, fragrance: "no", brand: "Label Brand", ingredients: ["Water"], ingredientsKnown: true, eco: "unknown", barcode: `REAL-${index}`, discount: 0, priceType: "snapshot", priceDate: todayISO(), source: "Label" }));
  return state;
}

test("calendar scenario saves and edits in place and restores a stable keyboard target", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  const ui = await mount(t, factory, "#calendar");
  ui.get("[data-add-scenario]").focus(); ui.get("[data-add-scenario]").click();
  assert.equal(ui.get("#scenarioDialog").open, true);
  assert.equal(ui.get('#scenarioForm [name="multiplier"]').value, "4");
  ui.fill("label", "Guests", "#scenarioForm");
  ui.submit("#scenarioForm"); await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.prefs.adjustments[0].scenarioType, "visitors");
  assert.ok(ui.document.activeElement.hasAttribute("data-add-scenario"));
  ui.get(`.calendar-day[data-calendar-date="${todayISO()}"]`).click();
  ui.get('[data-calendar-tab="scenarios"]').click();
  ui.get("[data-edit-scenario]").click();
  ui.fill("scenarioType", "away", "#scenarioForm");
  assert.equal(ui.get('#scenarioForm [name="multiplier"]').value, "0");
  assert.equal(ui.get('#scenarioForm [name="multiplier"]').readOnly, true);
  ui.submit("#scenarioForm"); await ui.settled();
  assert.equal((await rawState(factory)).prefs.adjustments.length, 1);
  assert.equal((await rawState(factory)).prefs.adjustments[0].multiplier, 0);
  assert.equal(ui.document.activeElement.dataset.editScenario, saved.prefs.adjustments[0].id);
});

test("invalid scenario dates keep the modal open without changing stored scenarios", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  const ui = await mount(t, factory, "#calendar");
  ui.get("[data-add-scenario]").click();
  ui.fill("label", "Guests", "#scenarioForm");
  ui.fill("end", "2020-01-01", "#scenarioForm");
  ui.submit("#scenarioForm");
  assert.equal(ui.get("#scenarioDialog").open, true);
  assert.equal(ui.get("#scenarioError").hidden, false);
  assert.equal((await rawState(factory)).prefs.adjustments.length, 0);
});

test("editing weights selects custom mode while an explicit priority choice remains available", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  const ui = await mount(t, factory, "#settings");
  ui.get('[data-preference-tab="products"]').click();
  ui.fill("priceWeight", 90, "#settingsForm");
  assert.equal(ui.get('#settingsForm [name="mode"]').value, "balanced");
  ui.submit("#settingsForm"); await ui.settled();
  assert.equal((await rawState(factory)).prefs.mode, "balanced");
  assert.equal(ui.document.querySelectorAll('[data-preference-tab][role="tab"]').length, 3);
  assert.equal(ui.document.querySelectorAll('[data-workspace="routines"] [role="tab"]').length, 2);
  ui.get('[data-preference-tab="household"]').click();
  ui.fill("mode", "minimal-waste", "#settingsForm");
  ui.submit("#settingsForm"); await ui.settled();
  assert.equal((await rawState(factory)).prefs.mode, "minimal-waste");
});

test("public data only pre-fills an unconfirmed draft; save requires reviewed unit and price", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  const code = "3600550578041";
  const payload = { code, status: 1, product: { code, product_name: "Public wash", brands: "Label Brand", quantity: "250 ml", ingredients_text: "Water, Glycerin", labels_tags: [] } };
  const ui = await mount(t, factory, "#lookup", (window) => { window.fetch = async () => new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } }); });
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", code, "#lookupForm"); ui.submit("#lookupForm");
  ui.get("[data-query-public]").click();
  await until(() => !ui.get("#publicProductDraft").hidden, "public draft");
  assert.equal(ui.get('#productForm [name="productName"]').value, "Public wash");
  assert.equal(ui.get('#productForm [name="price"]').value, "");
  assert.equal(ui.get('#productForm [name="ingredientsKnown"]').checked, false);
  assert.equal((await rawState(factory)).customProducts.length, 2);
  ui.fill("category", "toothpaste", "#productForm");
  assert.equal(ui.get('#productForm [name="pack"]').value, "250");
  ui.fill("price", "3.20", "#productForm");
  ui.fill("source", "Shop label", "#productForm");
  ui.submit("#productForm");
  assert.equal((await rawState(factory)).customProducts.length, 2);
  ui.fill("detailsConfirmed", true, "#productForm");
  ui.submit("#productForm"); await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.customProducts.length, 3);
  assert.equal(saved.customProducts[2].price, 320);
  assert.equal(saved.customProducts[2].ingredientsKnown, false);
  assert.equal(saved.ledger.length, 0);
  assert.equal(ui.get("#barcodeDialog").open, true);
  assert.ok(ui.get("#scanComparisonTitle"));
});

test("closing or changing a scan discards a late external response without overwriting another product", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  let finish;
  const code = "3600550578041";
  const ui = await mount(t, factory, "#lookup", (window) => { window.fetch = () => new Promise((resolve) => { finish = resolve; }); });
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", code, "#lookupForm"); ui.submit("#lookupForm");
  ui.get("[data-query-public]").click();
  ui.get("#barcodeDialog [data-close-capture]").click();
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "REAL-0", "#lookupForm"); ui.submit("#lookupForm");
  finish(new Response(JSON.stringify({ code, status: 1, product: { code, product_name: "Late data" } }), { headers: { "content-type": "application/json" } }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ui.get('#lookupForm [name="barcode"]').value, "REAL-0");
  assert.equal(ui.get("#publicProductDraft").hidden, true);
  assert.equal((await rawState(factory)).customProducts.length, 2);
});

test("scan replacement opens a populated preview and only confirmation changes the task", async (t) => {
  const factory = new IDBFactory(); await rawState(factory, fixture());
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "REAL-1", "#lookupForm"); ui.submit("#lookupForm");
  ui.get("[data-use-scan]").click();
  assert.equal(ui.get("#barcodeDialog").open, false);
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.get('#taskForm [name="productId"]').value, "real-1");
  assert.equal((await rawState(factory)).tasks.length, 0);
  ui.submit("#taskForm"); await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.tasks[0].productId, "real-1");
  assert.equal(saved.ledger.length, 0);
  assert.equal(saved.categories[0].stock, 0);
});
