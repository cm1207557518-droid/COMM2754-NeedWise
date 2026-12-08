import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../docs/assets/storage.js";
import { addDays, todayISO } from "../docs/assets/engine.js";
import { mount, rawState, until } from "./dom-helper.mjs";

function fixture() {
  const state = initialState();
  state.categories = [
    {
      id: "soap",
      name: "Hand wash",
      unit: "ml",
      stock: 10,
      stockDate: todayISO(),
      daily: 10,
      priority: 3,
      history: [],
      observations: [],
      safetyStock: 5,
    },
  ];
  state.prefs = {
    ...state.prefs,
    budget: 1000,
    horizon: 7,
    shoppingDay: -1,
    shoppingFrequency: 7,
  };
  state.customProducts = [
    {
      id: "local-soap",
      category: "soap",
      name: "My local soap",
      pack: 100,
      price: 100,
      fragrance: "no",
      barcode: "5901234123457",
      ingredients: [],
      ingredientsKnown: true,
      discount: 0,
      brand: "Local",
      eco: "unknown",
      source: "My receipt",
      priceDate: todayISO(),
      priceType: "snapshot",
    },
  ];
  return state;
}

async function record(ui, kind, quantity, fields = {}) {
  ui.get('[data-record="soap"]').click();
  ui.fill("kind", kind, "#recordForm");
  ui.fill("quantity", quantity, "#recordForm");
  for (const [name, value] of Object.entries(fields))
    ui.fill(name, value, "#recordForm");
  ui.submit("#recordForm");
  await ui.settled();
}

test("product lookup pre-fills an actual purchase and saves its product, cost and stock event", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "5901234123457", "#lookupForm");
  ui.submit("#lookupForm");
  ui.get('[data-record-product="local-soap"]').click();
  assert.equal(ui.window.location.hash, "#inventory");
  assert.equal(ui.get('#recordForm [name="kind"]').value, "purchase");
  assert.equal(ui.get('#recordForm [name="quantity"]').value, "100");
  assert.equal(Number(ui.get('#recordForm [name="cost"]').value), 1);
  ui.submit("#recordForm");
  await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.categories[0].stock, 110);
  assert.equal(saved.ledger[0].productId, "local-soap");
  assert.equal(saved.ledger[0].cost, 100);
  assert.equal(saved.prefs.budget, before.prefs.budget - 100);
});

test("unknown ingredients do not produce a positive lookup recommendation when exclusions need that information", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  before.customProducts[0].ingredientsKnown = false;
  before.prefs.excludedIngredients = ["fragrance"];
  await rawState(factory, before);
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "5901234123457", "#lookupForm");
  ui.submit("#lookupForm");
  assert.match(ui.get("#lookupResult").textContent, /Information is missing/);
  assert.doesNotMatch(
    ui.get("#lookupResult").textContent,
    /Potentially relevant/,
  );
  ui.nav("shopping");
  assert.doesNotMatch(
    ui.document.querySelector(".plan-product-name")?.textContent || "",
    /My local soap/,
  );
});

test("UPC-A and its EAN-13 representation find the same local product; users can sort candidate prices", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  before.customProducts[0].barcode = "036000291452";
  await rawState(factory, before);
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "0036000291452", "#lookupForm");
  ui.submit("#lookupForm");
  assert.match(ui.get("#lookupResult").textContent, /My local soap/);
  ui.nav("shopping");
  ui.change(".candidate-sort", "price");
  const prices = [...ui.document.querySelectorAll(".candidate-row")].map(
    (row) => Number(row.dataset.price),
  );
  assert.deepEqual(
    prices,
    [...prices].sort((a, b) => a - b),
  );
});

test("create, correct and delete a household essential with auditable event history", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#inventory");
  ui.get("[data-add-item]").click();
  ui.fill("itemName", "Dishwasher tablets");
  ui.fill("unit", "tablets");
  ui.fill("stock", 12);
  ui.fill("daily", 1);
  ui.fill("safetyStock", 3);
  ui.fill("priority", 2);
  ui.submit();
  await ui.settled();
  let state = await rawState(ui.factory);
  const category = state.categories.find(
    (item) => item.name === "Dishwasher tablets",
  );
  assert.ok(category);
  assert.equal(category.safetyStock, 3);
  assert.equal(
    state.ledger.find((event) => event.categoryId === category.id).kind,
    "create",
  );
  ui.get(`[data-edit="${category.id}"]`).click();
  ui.fill("stock", 9);
  ui.submit();
  await ui.settled();
  state = await rawState(ui.factory);
  const correction = state.ledger.find(
    (event) => event.categoryId === category.id && event.kind === "correction",
  );
  assert.equal(correction.before, 12);
  assert.equal(correction.after, 9);
  ui.window.confirm = () => false;
  ui.get(`[data-delete-item="${category.id}"]`).click();
  assert.equal(
    (await rawState(ui.factory)).categories.some(
      (item) => item.id === category.id,
    ),
    true,
  );
  ui.window.confirm = () => true;
  ui.get(`[data-delete-item="${category.id}"]`).click();
  await ui.settled();
  state = await rawState(ui.factory);
  assert.equal(
    state.categories.some((item) => item.id === category.id),
    false,
  );
  assert.equal(
    state.ledger.find((event) => event.categoryId === category.id).kind,
    "delete",
  );
});

