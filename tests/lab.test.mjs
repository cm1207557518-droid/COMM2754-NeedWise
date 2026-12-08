import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultPrefs } from "../src/engine.js";
import { runLabExperiment, unitPriceBaseline } from "../src/lab.js";

const date = "2026-12-08";
function example() {
  const category = (id, stock, daily) => ({
    id,
    name: id,
    unit: "ml",
    stock,
    daily,
    stockDate: date,
    priority: 2,
    safetyStock: 0,
    history: [],
    observations: [],
  });
  const product = (id, category, pack, price, discount = 0) => ({
    id,
    category,
    name: id,
    pack,
    price,
    discount,
    fragrance: "no",
    ingredients: [],
    ingredientsKnown: true,
    brand: "Known",
    eco: "unknown",
    barcode: id,
  });
  return {
    categories: [category("enough", 500, 1), category("needed", 0, 10)],
    customProducts: [
      product("small-discount", "enough", 300, 400, 50),
      product("large-unit", "enough", 1000, 500),
      product("refill", "needed", 100, 100),
    ],
    prefs: {
      ...structuredClone(defaultPrefs),
      budget: 600,
      monthlyBudget: 1000,
      horizon: 10,
      lead: 0,
    },
    ledger: [],
    tasks: [],
    events: [],
    revision: 0,
  };
}

test("the experiment compares three actual rules on the same facts without mutation", () => {
  const state = example();
  state.tasks = [
    { id: "ignored-manual", status: "cancelled", categoryId: "needed" },
  ];
  const before = structuredClone(state);
  const result = runLabExperiment(state, {}, date);
  assert.deepEqual(state, before);
  assert.deepEqual(
    result.strategies.map((item) => item.id),
    ["demand", "promotion", "unit-price"],
  );
  const [demand, promotion, unit] = result.strategies;
  assert.equal(demand.summary.cost, 100);
  assert.equal(demand.summary.unnecessary, 0);
  assert.equal(promotion.plan[0].choice.product.id, "small-discount");
  assert.equal(unit.plan[0].choice.product.id, "large-unit");
  assert.equal(unit.summary.unnecessary, 1);
  for (const strategy of result.strategies)
    assert.deepEqual(
      strategy.plan.map((row) => row.forecast),
      demand.plan.map((row) => row.forecast),
    );
});

test("the monthly cap and all budget allocations are respected", () => {
  const state = example();
  state.prefs.monthlyBudget = 700;
  state.ledger = [{ kind: "purchase", date, cost: 200 }];
  const result = runLabExperiment(state, { budget: 1000 }, date);
  assert.equal(result.settings.budget, 1000);
  assert.equal(result.budget, 500);
  for (const strategy of result.strategies) {
    assert.ok(strategy.summary.cost <= 500);
    let remaining = 500;
    for (const row of strategy.trace) {
      assert.equal(row.before, remaining);
      assert.equal(row.after, row.before - row.cost);
      assert.ok(Number.isSafeInteger(row.cost));
      assert.ok(row.after >= 0);
      remaining = row.after;
    }
    assert.equal(500 - remaining, strategy.summary.cost);
  }
});

test("temporary consumption multiplies existing routines and changes computed demand", () => {
  const state = example();
  state.prefs.adjustments = [{ start: date, end: "2026-12-17", multiplier: 2 }];
  const result = runLabExperiment(state, { multiplier: 1.5 }, date);
  assert.equal(result.strategies[0].plan[1].forecast.need, 300);
  assert.equal(result.strategies[0].plan[1].choice.count, 3);
  assert.equal(result.strategies[2].plan[1].choice.count, 1);
  assert.ok(
    result.strategies[2].summary.coverage <
      result.strategies[0].summary.coverage,
  );
  const stopped = runLabExperiment(state, { multiplier: 0 }, date);
  assert.equal(stopped.strategies[0].summary.cost, 0);
  assert.equal(stopped.strategies[0].summary.coverage, 1);
});

test("unit-price rule filters firm exclusions and breaks equal-price ties deterministically", () => {
  const state = example();
  const category = state.categories[1];
  const template = state.customProducts[2];
  const products = [
    { ...template, id: "blocked", price: 1, fragrance: "yes" },
    { ...template, id: "z", pack: 100, price: 100 },
    { ...template, id: "a", pack: 100, price: 100 },
    { ...template, id: "double", pack: 200, price: 200 },
  ];
  const prefs = { ...state.prefs, fragranceFree: true };
  const [row] = unitPriceBaseline([category], products, prefs, date);
  assert.equal(row.choice.product.id, "a");
  const [none] = unitPriceBaseline(
    [category],
    products.slice(0, 1),
    prefs,
    date,
  );
  assert.equal(none.choice.count, 0);
  assert.match(none.choice.reason, /No allowed/);
});

test("zero budgets and empty households produce finite comparison results", () => {
  const state = example();
  for (const result of [
    runLabExperiment(state, { budget: 0 }, date),
    runLabExperiment({ ...state, categories: [] }, {}, date),
  ]) {
    for (const strategy of result.strategies) {
      assert.equal(strategy.summary.cost, 0);
      assert.ok(Number.isFinite(strategy.summary.coverage));
      assert.ok(
        strategy.summary.coverage >= 0 && strategy.summary.coverage <= 1,
      );
    }
  }
});

test("invalid experiment inputs are rejected rather than silently altering saved data", () => {
  const state = example();
  for (const input of [
    { budget: -1 },
    { budget: 20001 },
    { budget: 1.1 },
    { horizon: 0 },
    { horizon: 91 },
    { horizon: 1.5 },
    { multiplier: -1 },
    { multiplier: 4 },
    { multiplier: NaN },
  ])
    assert.throws(() => runLabExperiment(state, input, date));
  assert.throws(() => runLabExperiment(state, {}, "2026-02-30"));
});
