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
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum &&
    (!integer || Number.isInteger(value))
  );
}

export function isISODate(value) {
  if (typeof value !== "string") return false;
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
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

// 上次估计占 55%，当天实际用量占 45%。没有记录的日子跳过。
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
      if (Number.isFinite(observation) && observation >= 0) rate = 0.45 * observation + 0.55 * rate;
    }
    return { rate, observedDays: category.history.length, lastDate: null };
  }
  // 多天的用量先平摊。同一天的多笔记录先相加，再更新一次估计。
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
      // 这段时间每天用量相同，可以一次算完连续多天的加权平均。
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

// 只在旅行或访客开始、结束时分段，各段总用量 = 天数 × 日用量 × 倍数。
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

  // 从上次盘点日开始估算消耗，保留当时的盘点记录。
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
    // 扣除浮点误差，避免把 5.0000000001 向上取整成 6。
    return Math.max(0, Math.ceil(missing - 1e-9));
  }

  // 先算多久用完，再算多久会动用备用量。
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
    depletionDate:
      Number.isFinite(days) && days <= 36500 ? addDays(asOf, Math.floor(days + 1e-9)) : null,
    status,
  };
}

const clean = (value) => (typeof value === "string" ? value.trim().toLocaleLowerCase("en-GB") : "");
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
    else if (product.fragrance !== "no") unknowns.push("Fragrance attribute is unknown.");
    else matches.push("Marked fragrance-free in this catalogue.");
  }
  const excludedBrands = (p.excludedBrands ?? []).map(clean).filter(Boolean);
  if (excludedBrands.length) {
    if (!clean(product.brand))
      unknowns.push("Brand is unknown; brand exclusions cannot be checked.");
    else if (excludedBrands.includes(clean(product.brand)))
      conflicts.push(`Excluded brand: ${product.brand}.`);
    else matches.push("Brand does not match your exclusions.");
  }
  const excludedIngredients = (p.excludedIngredients ?? []).map(clean).filter(Boolean);
  if (excludedIngredients.length) {
    const validList =
      Array.isArray(product.ingredients) &&
      product.ingredients.every((value) => typeof value === "string");
    const ingredients = validList ? product.ingredients : [];
    const known =
      validList &&
      (product.ingredientsKnown === true ||
        (product.ingredientsKnown == null && ingredients.length > 0));
    if (!known) unknowns.push("Ingredient data is unknown; exclusions cannot be checked.");
    else {
      const listed = ingredients.map(clean);
      const found = excludedIngredients.filter((ingredient) =>
        listed.some((value) => value.includes(ingredient)),
      );
      if (found.length) conflicts.push(`Excluded listed ingredient: ${found.join(", ")}.`);
      else
        matches.push(
          "No listed ingredient matches your exclusions. This is not a safety assessment.",
        );
    }
  }
  return {
    status: conflicts.length ? "Conflict" : unknowns.length ? "Unknown" : "Match",
    reasons: [...conflicts, ...unknowns, ...matches].length
      ? [...conflicts, ...unknowns, ...matches]
      : ["No active hard constraints. Ingredient suitability has not been assessed."],
  };
}

