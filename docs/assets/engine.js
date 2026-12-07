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
export function isISODate(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
}
export function addDays(date, days) {
  if (!isISODate(date) || !Number.isFinite(days))
    throw new Error("Invalid calendar date.");
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + Math.trunc(days));
  return value.toISOString().slice(0, 10);
}
export function daysBetween(from, to) {
  if (!isISODate(from) || !isISODate(to))
    throw new Error("Invalid calendar date.");
  return Math.round(
    (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) /
      86400000,
  );
}
function usageSummary(category, asOf) {
  let rate = Math.max(0, category.daily);
  const dated = (category.observations ?? []).filter(
    (record) =>
      isISODate(record.date) &&
      record.date <= asOf &&
      Number.isFinite(record.amount) &&
      record.amount >= 0 &&
      Number.isInteger(record.days) &&
      record.days >= 1 &&
      record.days <= 365,
  );
  if (!dated.length) {
    for (const observation of category.history) {
      if (Number.isFinite(observation) && observation >= 0)
        rate = 0.45 * observation + 0.55 * rate;
    }
    return { rate, observedDays: category.history.length, lastDate: null };
  }
  // A use record covers the period ending on its date. Add overlapping usage,
  // then smooth once per observed day, so splitting an entry into clicks cannot
  // change the estimate. Unknown days are not silently treated as zero usage.
  const changes = new Map();
  function change(date, amount, count) {
    const current = changes.get(date) ?? { amount: 0, count: 0 };
    changes.set(date, {
      amount: current.amount + amount,
      count: current.count + count,
    });
  }
  for (const record of dated) {
    const dailyAmount = record.amount / record.days;
    change(addDays(record.date, 1 - record.days), dailyAmount, 1);
    change(addDays(record.date, 1), -dailyAmount, -1);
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
      rate = actualDaily + (rate - actualDaily) * Math.pow(0.55, duration);
      observedDays += duration;
    }
  }
  return {
    rate: Math.max(0, rate),
    observedDays,
    lastDate:
      dated
        .map((record) => record.date)
        .sort()
        .at(-1) ?? null,
  };
}
function baseRate(category, asOf) {
  return usageSummary(category, asOf).rate;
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
  return adjustments.reduce(
    (value, change) =>
      date >= change.start && date <= change.end
        ? value * change.multiplier
        : value,
    1,
  );
}
// Integrate whole calendar days, splitting only where a travel/visitor override changes.
export function estimateDemand(c, p, days, asOf = todayISO()) {
  if (!Number.isFinite(days) || days <= 0) return 0;
  const rate = baseRate(c, asOf);
  const end = addDays(asOf, Math.ceil(days));
  const adjustments = activeAdjustments(p);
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
    demand +=
      Math.max(0, duration) * rate * multiplierOn(dates[index], adjustments);
  }
  return demand;
}
export function projectedStock(c, p, date = todayISO()) {
  const recorded =
    c.stockDate && isISODate(c.stockDate) ? c.stockDate : todayISO();
  if (date <= recorded) return Math.max(0, c.stock);
  // A dated stock observation remains a fact. This return value is only a prediction.
  return Math.max(
    0,
    c.stock - estimateDemand(c, p, daysBetween(recorded, date), recorded),
  );
}
function daysToUse(amount, rate, p, asOf) {
  if (amount <= 0) return 0;
  if (rate <= 0) return Infinity;
  const adjustments = activeAdjustments(p);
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
    if (currentRate > 0 && amount <= duration * currentRate)
      return elapsed + amount / currentRate;
    amount -= duration * currentRate;
    elapsed += duration;
    cursor = boundary;
  }
  const finalRate = rate * multiplierOn(cursor, adjustments);
  return finalRate > 0 ? elapsed + amount / finalRate : Infinity;
}
export function predict(c, p, asOf = todayISO()) {
  const rate = baseRate(c, asOf);
  const estimatedStock = projectedStock(c, p, asOf);
  const safety = Math.max(0, c.safetyStock ?? 0);
  const days = rate > 0 ? daysToUse(estimatedStock, rate, p, asOf) : Infinity;
  const safetyDays = daysToUse(estimatedStock - safety, rate, p, asOf);
  const gap = (duration) =>
    Math.max(
      0,
      Math.ceil(
        estimateDemand(c, p, duration, asOf) + safety - estimatedStock - 1e-9,
      ),
    );
  const buyIn = Number.isFinite(safetyDays)
    ? Math.max(0, Math.floor(safetyDays - p.lead + 1e-9))
    : Infinity;
  const history = usageSummary(c, asOf);
  const stale =
    history.lastDate !== null && daysBetween(history.lastDate, asOf) > 30;
  const monthlyDemand = estimateDemand(c, p, 30, asOf);
  const overstockLimit = estimateDemand(c, p, p.horizon, asOf) + safety;
  return {
    category: c,
    rate,
    days,
    estimatedStock,
    need: gap(p.horizon),
    buyIn,
    dayNeed: gap(1),
    weekNeed: gap(7),
    monthNeed: gap(30),
    dailyDemand: estimateDemand(c, p, 1, asOf),
    weeklyDemand: estimateDemand(c, p, 7, asOf),
    monthlyDemand,
    confidence:
      history.observedDays >= 5 && !stale
        ? "Established history"
        : history.observedDays > 0
          ? "Limited history"
          : "Initial estimate",
    depletionDate:
      Number.isFinite(days) && days <= 36500
        ? addDays(asOf, Math.floor(days + 1e-9))
        : null,
    status:
      estimatedStock <= safety
        ? "Running low"
        : safetyDays <= p.lead
          ? "Refill soon"
          : estimatedStock > overstockLimit * 1.2 && estimatedStock > safety
            ? "Overstocked"
            : "In stock",
  };
}
const clean = (value) => value.trim().toLocaleLowerCase("en-GB");
export function productCheck(product, p) {
  const conflicts = [];
  const unknowns = [];
  const matches = [];
  if (
    !Number.isFinite(product.pack) ||
    product.pack <= 0 ||
    !Number.isSafeInteger(product.price) ||
    product.price <= 0
  ) {
    conflicts.push("Pack size or price is invalid.");
  }
  if (p.fragranceFree) {
    if (product.fragrance === "yes")
      conflicts.push("Conflicts with the fragrance-free requirement.");
    else if (product.fragrance === "unknown")
      unknowns.push("Fragrance attribute is unknown.");
    else matches.push("Marked fragrance-free in this catalogue.");
  }
  const excludedBrands = (p.excludedBrands ?? []).map(clean).filter(Boolean);
  if (excludedBrands.length) {
    if (!product.brand?.trim())
      unknowns.push("Brand is unknown; brand exclusions cannot be checked.");
    else if (excludedBrands.includes(clean(product.brand)))
      conflicts.push(`Excluded brand: ${product.brand}.`);
    else matches.push("Brand does not match your exclusions.");
  }
  const excludedIngredients = (p.excludedIngredients ?? [])
    .map(clean)
    .filter(Boolean);
  if (excludedIngredients.length) {
    const known = product.ingredientsKnown ?? product.ingredients.length > 0;
    if (!known)
      unknowns.push(
        "Ingredient data is unknown; exclusions cannot be checked.",
      );
    else {
      const listed = product.ingredients.map(clean);
      const found = excludedIngredients.filter((ingredient) =>
        listed.some((value) => value.includes(ingredient)),
      );
      if (found.length)
        conflicts.push(`Excluded listed ingredient: ${found.join(", ")}.`);
      else
        matches.push(
          "No listed ingredient matches your exclusions. This is not a safety assessment.",
        );
    }
  }
  return {
    status: conflicts.length
      ? "Conflict"
      : unknowns.length
        ? "Unknown"
        : "Match",
    reasons: [...conflicts, ...unknowns, ...matches].length
      ? [...conflicts, ...unknowns, ...matches]
      : [
          "No active hard constraints. Ingredient suitability has not been assessed.",
        ],
  };
}
export function normalisedWeights(p) {
  const value = (weight) =>
    Number.isFinite(weight) ? Math.max(0, weight ?? 0) : 0;
  const weights = {
    price: value(p.priceWeight),
    need: value(p.needWeight),
    preference: value(p.preferenceWeight),
    eco: value(p.ecoWeight) || (p.ecoPackaging ? 20 : 0),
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
function choiceMetrics(f, product, count, maxUnit, p) {
  const extra = Math.max(0, count * product.pack - f.need);
  const preferred = (p.preferredBrands ?? []).map(clean).filter(Boolean);
  const brandFit = preferred.length
    ? product.brand && preferred.includes(clean(product.brand))
      ? 1
      : product.brand
        ? 0
        : 0.25
    : 0.5;
  const fragranceFit =
    product.fragrance === "no"
      ? 1
      : product.fragrance === "unknown"
        ? 0.25
        : 0.5;
  const metrics = {
    price: Math.max(0, 1 - product.price / product.pack / maxUnit),
    need: 1 / (1 + extra / Math.max(1, f.need)),
    preference: preferred.length
      ? brandFit * 0.8 + fragranceFit * 0.2
      : fragranceFit,
    eco: product.eco === "yes" ? 1 : 0,
  };
  const weights = normalisedWeights(p);
  const contributions = {
    price: weights.price * metrics.price,
    need: weights.need * metrics.need,
    preference: weights.preference * metrics.preference,
    eco: weights.eco * metrics.eco,
  };
  const quality =
    contributions.price +
    contributions.need +
    contributions.preference +
    contributions.eco;
  return { extra, metrics, contributions, quality };
}
function objective(f, cost, coverage, metrics, quality, p) {
  const urgency = 1 + f.category.priority * 0.25 + (f.days <= p.lead ? 0.5 : 0);
  const mode = p.mode ?? "minimal-waste";
  let secondary = metrics.need + quality * 0.0001;
  if (mode === "lowest-cost")
    secondary = 1 - cost / Math.max(1, p.budget + 1) + quality * 0.0001;
  if (mode === "preference-first")
    secondary =
      metrics.preference * 0.8 +
      metrics.eco * (p.ecoPackaging ? 0.2 : 0) +
      quality * 0.0001;
  // Stock coverage and urgency dominate the mode's tie-break. The score is reproducible.
  return urgency * (coverage * 1000000 + secondary);
}
export function choices(f, products, p) {
  const empty = {
    product: null,
    count: 0,
    cost: 0,
    coverage: 0,
    extra: 0,
    score: 0,
    reason:
      f.need === 0
        ? "Current stock covers the planning period and safety stock."
        : "Not funded in this plan.",
  };
  if (f.need === 0) return [empty];
  const candidates = products.filter(
    (product) =>
      product.category === f.category.id &&
      productCheck(product, p).status === "Match",
  );
  const maxUnit = Math.max(
    0.0001,
    ...candidates.map((product) => product.price / product.pack),
  );
  const options = [empty];
  for (const product of candidates) {
    const maxCount = Math.min(
      100,
      Math.ceil(f.need / product.pack),
      Math.floor(p.budget / product.price),
    );
    for (let count = 1; count <= maxCount; count++) {
      const cost = count * product.price;
      const coverage = Math.min(1, (count * product.pack) / f.need);
      const detail = choiceMetrics(f, product, count, maxUnit, p);
      options.push({
        product,
        count,
        cost,
        coverage,
        extra: detail.extra,
        score: objective(f, cost, coverage, detail.metrics, detail.quality, p),
        metrics: detail.metrics,
        contributions: detail.contributions,
        reason: `Covers ${Math.round(coverage * 100)}% of the forecast gap; ${Number(detail.extra.toFixed(2))} ${f.category.unit} extra. ${p.mode ?? "minimal-waste"} mode; ${productCheck(product, p).reasons.join(" ")}`,
      });
    }
  }
  return options;
}
export function candidateDetails(f, products, p) {
  const candidates = products.filter(
    (product) => product.category === f.category.id,
  );
  const eligible = candidates.filter(
    (product) => productCheck(product, p).status === "Match",
  );
  const maxUnit = Math.max(
    0.0001,
    ...eligible.map((product) => product.price / product.pack),
  );
  return candidates
    .map((product) => {
      const check = productCheck(product, p);
      const count = Math.max(
        1,
        Math.min(100, Math.ceil(f.need / Math.max(0.0001, product.pack))),
      );
      const detail = choiceMetrics(f, product, count, maxUnit, p);
      return {
        product,
        check,
        metrics: detail.metrics,
        contributions: detail.contributions,
        score:
          check.status === "Match"
            ? Math.round(detail.quality * 10000) / 100
            : 0,
        reason:
          check.status !== "Match"
            ? check.reasons.join(" ")
            : `Reference option: ${count} pack${count === 1 ? "" : "s"}, ${money(count * product.price)}, ${Number(detail.extra.toFixed(2))} ${f.category.unit} extra. ${product.eco === "unknown" || !product.eco ? "Packaging evidence unknown; eco score is zero." : "Packaging attribute is a labelled catalogue field."}`,
      };
    })
    .sort(
      (a, b) =>
        Number(b.check.status === "Match") -
          Number(a.check.status === "Match") ||
        b.score - a.score ||
        a.product.price - b.product.price ||
        a.product.id.localeCompare(b.product.id),
    );
}
// Multiple-choice knapsack: one pack/count option per category, exact pence budget.
export function optimise(categories, products, p, asOf = todayISO()) {
  const forecasts = categories.map((c) => predict(c, p, asOf));
  let states = new Map([[0, { score: 0, items: [] }]]);
  for (const forecast of forecasts) {
    const options = choices(forecast, products, p);
    const next = new Map();
    for (const [spent, state] of states) {
      for (const option of options) {
        const cost = spent + option.cost;
        if (cost > p.budget) continue;
        const score = state.score + option.score;
        const old = next.get(cost);
        if (!old || score > old.score + 1e-9)
          next.set(cost, { score, items: [...state.items, option] });
      }
    }
    let best = -Infinity;
    states = new Map(
      [...next.entries()]
        .sort((a, b) => a[0] - b[0])
        .filter(([, state]) => {
          if (state.score <= best + 1e-9) return false;
          best = state.score;
          return true;
        }),
    );
  }
  const winner = [...states.entries()].sort(
    (a, b) => b[1].score - a[1].score || a[0] - b[0],
  )[0]?.[1];
  return forecasts.map((forecast, index) => ({
    forecast,
    choice: winner?.items[index] ?? choices(forecast, products, p)[0],
  }));
}
export function promotionBaseline(categories, products, p, asOf = todayISO()) {
  let remaining = p.budget;
  return categories.map((category) => {
    const forecast = predict(category, p, asOf);
    const product = products
      .filter(
        (item) =>
          item.category === category.id &&
          item.price <= remaining &&
          productCheck(item, p).status === "Match",
      )
      .sort((a, b) => b.discount - a.discount || a.price - b.price)[0];
    if (!product) return { forecast, choice: choices(forecast, [], p)[0] };
    remaining -= product.price;
    return {
      forecast,
      choice: {
        product,
        count: 1,
        cost: product.price,
        coverage:
          forecast.need === 0 ? 1 : Math.min(1, product.pack / forecast.need),
        extra: Math.max(0, product.pack - forecast.need),
        score: 0,
        reason: "Highest simulated discount; does not check existing stock.",
      },
    };
  });
}
export function totals(plan) {
  const required = plan.filter((item) => item.forecast.need > 0);
  return {
    cost: plan.reduce((sum, item) => sum + item.choice.cost, 0),
    coverage: required.length
      ? required.reduce((sum, item) => sum + item.choice.coverage, 0) /
        required.length
      : 1,
    unnecessary: plan.filter(
      (item) => item.forecast.need === 0 && item.choice.count > 0,
    ).length,
    extraCategories: plan.filter((item) => item.choice.extra > 0).length,
  };
}
