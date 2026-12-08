import {
  addDays,
  choices,
  isISODate,
  optimise,
  predict,
  productCheck,
  promotionBaseline,
  todayISO,
  totals,
} from "./engine.js?v=0.3.1";
import { availableBudget, catalogue } from "./household.js?v=0.3.1";

// This comparison rule deliberately buys one pack without checking need.
// The loop makes the effect of category order and a limited budget visible.
export function unitPriceBaseline(
  categories,
  products,
  prefs,
  asOf = todayISO(),
) {
  const plan = [];
  let remaining = prefs.budget;
  for (const category of categories) {
    const forecast = predict(category, prefs, asOf);
    const candidates = products.filter(
      (product) =>
        product.category === category.id &&
        product.price <= remaining &&
        productCheck(product, prefs).status === "Match",
    );
    candidates.sort(
      (a, b) =>
        a.price / a.pack - b.price / b.pack ||
        a.price - b.price ||
        a.id.localeCompare(b.id),
    );
    const product = candidates[0];
    if (!product) {
      const choice = {
        ...choices(forecast, [], prefs)[0],
        reason: "No allowed pack fits the remaining budget.",
      };
      plan.push({ forecast, choice });
      continue;
    }
    remaining -= product.price;
    plan.push({
      forecast,
      choice: {
        product,
        count: 1,
        cost: product.price,
        coverage:
          forecast.need === 0 ? 1 : Math.min(1, product.pack / forecast.need),
        extra: Math.max(0, product.pack - forecast.need),
        score: 0,
        reason:
          "Lowest unit price among allowed, affordable packs; buys one pack without checking whether stock is sufficient.",
      },
    });
  }
  return plan;
}

function allocationTrace(plan, budget) {
  let remaining = budget;
  return plan.map(({ forecast, choice }) => {
    const before = remaining;
    remaining -= choice.cost;
    return {
      category: forecast.category.name,
      unit: forecast.category.unit,
      need: forecast.need,
      chosen: choice.product
        ? `${choice.count} × ${choice.product.name}`
        : "No purchase",
      cost: choice.cost,
      before,
      after: remaining,
      reason: choice.reason,
    };
  });
}

// Inputs -> a cloned scenario -> three real calculations -> comparable results.
// There is no storage call here: an experiment cannot change saved purchases.
export function runLabExperiment(state, input = {}, asOf = todayISO()) {
  const settings = {
    budget: input.budget ?? state.prefs.budget,
    horizon: input.horizon ?? state.prefs.horizon,
    multiplier: input.multiplier ?? 1,
  };
  if (
    !Number.isSafeInteger(settings.budget) ||
    settings.budget < 0 ||
    settings.budget > 20000
  )
    throw new Error("Use a planning allowance from £0 to £200 in whole pence.");
  if (
    !Number.isInteger(settings.horizon) ||
    settings.horizon < 1 ||
    settings.horizon > 90
  )
    throw new Error("Use a planning period from 1 to 90 whole days.");
  if (
    !Number.isFinite(settings.multiplier) ||
    settings.multiplier < 0 ||
    settings.multiplier > 3
  )
    throw new Error("Use a consumption multiplier from 0 to 3.");
  if (!isISODate(asOf)) throw new Error("Choose a valid experiment date.");

  const scenario = structuredClone(state);
  scenario.prefs.budget = settings.budget;
  scenario.prefs.horizon = settings.horizon;
  scenario.prefs.adjustments = [
    ...(scenario.prefs.adjustments || []),
    {
      id: "lab-only",
      label: "Experiment only",
      start: asOf,
      end: addDays(asOf, settings.horizon - 1),
      multiplier: settings.multiplier,
    },
  ];
  const budget = availableBudget(scenario, asOf);
  scenario.prefs.budget = budget;
  const products = catalogue(scenario);
  const definitions = [
    {
      id: "demand",
      name: "NeedWise",
      description:
        "Demand coverage and urgency first; your selected priority breaks ties.",
      calculate: optimise,
    },
    {
      id: "promotion",
      name: "Promotion first",
      description:
        "One affordable pack with the highest example discount per essential; stock is ignored.",
      calculate: promotionBaseline,
    },
    {
      id: "unit-price",
      name: "Unit price first",
      description:
        "One affordable pack with the lowest price per unit per essential; stock is ignored.",
      calculate: unitPriceBaseline,
    },
  ];
  const strategies = definitions.map(({ calculate, ...definition }) => {
    const plan = calculate(scenario.categories, products, scenario.prefs, asOf);
    // A promotion-rule skip is caused by budget or filters, not sufficient stock.
    if (definition.id === "promotion") {
      for (const row of plan) {
        if (!row.choice.product)
          row.choice = {
            ...row.choice,
            reason: "No allowed pack fits the remaining budget.",
          };
      }
    }
    return {
      ...definition,
      plan,
      summary: totals(plan),
      trace: allocationTrace(plan, budget),
    };
  });
  return {
    settings,
    budget,
    mode: scenario.prefs.mode,
    date: asOf,
    strategies,
  };
}
