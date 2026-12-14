export const money = (pence) => `£${(pence / 100).toFixed(2)}`;
export const defaultPrefs = {
  budget: 3500,
  monthlyBudget: 3500,
  horizon: 30,
  priceWeight: 45,
  needWeight: 40,
  preferenceWeight: 15,
  fragranceFree: false,
  lead: 3,
  householdSize: 1,
  shoppingDay: -1,
  shoppingFrequency: 7,
  preferredBrands: [],
  excludedBrands: [],
  excludedIngredients: [],
  ecoPackaging: false,
  ecoWeight: 0,
  mode: "minimal-waste",
  adjustments: [],
};

export function todayISO() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${String(today.getDate()).padStart(2, "0")}`;
}

export function validNumber(value, minimum, maximum, integer = false) {
  return (
    Number.isFinite(value) && value >= minimum && value <= maximum && (!integer || Number.isInteger(value))
  );
}

export function isISODate(value) {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(date, days) {
  if (!isISODate(date) || !Number.isFinite(days)) throw new Error("Invalid calendar date.");
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + Math.trunc(days));
  return value.toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  if (!isISODate(from) || !isISODate(to)) throw new Error("Invalid calendar date.");
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

// Each recorded day counts for 45%, with 55% carried over from the previous estimate.
function usageSummary(category, asOf) {
  let rate = Math.max(0, category.daily);
  const dated = (category.observations ?? []).filter(
    (record) =>
      isISODate(record.date) &&
      record.date <= asOf &&
      Number.isFinite(record.amount) &&
      record.amount >= 0 &&
      validNumber(record.days, 1, 365, true),
  );
  if (!dated.length) {
    for (const observation of category.history) {
      if (Number.isFinite(observation) && observation >= 0) rate = 0.45 * observation + 0.55 * rate;
    }
    return { rate, observedDays: category.history.length, lastDate: null };
  }

  // Spread usage across the days covered and add overlapping records.
  const changes = new Map();
  function change(date, amount, count) {
    const current = changes.get(date) ?? { amount: 0, count: 0 };
    changes.set(date, {
      amount: current.amount + amount,
      count: current.count + count,
    });
  }
  let lastDate = dated[0].date;
  for (const record of dated) {
    const dailyAmount = record.amount / record.days;
    const start = addDays(record.date, 1 - record.days);
    const after = addDays(record.date, 1);
    change(start, dailyAmount, 1);
    change(after, -dailyAmount, -1);
    if (record.date > lastDate) lastDate = record.date;
  }
  const dates = [...changes.keys()].sort();
  let actualDaily = 0;
  let activeRecords = 0;
  let observedDays = 0;
  for (let index = 0; index < dates.length - 1; index++) {
    const delta = changes.get(dates[index]);
    actualDaily += delta.amount;
    activeRecords += delta.count;
    if (activeRecords > 0) {
      const duration = daysBetween(dates[index], dates[index + 1]);
      // Apply the same daily rate for the whole interval, skipping days without records.
      rate = actualDaily + (rate - actualDaily) * Math.pow(0.55, duration);
      observedDays += duration;
    }
  }
  return { rate: Math.max(0, rate), observedDays, lastDate };
}

function activeAdjustments(prefs) {
  return (prefs.adjustments ?? []).filter(
    (change) =>
      isISODate(change.start) &&
      isISODate(change.end) &&
      change.start <= change.end &&
      Number.isFinite(change.multiplier) &&
      change.multiplier >= 0,
  );
}

function multiplierOn(date, adjustments) {
  let multiplier = 1;
  for (const change of adjustments) {
    if (change.start <= date && date <= change.end) {
      multiplier *= change.multiplier;
    }
  }
  return multiplier;
}

export function estimateDemand(category, prefs, days, asOf = todayISO()) {
  if (!Number.isFinite(days) || days <= 0) return 0;
  const { rate } = usageSummary(category, asOf);
  return demandForDays(rate, activeAdjustments(prefs), days, asOf);
}

// Daily usage only changes at the start or end of a trip or visit.
function demandForDays(rate, adjustments, days, asOf) {
  const end = addDays(asOf, Math.ceil(days));
  const boundaries = new Set([asOf, end]);
  for (const change of adjustments) {
    if (change.start > asOf && change.start < end) boundaries.add(change.start);
    const after = addDays(change.end, 1);
    if (after > asOf && after < end) boundaries.add(after);
  }
  const dates = [...boundaries].sort();
  let demand = 0;
  for (let index = 0; index < dates.length - 1; index++) {
    const duration = Math.min(
      days - daysBetween(asOf, dates[index]),
      daysBetween(dates[index], dates[index + 1]),
    );
    demand += Math.max(0, duration) * rate * multiplierOn(dates[index], adjustments);
  }
  return demand;
}

export function projectedStock(category, prefs, date = todayISO()) {
  const recorded = isISODate(category.stockDate) ? category.stockDate : todayISO();
  if (date <= recorded) return Math.max(0, category.stock);

  // Forecast from the last stock check without changing the recorded amount.
  const days = daysBetween(recorded, date);
  const used = estimateDemand(category, prefs, days, recorded);
  return Math.max(0, category.stock - used);
}

function daysToUse(amount, rate, adjustments, asOf) {
  if (amount <= 0) return 0;
  if (rate <= 0) return Infinity;
  const boundaries = new Set();
  for (const change of adjustments) {
    if (change.start > asOf) boundaries.add(change.start);
    const after = addDays(change.end, 1);
    if (after > asOf) boundaries.add(after);
  }
  let cursor = asOf;
  let elapsed = 0;
  for (const boundary of [...boundaries].sort()) {
    const duration = daysBetween(cursor, boundary);
    const currentRate = rate * multiplierOn(cursor, adjustments);
    if (currentRate > 0 && amount <= duration * currentRate) return elapsed + amount / currentRate;
    amount -= duration * currentRate;
    elapsed += duration;
    cursor = boundary;
  }
  const finalRate = rate * multiplierOn(cursor, adjustments);
  return finalRate > 0 ? elapsed + amount / finalRate : Infinity;
}

export function predict(category, prefs, asOf = todayISO()) {
  const { rate, observedDays, lastDate } = usageSummary(category, asOf);
  const adjustments = activeAdjustments(prefs);
  const estimatedStock = projectedStock(category, prefs, asOf);
  const safety = Math.max(0, category.safetyStock ?? 0);

  const dailyDemand = demandForDays(rate, adjustments, 1, asOf);
  const weeklyDemand = demandForDays(rate, adjustments, 7, asOf);
  const monthlyDemand = demandForDays(rate, adjustments, 30, asOf);
  const plannedDemand =
    Number.isFinite(prefs.horizon) && prefs.horizon > 0
      ? demandForDays(rate, adjustments, prefs.horizon, asOf)
      : 0;

  function gap(demand) {
    const missing = demand + safety - estimatedStock;
    // Avoid rounding 5.0000000001 up to 6.
    return Math.max(0, Math.ceil(missing - 1e-9));
  }

  // Start planning before the household dips into its safety stock.
  const days = rate > 0 ? daysToUse(estimatedStock, rate, adjustments, asOf) : Infinity;
  const safetyDays = daysToUse(estimatedStock - safety, rate, adjustments, asOf);
  const buyIn = Number.isFinite(safetyDays)
    ? Math.max(0, Math.floor(safetyDays - prefs.lead + 1e-9))
    : Infinity;

  let status = "In stock";
  if (estimatedStock <= safety) {
    status = "Running low";
  } else if (safetyDays <= prefs.lead) {
    status = "Refill soon";
  } else if (estimatedStock > (plannedDemand + safety) * 1.2) {
    status = "Overstocked";
  }

  const stale = lastDate !== null && daysBetween(lastDate, asOf) > 30;
  let confidence = "Initial estimate";
  if (observedDays >= 5 && !stale) {
    confidence = "Established history";
  } else if (observedDays > 0) {
    confidence = "Limited history";
  }

  return {
    category,
    rate,
    days,
    estimatedStock,
    need: gap(plannedDemand),
    buyIn,
    dayNeed: gap(dailyDemand),
    weekNeed: gap(weeklyDemand),
    monthNeed: gap(monthlyDemand),
    dailyDemand,
    weeklyDemand,
    monthlyDemand,
    confidence,
    depletionDate: Number.isFinite(days) && days <= 36500 ? addDays(asOf, Math.floor(days + 1e-9)) : null,
    status,
  };
}

const clean = (value) => (typeof value === "string" ? value.trim().toLocaleLowerCase("en-GB") : "");

function validPack(product) {
  return (
    Number.isFinite(product.pack) && product.pack > 0 &&
    Number.isSafeInteger(product.price) && product.price > 0
  );
}

export function productCheck(product, prefs) {
  const conflicts = [];
  const unknowns = [];
  const matches = [];
  if (!validPack(product)) {
    conflicts.push("Pack size or price is invalid.");
  }
  if (prefs.fragranceFree) {
    if (product.fragrance === "yes") conflicts.push("Conflicts with the fragrance-free requirement.");
    else if (product.fragrance !== "no") unknowns.push("Fragrance attribute is unknown.");
    else matches.push("Marked fragrance-free in this catalogue.");
  }
  const excludedBrands = (prefs.excludedBrands ?? []).map(clean).filter(Boolean);
  if (excludedBrands.length) {
    const brand = clean(product.brand);
    if (!brand) unknowns.push("Brand is unknown; brand exclusions cannot be checked.");
    else if (excludedBrands.includes(brand)) conflicts.push(`Excluded brand: ${product.brand}.`);
    else matches.push("Brand does not match your exclusions.");
  }
  const excludedIngredients = (prefs.excludedIngredients ?? []).map(clean).filter(Boolean);
  if (excludedIngredients.length) {
    const validList =
      Array.isArray(product.ingredients) && product.ingredients.every((value) => typeof value === "string");
    const ingredients = validList ? product.ingredients : [];
    const known =
      validList &&
      (product.ingredientsKnown === true || (product.ingredientsKnown == null && ingredients.length > 0));
    if (!known) unknowns.push("Ingredient data is unknown; exclusions cannot be checked.");
    else {
      const listed = ingredients.map(clean);
      const found = excludedIngredients.filter((ingredient) =>
        listed.some((value) => value.includes(ingredient)),
      );
      if (found.length) conflicts.push(`Excluded listed ingredient: ${found.join(", ")}.`);
      else matches.push("No listed ingredient matches your exclusions. This is not a safety assessment.");
    }
  }
  let status = "Match";
  if (conflicts.length) status = "Conflict";
  else if (unknowns.length) status = "Unknown";
  const reasons = [...conflicts, ...unknowns, ...matches];
  if (!reasons.length) {
    reasons.push("No active hard constraints. Ingredient suitability has not been assessed.");
  }
  return { status, reasons };
}

// Convert the four weights to shares of the total.
function normalisedWeights(prefs) {
  const value = (weight) => (Number.isFinite(weight) ? Math.max(0, weight) : 0);
  const weights = {
    price: value(prefs.priceWeight),
    need: value(prefs.needWeight),
    preference: value(prefs.preferenceWeight),
    eco: value(prefs.ecoWeight),
  };
  const sum = weights.price + weights.need + weights.preference + weights.eco;
  if (!sum) return { price: 0.45, need: 0.4, preference: 0.15, eco: 0 };
  return {
    price: weights.price / sum,
    need: weights.need / sum,
    preference: weights.preference / sum,
    eco: weights.eco / sum,
  };
}

function preferenceScore(product, prefs) {
  let fragrance = 0.25;
  if (product.fragrance === "no") fragrance = 1;
  else if (product.fragrance === "yes") fragrance = 0.5;

  const preferred = (prefs.preferredBrands ?? []).map(clean).filter(Boolean);
  if (!preferred.length) return fragrance;

  let brand = 0;
  if (!product.brand) brand = 0.25;
  else if (preferred.includes(clean(product.brand))) brand = 1;
  return brand * 0.8 + fragrance * 0.2;
}

function choiceMetrics(forecast, product, count, maxUnit, prefs) {
  const extra = Math.max(0, count * product.pack - forecast.need);
  const metrics = {
    price: Math.max(0, 1 - product.price / product.pack / maxUnit),
    need: 1 / (1 + extra / Math.max(1, forecast.need)),
    preference: preferenceScore(product, prefs),
    eco: product.eco === "yes" ? 1 : 0,
  };
  const weights = normalisedWeights(prefs);
  const contributions = {
    price: weights.price * metrics.price,
    need: weights.need * metrics.need,
    preference: weights.preference * metrics.preference,
    eco: prefs.ecoPackaging ? weights.eco * metrics.eco : 0,
  };
  const quality = contributions.price + contributions.need + contributions.preference + contributions.eco;
  return { extra, metrics, contributions, quality };
}

// Meeting urgent needs carries the most weight. The chosen mode breaks close ties.
function objective(forecast, cost, coverage, metrics, quality, prefs) {
  let urgency = 1 + forecast.category.priority * 0.25;
  if (forecast.days <= prefs.lead) urgency += 0.5;

  const tieBreak = quality * 0.0001;
  let secondary = metrics.need + tieBreak;
  if (prefs.mode === "lowest-cost") {
    secondary = 1 - cost / Math.max(1, prefs.budget + 1) + tieBreak;
  } else if (prefs.mode === "preference-first") {
    const packaging = prefs.ecoPackaging ? metrics.eco * 0.2 : 0;
    secondary = metrics.preference * 0.8 + packaging + tieBreak;
  } else if (prefs.mode === "balanced") {
    secondary = quality;
  }
  return urgency * (coverage * 1_000_000 + secondary);
}

function matchingProducts(categoryId, products, prefs) {
  const matches = [];
  let maxUnit = 0.0001;
  for (const product of products) {
    if (product.category !== categoryId) continue;
    const check = productCheck(product, prefs);
    if (check.status !== "Match") continue;
    matches.push({ product, reasons: check.reasons });
    maxUnit = Math.max(maxUnit, product.price / product.pack);
  }
  return { matches, maxUnit };
}

export function choices(forecast, products, prefs) {
  const empty = {
    product: null,
    count: 0,
    cost: 0,
    coverage: 0,
    extra: 0,
    score: 0,
    reason:
      forecast.need === 0
        ? "Current stock covers the planning period and safety stock."
        : "Not funded in this plan.",
  };
  if (forecast.need === 0) return [empty];
  const { matches, maxUnit } = matchingProducts(forecast.category.id, products, prefs);
  const options = [empty];
  for (const { product, reasons } of matches) {
    const packsNeeded = Math.ceil(forecast.need / product.pack);
    const packsAffordable = Math.floor(prefs.budget / product.price);
    const maxCount = Math.min(100, packsNeeded, packsAffordable);
    for (let count = 1; count <= maxCount; count++) {
      const cost = count * product.price;
      const coverage = Math.min(1, (count * product.pack) / forecast.need);
      const detail = choiceMetrics(forecast, product, count, maxUnit, prefs);
      options.push({
        product,
        count,
        cost,
        coverage,
        extra: detail.extra,
        score: objective(forecast, cost, coverage, detail.metrics, detail.quality, prefs),
        metrics: detail.metrics,
        contributions: detail.contributions,
        reason:
          `Covers ${Math.round(coverage * 100)}% of the forecast gap; ` +
          `${Number(detail.extra.toFixed(2))} ${forecast.category.unit} extra. ` +
          `${prefs.mode ?? "minimal-waste"} mode; ${reasons.join(" ")}`,
      });
    }
  }
  return options;
}

export function choiceDetails(forecast, product, count, products, prefs) {
  const check = productCheck(product, prefs);
  const { maxUnit } = matchingProducts(forecast.category.id, products, prefs);
  const quantity = validNumber(count, 0, 100, true) ? count : 0;
  const validProduct = validPack(product);
  const cost = validProduct ? quantity * product.price : 0;
  let coverage = 0;
  if (forecast.need === 0) coverage = 1;
  else if (forecast.need > 0 && validProduct) {
    coverage = Math.min(1, (quantity * product.pack) / forecast.need);
  }
  const detail = validProduct
    ? choiceMetrics(forecast, product, quantity, maxUnit, prefs)
    : {
        extra: 0,
        metrics: { price: 0, need: 0, preference: 0, eco: 0 },
        contributions: { price: 0, need: 0, preference: 0, eco: 0 },
        quality: 0,
      };
  return {
    product,
    check,
    count: quantity,
    cost,
    coverage,
    extra: detail.extra,
    unitPrice: validProduct ? product.price / product.pack : null,
    metrics: detail.metrics,
    contributions: detail.contributions,
    quality: detail.quality,
    score: check.status === "Match" ? Math.round(detail.quality * 10000) / 100 : 0,
    objectiveScore:
      check.status === "Match" && quantity > 0 && forecast.need > 0
        ? objective(forecast, cost, coverage, detail.metrics, detail.quality, prefs)
        : 0,
    affordable: validProduct && quantity > 0 && cost <= prefs.budget,
  };
}

function describeOption(forecast, detail, prefs) {
  if (detail.check.status !== "Match") return detail.check.reasons.join(" ");
  if (forecast.need === 0) {
    return "Current stock covers the planning period and safety stock. No purchase is needed.";
  }
  if (!detail.affordable) return "No pack fits the remaining budget after other shopping items.";

  let packaging = "Packaging attribute is a labelled catalogue field.";
  if (!prefs.ecoPackaging) {
    packaging = "Packaging preference is off; eco contribution is zero.";
  } else if (detail.product.eco !== "yes") {
    packaging = "No positive packaging evidence; eco contribution is zero.";
  }

  const packs = detail.count === 1 ? "pack" : "packs";
  return (
    `Reference option: ${detail.count} ${packs}, ${money(detail.cost)}, ` +
    `${Number(detail.extra.toFixed(2))} ${forecast.category.unit} extra. ` +
    `${prefs.mode ?? "minimal-waste"} mode. ${packaging}`
  );
}

export function candidateDetails(forecast, products, prefs) {
  const candidates = products.filter((product) => product.category === forecast.category.id);
  const best = new Map();
  for (const option of choices(forecast, products, prefs)) {
    if (!option.product) continue;
    const old = best.get(option.product.id);
    if (
      !old ||
      option.score > old.score + 1e-9 ||
      (Math.abs(option.score - old.score) <= 1e-9 && option.cost < old.cost)
    ) {
      best.set(option.product.id, option);
    }
  }
  return candidates
    .map((product) => {
      const referenceCount =
        forecast.need > 0 && Number.isFinite(product.pack) && product.pack > 0
          ? Math.max(1, Math.min(100, Math.ceil(forecast.need / product.pack)))
          : 0;
      const count = best.get(product.id)?.count ?? referenceCount;
      const detail = choiceDetails(forecast, product, count, products, prefs);
      return {
        ...detail,
        recommended: best.has(product.id),
        reason: describeOption(forecast, detail, prefs),
      };
    })
    .sort(
      (a, b) =>
        Number(b.check.status === "Match") - Number(a.check.status === "Match") ||
        Number(b.recommended) - Number(a.recommended) ||
        b.objectiveScore - a.objectiveScore ||
        a.cost - b.cost ||
        b.score - a.score ||
        a.product.id.localeCompare(b.product.id),
    );
}

// Try one option per category, including buying nothing. All costs are in pence.
export function optimise(categories, products, prefs, asOf = todayISO()) {
  const forecasts = categories.map((category) => predict(category, prefs, asOf));
  let plans = new Map([[0, { score: 0, items: [] }]]);
  let winner;

  for (const forecast of forecasts) {
    const options = choices(forecast, products, prefs);
    const next = new Map();

    // For each amount spent, keep only the shopping list with the highest score.
    for (const [spent, plan] of plans) {
      for (const option of options) {
        const cost = spent + option.cost;
        if (cost > prefs.budget) continue;

        const score = plan.score + option.score;
        const old = next.get(cost);
        if (!old || score > old.score + 1e-9) {
          next.set(cost, { score, items: [...plan.items, option] });
        }
      }
    }

    // Skip more expensive lists that score no better than a cheaper one.
    plans = new Map();
    winner = null;
    const costs = [...next.keys()].sort((a, b) => a - b);
    for (const cost of costs) {
      const plan = next.get(cost);
      if (winner && plan.score <= winner.score + 1e-9) continue;
      plans.set(cost, plan);
      winner = plan;
    }
  }

  return forecasts.map((forecast, index) => ({
    forecast,
    choice: winner?.items[index] ?? choices(forecast, products, prefs)[0],
  }));
}

export function totals(plan) {
  const required = plan.filter((item) => item.forecast.need > 0);
  return {
    cost: plan.reduce((sum, item) => sum + item.choice.cost, 0),
    coverage: required.length
      ? required.reduce((sum, item) => sum + item.choice.coverage, 0) / required.length
      : 1,
    unnecessary: plan.filter((item) => item.forecast.need === 0 && item.choice.count > 0).length,
    extraCategories: plan.filter((item) => item.choice.extra > 0).length,
  };
}
