import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import {
  setupChoices,
  setupHousehold,
  quickStockChange,
} from "../src/quick-entry.js";
import { renderSetupDialog } from "../src/quick-entry-view.js";

function setupInput(overrides = {}) {
  return {
    householdSize: 1,
    budget: 2500,
    nextShoppingDate: addDays(todayISO(), 3),
    items: [{ id: "toothpaste", packSize: 100, remaining: 0.5 }],
    replace: false,
    ...overrides,
  };
}

test("lightweight setup records a labelled proportion and keeps the original state and other essentials", () => {
  const original = initialState();
  const copy = structuredClone(original);
  const next = setupHousehold(original, setupInput());
  const toothpaste = next.categories.find((item) => item.id === "toothpaste");
  assert.deepEqual(original, copy);
  assert.equal(toothpaste.stock, 50);
  assert.equal(toothpaste.packSize, 100);
  assert.equal(toothpaste.stockMethod, "estimated");
  assert.equal(next.categories.length, original.categories.length);
  assert.equal(next.setupCompleted, true);
  assert.equal(next.prefs.nextShoppingDate, addDays(todayISO(), 3));
  assert.equal(next.ledger[0].kind, "correction");
  assert.match(next.ledger[0].note, /Setup estimate/);
  assert.deepEqual(
    next.categories.find((item) => item.id === "laundry"),
    original.categories.find((item) => item.id === "laundry"),
  );
});

test("replace setup removes only explicitly unselected essentials and retains their stock history", () => {
  const state = initialState();
  state.events.push({ date: todayISO(), message: "Earlier household event" });
  const next = setupHousehold(state, setupInput({ replace: true }));
  assert.deepEqual(
    next.categories.map((item) => item.id),
    ["toothpaste"],
  );
  assert.equal(
    next.ledger.filter((event) => event.kind === "delete").length,
    state.categories.length - 1,
  );
  assert.equal(
    next.events.some((event) => event.message === "Earlier household event"),
    true,
  );
  assert.equal(state.categories.length, 6);
});

test("an empty cupboard can use real template pack units without importing the demo stock", () => {
  const state = initialState();
  state.categories = [];
  assert.equal(
    setupChoices(state).find((item) => item.id === "toothpaste").packSize,
    75,
  );
  const next = setupHousehold(
    state,
    setupInput({ items: [{ id: "paper", packSize: 4, remaining: 0.25 }] }),
  );
  assert.equal(next.categories.length, 1);
  assert.equal(next.categories[0].stock, 1);
  assert.equal(next.categories[0].unit, "rolls");
  assert.equal(next.ledger[0].kind, "create");
});

test("custom essential units and dated actual history survive setup", () => {
  const state = initialState();
  state.categories = [
    {
      id: "custom",
      name: "Dishwasher tablets",
      unit: "tablets",
      stock: 12,
      daily: 1,
      priority: 2,
      history: [],
      observations: [{ date: todayISO(), amount: 2, days: 2 }],
      stockDate: todayISO(),
    },
  ];
  assert.equal(
    setupChoices(state).find((item) => item.id === "custom").packSize,
    12,
  );
  const next = setupHousehold(
    state,
    setupInput({
      householdSize: 2,
      items: [{ id: "custom", packSize: 30, remaining: 0.5 }],
    }),
  );
  assert.equal(next.categories[0].stock, 15);
  assert.equal(
    next.categories[0].daily,
    1,
    "Measured household usage is not silently doubled.",
  );
  assert.deepEqual(
    next.categories[0].observations,
    state.categories[0].observations,
  );
  assert.equal(next.categories[0].unit, "tablets");
});

test("invalid setup selections and amounts fail without changing the current household", () => {
  const state = initialState();
  const copy = structuredClone(state);
  for (const input of [
    setupInput({ items: [] }),
    setupInput({ items: [{ id: "toothpaste", packSize: 0, remaining: 0.5 }] }),
    setupInput({
      items: [{ id: "toothpaste", packSize: 100, remaining: 0.7 }],
    }),
    setupInput({ items: [{ id: "unknown", packSize: 100, remaining: 0.5 }] }),
    setupInput({ nextShoppingDate: addDays(todayISO(), -1) }),
    setupInput({ budget: 25.5 }),
  ])
    assert.throws(() => setupHousehold(state, input));
  assert.deepEqual(state, copy);
});