export function normalisedWeights(p) {
  const value = (weight) => (Number.isFinite(weight) ? Math.max(0, weight ?? 0) : 0);
  const weights = {
    price: value(p.priceWeight),
    need: value(p.needWeight),
    preference: value(p.preferenceWeight),
    eco: value(p.ecoWeight),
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
  const fragranceFit = product.fragrance === "no" ? 1 : product.fragrance !== "yes" ? 0.25 : 0.5;
  const metrics = {
    price: Math.max(0, 1 - product.price / product.pack / maxUnit),
    need: 1 / (1 + extra / Math.max(1, f.need)),
    preference: preferred.length ? brandFit * 0.8 + fragranceFit * 0.2 : fragranceFit,
    eco: product.eco === "yes" ? 1 : 0,
  };
  const weights = normalisedWeights(p);
  const contributions = {
    price: weights.price * metrics.price,
    need: weights.need * metrics.need,
    preference: weights.preference * metrics.preference,
    eco: p.ecoPackaging ? weights.eco * metrics.eco : 0,
  };
  const quality =
    contributions.price + contributions.need + contributions.preference + contributions.eco;
  return { extra, metrics, contributions, quality };
}

function objective(f, cost, coverage, metrics, quality, p) {
  const urgency = 1 + f.category.priority * 0.25 + (f.days <= p.lead ? 0.5 : 0);
  const mode = p.mode ?? "minimal-waste";
  let secondary = metrics.need + quality * 0.0001;
  if (mode === "lowest-cost") secondary = 1 - cost / Math.max(1, p.budget + 1) + quality * 0.0001;
  if (mode === "preference-first")
    secondary =
      metrics.preference * 0.8 + metrics.eco * (p.ecoPackaging ? 0.2 : 0) + quality * 0.0001;
  if (mode === "balanced") secondary = quality;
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
    (product) => product.category === f.category.id && productCheck(product, p).status === "Match",
  );
  const maxUnit = Math.max(0.0001, ...candidates.map((product) => product.price / product.pack));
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
// Describe an exact task quantity using the same forecast and catalogue scale
// as the optimiser. Quality remains a percentage; objectiveScore ranks modes.
export function choiceDetails(f, product, count, products, p) {
  const check = productCheck(product, p);
  const eligible = products
    .filter((item) => item.category === f.category.id)
    .filter((product) => productCheck(product, p).status === "Match");
  const maxUnit = Math.max(0.0001, ...eligible.map((product) => product.price / product.pack));
  const validQuantity = Number.isInteger(count) && count >= 0 && count <= 100;
  const validProduct =
    Number.isFinite(product.pack) &&
    product.pack > 0 &&
    Number.isSafeInteger(product.price) &&
    product.price > 0;
  const quantity = validQuantity ? count : 0;
  const cost = validProduct ? quantity * product.price : 0;
  const coverage =
    f.need > 0 && validProduct
      ? Math.min(1, (quantity * product.pack) / f.need)
      : f.need === 0
        ? 1
        : 0;
  const detail = validProduct
    ? choiceMetrics(f, product, quantity, maxUnit, p)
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
      check.status === "Match" && quantity > 0 && f.need > 0
        ? objective(f, cost, coverage, detail.metrics, detail.quality, p)
        : 0,
    affordable: validProduct && validQuantity && quantity > 0 && cost <= p.budget,
  };
}

export function candidateDetails(f, products, p) {
  const candidates = products.filter((product) => product.category === f.category.id);
  const best = new Map();
  for (const option of choices(f, products, p)) {
    if (!option.product) continue;
    const old = best.get(option.product.id);
    if (
      !old ||
      option.score > old.score + 1e-9 ||
      (Math.abs(option.score - old.score) <= 1e-9 && option.cost < old.cost)
    )
      best.set(option.product.id, option);
  }
  return candidates
    .map((product) => {
      const referenceCount =
        f.need > 0 && Number.isFinite(product.pack) && product.pack > 0
          ? Math.max(1, Math.min(100, Math.ceil(f.need / product.pack)))
          : 0;
      const count = best.get(product.id)?.count ?? referenceCount;
      const detail = choiceDetails(f, product, count, products, p);
      return {
        ...detail,
        recommended: best.has(product.id),
        reason:
          detail.check.status !== "Match"
            ? detail.check.reasons.join(" ")
            : f.need === 0
              ? "Current stock covers the planning period and safety stock. No purchase is needed."
              : !detail.affordable
                ? "No pack fits the remaining budget after other shopping items."
                : `Reference option: ${count} pack${count === 1 ? "" : "s"}, ${money(detail.cost)}, ${Number(detail.extra.toFixed(2))} ${f.category.unit} extra. ${p.mode ?? "minimal-waste"} mode. ${!p.ecoPackaging ? "Packaging preference is off; eco contribution is zero." : product.eco !== "yes" ? "No positive packaging evidence; eco contribution is zero." : "Packaging attribute is a labelled catalogue field."}`,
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

// 每类用品可以选一个规格和件数，也可以不买。金额一律按便士计算。
export function optimise(categories, products, prefs, asOf = todayISO()) {
  const forecasts = categories.map((category) => predict(category, prefs, asOf));
  let plans = new Map([[0, { score: 0, items: [] }]]);
  let winner;

  for (const forecast of forecasts) {
    const options = choices(forecast, products, prefs);
    const next = new Map();

    // 给每张已有清单加上这一类用品。相同花费只留得分更高的清单。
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

    // 从便宜到贵查看。更贵又不加分的清单，下一轮无需再比较。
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