test("use, discard, correction and manual purchase record dates, actual amounts and spend", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, fixture());
  const ui = await mount(t, factory, "#inventory");
  await record(ui, "use", 4, { days: 2, note: "Two days measured" });
  let state = await rawState(factory);
  assert.equal(state.categories[0].stock, 6);
  assert.deepEqual(state.categories[0].observations, [
    { date: todayISO(), amount: 4, days: 2 },
  ]);
  await record(ui, "discard", 2);
  assert.equal((await rawState(factory)).categories[0].stock, 4);
  await record(ui, "correction", 8, { note: "Checked real bottle" });
  await record(ui, "purchase", 100, { cost: "2.50" });
  state = await rawState(factory);
  assert.equal(state.categories[0].stock, 108);
  assert.equal(state.prefs.budget, 750);
  assert.equal(state.categories[0].purchaseDate, todayISO());
  assert.deepEqual(state.ledger.map((event) => event.kind).sort(), [
    "correction",
    "discard",
    "purchase",
    "use",
  ]);
  assert.match(ui.get("tbody tr").textContent, /108\s+ml/);
});

test("negative inventory cannot be created by recording more usage than the recorded stock", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#inventory");
  await record(ui, "use", 100);
  assert.match(ui.status(), /cannot exceed/);
  assert.deepEqual(await rawState(factory), before);
  assert.equal(ui.get("#recordDialog").open, true);
  assert.equal(ui.get('#recordForm [name="quantity"]').value, "100");
});

test("household preferences, exclusions, four weights and all optimisation modes persist", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  for (const mode of ["lowest-cost", "preference-first", "minimal-waste"]) {
    ui.fill("mode", mode, "#settingsForm");
    ui.fill("householdSize", 2, "#settingsForm");
    ui.fill("shoppingDay", 5, "#settingsForm");
    ui.fill("shoppingFrequency", 14, "#settingsForm");
    ui.change('[name="preferredBrands"][value="Everyday Home"]', true);
    ui.change('[name="preferredBrands"][value="Gentle Home"]', true);
    ui.change('[name="excludedBrands"][value="Family Home"]', true);
    ui.change('[name="excludedIngredients"][value="Fragrance"]', true);
    ui.fill("ecoPackaging", true, "#settingsForm");
    for (const weight of [
      "priceWeight",
      "needWeight",
      "preferenceWeight",
      "ecoWeight",
    ])
      ui.fill(weight, 0, "#settingsForm");
    ui.submit("#settingsForm");
    await ui.settled();
    const saved = await rawState(ui.factory);
    assert.equal(saved.prefs.mode, mode);
    assert.equal(saved.prefs.householdSize, 2);
    assert.equal(saved.prefs.shoppingDay, 5);
    assert.equal(saved.prefs.shoppingFrequency, 14);
    assert.deepEqual(saved.prefs.preferredBrands, ["Everyday Home", "Gentle Home"]);
    assert.deepEqual(saved.prefs.excludedBrands, ["Family Home"]);
    assert.deepEqual(saved.prefs.excludedIngredients, ["Fragrance"]);
    assert.equal(saved.prefs.ecoPackaging, true);
  }
  ui.nav("shopping");
  assert.equal(ui.get("#planMode").value, "minimal-waste");
  ui.change("#planMode", "lowest-cost");
  await ui.settled();
  assert.equal((await rawState(ui.factory)).prefs.mode, "lowest-cost");
});