test("reopening setup can keep a multi-pack amount without resetting its date or measured label", () => {
  const state = initialState();
  state.setupCompleted = true;
  const paper = state.categories.find((category) => category.id === "paper");
  paper.stock = 100;
  paper.packSize = 4;
  paper.stockDate = addDays(todayISO(), -5);
  paper.stockMethod = "measured";
  const next = setupHousehold(
    state,
    setupInput({ items: [{ id: "paper", packSize: 4, remaining: "keep" }] }),
  );
  assert.equal(
    next.categories.find((category) => category.id === "paper").stock,
    100,
  );
  assert.equal(
    next.categories.find((category) => category.id === "paper").stockDate,
    paper.stockDate,
  );
  assert.equal(
    next.categories.find((category) => category.id === "paper").stockMethod,
    "measured",
  );
  assert.equal(next.ledger.length, 0);
  assert.match(renderSetupDialog(state), /value="keep" selected/);
});

test("quick running-low and proportional recount are estimates without training fake usage", () => {
  const state = initialState();
  const low = quickStockChange(state, {
    categoryId: "toothpaste",
    action: "low",
    packSize: 100,
  });
  assert.equal(low.categories[0].stock, 10);
  assert.equal(low.categories[0].stockMethod, "estimated");
  assert.deepEqual(low.categories[0].observations, []);
  const half = quickStockChange(low, {
    categoryId: "toothpaste",
    action: "recount",
    remaining: 0.5,
  });
  assert.equal(half.categories[0].stock, 50);
  assert.equal(half.categories[0].stockMethod, "estimated");
  assert.equal(half.ledger.length, 2);
  assert.equal(state.categories[0].stock, 35);
});

test("a measured recount takes priority and can record zero", () => {
  const state = initialState();
  state.categories[0].stockMethod = "estimated";
  const next = quickStockChange(state, {
    categoryId: "toothpaste",
    action: "recount",
    quantity: 0,
    remaining: 0.5,
  });
  assert.equal(next.categories[0].stock, 0);
  assert.equal(next.categories[0].stockMethod, "measured");
  assert.equal(next.ledger[0].after, 0);
});

test("quick purchases record units and budget once while retaining uncertainty in an approximate snapshot", () => {
  const state = initialState();
  state.categories[0].stockMethod = "estimated";
  const next = quickStockChange(state, {
    categoryId: "toothpaste",
    action: "bought",
    packSize: 75,
    count: 2,
    cost: 380,
  });
  assert.equal(next.categories[0].stock, 185);
  assert.equal(next.categories[0].stockMethod, "estimated");
  assert.equal(next.prefs.budget, state.prefs.budget - 380);
  assert.equal(next.ledger.length, 1);
  assert.equal(next.ledger[0].kind, "purchase");
  assert.equal(next.ledger[0].cost, 380);
  assert.equal(state.categories[0].stock, 35);
});

test("invalid quick stock or unaffordable purchases do not mutate records", () => {
  const state = initialState();
  const copy = structuredClone(state);
  for (const input of [
    { categoryId: "missing", action: "low" },
    { categoryId: "toothpaste", action: "bought", packSize: 75, count: 0 },
    {
      categoryId: "toothpaste",
      action: "bought",
      packSize: 75,
      count: 1,
      cost: 50000,
    },
    { categoryId: "toothpaste", action: "recount", quantity: -1 },
    { categoryId: "toothpaste", action: "low", date: addDays(todayISO(), 1) },
  ])
    assert.throws(() => quickStockChange(state, input));
  assert.deepEqual(state, copy);
});

test("setup treats custom records as existing data and escapes names and dynamic fields", () => {
  const state = initialState();
  state.categories = [
    {
      id: 'custom"id',
      name: "<script>alert(1)</script>",
      unit: "tabs",
      stock: 2,
      daily: 1,
      priority: 2,
      history: [],
    },
  ];
  const html = renderSetupDialog(state);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /name="pack-custom&quot;id"/);
  assert.doesNotMatch(html, /name="replace" checked/);
});
import "./template-document.mjs";
