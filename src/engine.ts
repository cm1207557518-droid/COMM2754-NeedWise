export type Category = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  daily: number;
  priority: number;
  history: number[];
};
export type Product = {
  id: string;
  category: string;
  name: string;
  pack: number;
  price: number;
  fragrance: 'yes' | 'no' | 'unknown';
  barcode: string;
  ingredients: string[];
  discount: number;
};
export type Preferences = {
  budget: number;
  horizon: number;
  priceWeight: number;
  needWeight: number;
  preferenceWeight: number;
  fragranceFree: boolean;
  lead: number;
};
export type Choice = {
  product: Product | null;
  count: number;
  cost: number;
  coverage: number;
  extra: number;
  score: number;
  reason: string;
};
export type Forecast = {
  category: Category;
  rate: number;
  days: number;
  need: number;
  buyIn: number;
};
export type Plan = { forecast: Forecast; choice: Choice }[];
export const money = (pence: number) => `£${(pence / 100).toFixed(2)}`;
export const defaultPrefs: Preferences = {
  budget: 3500,
  horizon: 30,
  priceWeight: 45,
  needWeight: 40,
  preferenceWeight: 15,
  fragranceFree: false,
  lead: 3,
};
export function predict(c: Category, p: Preferences): Forecast {
  let rate = c.daily;
  for (const observation of c.history) rate = 0.45 * observation + 0.55 * rate;
  rate = Math.max(0, rate);
  const days = rate > 0 ? c.stock / rate : Infinity;
  // Round the buy-by date down: a half-day supply must not be scheduled for tomorrow.
  return {
    category: c,
    rate,
    days,
    need: Math.max(0, Math.ceil(p.horizon * rate - c.stock - 1e-9)),
    buyIn: Math.max(0, Math.floor(days - p.lead + 1e-9)),
  };
}
export function choices(
  f: Forecast,
  products: Product[],
  p: Preferences,
): Choice[] {
  const empty: Choice = {
    product: null,
    count: 0,
    cost: 0,
    coverage: 0,
    extra: 0,
    score: 0,
    reason:
      f.need === 0
        ? 'Current stock covers the planning period.'
        : 'Not funded in this plan.',
  };
  if (f.need === 0) return [empty];
  const candidates = products.filter(
    (x) =>
      x.category === f.category.id &&
      x.pack > 0 &&
      x.price > 0 &&
      (!p.fragranceFree || x.fragrance === 'no'),
  );
  const maxUnit = Math.max(0.0001, ...candidates.map((x) => x.price / x.pack));
  const totalWeight = Math.max(
    1,
    p.priceWeight + p.needWeight + p.preferenceWeight,
  );
  const opts: Choice[] = [empty];
  for (const product of candidates) {
    // Consider partial purchases and the smallest full-coverage pack count.
    const maxCount = Math.min(
      100,
      Math.ceil(f.need / product.pack),
      Math.floor(p.budget / product.price),
    );
    for (let count = 1; count <= maxCount; count++) {
      const cost = count * product.price;
      const coverage = Math.min(1, (count * product.pack) / f.need);
      const extra = Math.max(0, count * product.pack - f.need);
      const priceScore = 1 - product.price / product.pack / maxUnit;
      const fitScore = 1 / (1 + extra / f.need);
      const prefScore =
        product.fragrance === 'no'
          ? 1
          : product.fragrance === 'unknown'
            ? 0.25
            : 0.5;
      const quality =
        (p.priceWeight * priceScore +
          p.needWeight * fitScore +
          p.preferenceWeight * prefScore) /
        totalWeight;
      // Need coverage dominates preferences. Priority upweights urgently needed categories.
      const urgency =
        1 + f.category.priority * 0.25 + (f.days <= p.lead ? 0.5 : 0);
      const score = urgency * (coverage * 10 + coverage * quality * 2);
      opts.push({
        product,
        count,
        cost,
        coverage,
        extra,
        score,
        reason: `Covers ${Math.round(coverage * 100)}% of the forecast gap; ${extra} ${f.category.unit} extra; ${product.fragrance === 'no' ? 'fragrance-free attribute' : 'fragrance attribute: ' + product.fragrance}.`,
      });
    }
  }
  return opts;
}
// Multiple-choice knapsack: one pack/count option per category, exact pence budget.
export function optimise(
  categories: Category[],
  products: Product[],
  p: Preferences,
): Plan {
  const forecasts = categories.map((c) => predict(c, p));
  let states = new Map<number, { score: number; items: Choice[] }>([
    [0, { score: 0, items: [] }],
  ]);
  for (const f of forecasts) {
    const opts = choices(f, products, p);
    const next = new Map<number, { score: number; items: Choice[] }>();
    for (const [spent, s] of states)
      for (const opt of opts) {
        const cost = spent + opt.cost;
        if (cost > p.budget) continue;
        const score = s.score + opt.score;
        const old = next.get(cost);
        if (!old || score > old.score + 1e-9)
          next.set(cost, { score, items: [...s.items, opt] });
      }
    // Discard dominated states to bound complexity.
    let best = -Infinity;
    states = new Map(
      [...next.entries()]
        .sort((a, b) => a[0] - b[0])
        .filter(([, s]) => {
          if (s.score <= best + 1e-9) return false;
          best = s.score;
          return true;
        }),
    );
  }
  const winner = [...states.entries()].sort(
    (a, b) => b[1].score - a[1].score || a[0] - b[0],
  )[0]?.[1];
  return forecasts.map((forecast, i) => ({
    forecast,
    choice: winner?.items[i] ?? choices(forecast, products, p)[0],
  }));
}
export function promotionBaseline(
  categories: Category[],
  products: Product[],
  p: Preferences,
): Plan {
  let remaining = p.budget;
  return categories.map((c) => {
    const forecast = predict(c, p);
    const product = products
      .filter(
        (x) =>
          x.category === c.id &&
          x.price <= remaining &&
          (!p.fragranceFree || x.fragrance === 'no'),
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
        reason: 'Highest simulated discount; does not check existing stock.',
      },
    };
  });
}
export function totals(plan: Plan) {
  const required = plan.filter((x) => x.forecast.need > 0);
  return {
    cost: plan.reduce((s, x) => s + x.choice.cost, 0),
    coverage: required.length
      ? required.reduce((s, x) => s + x.choice.coverage, 0) / required.length
      : 1,
    unnecessary: plan.filter((x) => x.forecast.need === 0 && x.choice.count > 0)
      .length,
    extraCategories: plan.filter((x) => x.choice.extra > 0).length,
  };
}