test("task edits, postponing, rejecting, restoring and confirming affect the real plan once", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#shopping");
  const id = ui.get("[data-edit-task]").dataset.editTask;
  ui.get("[data-edit-task]").click();
  ui.fill("productId", "local-soap", "#taskForm");
  ui.fill("count", 2, "#taskForm");
  ui.fill("date", addDays(todayISO(), 2), "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(factory)).tasks.find((task) => task.id === id).count,
    2,
  );
  assert.match(ui.get(".plan-card").textContent, /2 × My local soap/);
  ui.get(`[data-postpone-task="${id}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(factory)).tasks.find((task) => task.id === id).date,
    addDays(todayISO(), 3),
  );
  ui.get(`[data-reject-task="${id}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  assert.match(ui.get(".plan-card").textContent, /Skipped by you/);
  ui.get(`[data-restore-task="${id}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(factory)).tasks.some((task) => task.id === id),
    false,
  );
  ui.get(`[data-edit-task="${id}"]`).click();
  ui.fill("productId", "local-soap", "#taskForm");
  ui.fill("count", 1, "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  const oldButton = ui.get(`[data-complete-task="${id}"]`);
  oldButton.click();
  await ui.settled();
  let after = await rawState(factory);
  assert.equal(after.categories[0].stock, 110);
  assert.equal(after.prefs.budget, 900);
  assert.equal(
    after.ledger.filter((event) => event.kind === "purchase").length,
    1,
  );
  oldButton.click();
  after = await rawState(factory);
  assert.equal(after.categories[0].stock, 110);
  assert.equal(
    after.ledger.filter((event) => event.kind === "purchase").length,
    1,
  );
});

test("calendar day, week and month views and planned-refill switch expose different forecasts", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, fixture());
  const ui = await mount(t, factory, "#calendar");
  assert.equal(ui.document.querySelectorAll(".calendar-day").length, 42);
  const future = addDays(todayISO(), 3);
  ui.get(`[data-calendar-date="${future}"]`).click();
  ui.change("#includePlanned", false);
  const noRefill = ui.get(".selected-stock").textContent;
  ui.change("#includePlanned", true);
  assert.notEqual(ui.get(".selected-stock").textContent, noRefill);
  ui.get('[data-calendar-view="week"]').click();
  assert.equal(ui.document.querySelectorAll(".calendar-day").length, 7);
  ui.get('[data-calendar-view="day"]').click();
  assert.equal(ui.document.querySelectorAll(".calendar-day").length, 1);
  ui.get('[data-calendar-view="month"]').click();
  assert.equal(ui.document.querySelectorAll(".calendar-day").length, 42);
  assert.equal(
    await rawState(factory).then((state) => state.ledger.length),
    0,
    "Calendar trial does not record a purchase",
  );
});

test("dated travel scenario changes consumption prediction and can be removed", async (t) => {
  const factory = new IDBFactory();
  const state = fixture();
  state.categories[0].stock = 100;
  await rawState(factory, state);
  const ui = await mount(t, factory, "#settings");
  ui.fill("label", "Family holiday", "#adjustmentForm");
  ui.fill("start", todayISO(), "#adjustmentForm");
  ui.fill("end", addDays(todayISO(), 7), "#adjustmentForm");
  ui.fill("multiplier", 0, "#adjustmentForm");
  ui.submit("#adjustmentForm");
  await ui.settled();
  assert.equal(
    (await rawState(factory)).prefs.adjustments[0].label,
    "Family holiday",
  );
  ui.nav("calendar");
  ui.get(`[data-calendar-date="${addDays(todayISO(), 7)}"]`).click();
  ui.change("#includePlanned", false);
  assert.match(ui.get(".selected-stock").textContent, /100\s+ml/);
  ui.nav("settings");
  ui.get("[data-remove-adjustment]").click();
  await ui.settled();
  assert.deepEqual((await rawState(factory)).prefs.adjustments, []);
});

test("unknown scanned text can become a reviewed local product without treating unknown attributes as safe", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, fixture());
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.fill("barcode", "4006381333931", "#lookupForm");
  ui.submit("#lookupForm");
  assert.match(
    ui.get("#lookupResult").textContent,
    /No match in your local catalogue/,
  );
  const fields = {
    barcode: "4006381333931",
    productName: "New soap",
    category: "soap",
    brand: "",
    pack: 200,
    price: "2.00",
    fragrance: "unknown",
    eco: "unknown",
    source: "Checked local shop",
  };
  for (const [name, value] of Object.entries(fields))
    ui.fill(name, value, "#productForm");
  ui.submit("#productForm");
  await ui.settled();
  const added = (await rawState(factory)).customProducts.find(
    (product) => product.barcode === "4006381333931",
  );
  assert.ok(added);
  assert.equal(added.fragrance, "unknown");
  assert.equal(added.ingredientsKnown, false);
  ui.nav("settings");
  ui.fill("fragranceFree", true, "#settingsForm");
  ui.submit("#settingsForm");
  await ui.settled();
  ui.nav("lookup");
  ui.fill("barcode", added.barcode, "#lookupForm");
  ui.submit("#lookupForm");
  assert.match(ui.get("#lookupResult").textContent, /Unknown/);
  assert.match(
    ui.get("#lookupResult").textContent,
    /Does not meet your fragrance-free/,
  );
});

test("camera unavailable leaves manual and image entry available without writing data", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, fixture());
  const ui = await mount(t, factory, "#lookup");
  ui.get('[data-open-capture="barcode"]').click();
  ui.get("#startScanner").click();
  await until(
    () => /unavailable|manual/i.test(ui.get("#scannerStatus").textContent),
    "camera fallback message",
  );
  assert.ok(ui.get("#barcodeImage"));
  assert.ok(ui.get('#lookupForm [name="barcode"]'));
  assert.equal((await rawState(factory)).ledger.length, 0);
});

test("preferences show business choices without reset, deletion or JSON controls", async (t) => {
  const factory = new IDBFactory();
  const before = fixture();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  assert.equal(ui.document.querySelector("#clearData"), null);
  assert.equal(ui.document.querySelector("#resetData"), null);
  assert.equal(ui.document.querySelector("#exportData"), null);
  assert.deepEqual(await rawState(factory), before);
});
