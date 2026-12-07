import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  predict, optimise, defaultPrefs, totals, choices, projectedStock,
  estimateDemand, normalisedWeights, productCheck, candidateDetails, addDays, daysBetween,
} from '../docs/assets/engine.js';
import {seedCategories, products} from '../docs/assets/data.js';

const category = overrides => ({
  id: 'test', name: 'Test supply', unit: 'ml', stock: 0, daily: 10,
  priority: 2, history: [], ...overrides,
});
const product = overrides => ({
  id: 'test-product', category: 'test', name: 'Test product', pack: 100,
  price: 150, fragrance: 'no', barcode: 'DEMO-TEST', ingredients: [],
  ingredientsKnown: true, discount: 0, brand: 'Known brand', eco: 'no', ...overrides,
});

test('buy-by dates never round beyond the available stock or lead time', () => {
  const c = {...seedCategories[0], stock: 1, daily: 2, history: []};
  assert.equal(predict(c, {...defaultPrefs, lead: 0}).buyIn, 0);
  assert.equal(predict({...c, stock: 17}, {...defaultPrefs, lead: 3}).buyIn, 5);
});

test('forecast preserves legacy smoothing while including safety stock', () => {
  const c = {...seedCategories[0], stock: 10, daily: 2, history: [4]};
  const f = predict(c, {...defaultPrefs, horizon: 10});
  assert.ok(Math.abs(f.rate - 2.9) < 1e-9);
  assert.equal(f.need, 19);
  assert.equal(predict({...c, safetyStock: 5}, {...defaultPrefs, horizon: 10}).need, 24);
});

test('dated actual usage is divided by its interval, ordered, and never double counted with legacy history', () => {
  const c = category({history: [999], observations: [
    {date: '2026-12-10', amount: 40, days: 2},
    {date: '2026-12-08', amount: 10, days: 1},
    {date: '2026-12-20', amount: 1000, days: 1},
  ]});
  const f = predict(c, defaultPrefs, '2026-12-11');
  assert.ok(Math.abs(f.rate - 16.975) < 1e-9);
  assert.equal(f.confidence, 'Limited history');
});

test('recorded stock stays intact while dated projections and daily/weekly/monthly gaps change', () => {
  const c = category({stock: 600, daily: 40, safetyStock: 80, stockDate: '2026-12-07'});
  const f = predict(c, defaultPrefs, '2026-12-14');
  assert.equal(c.stock, 600);
  assert.equal(f.estimatedStock, 320);
  assert.equal(f.dayNeed, 0);
  assert.equal(f.weekNeed, 40);
  assert.equal(f.monthNeed, 960);
  assert.equal(f.dailyDemand, 40);
  assert.equal(f.weeklyDemand, 280);
  assert.equal(f.monthlyDemand, 1200);
  assert.equal(f.depletionDate, '2026-12-22');
});

test('travel and visitors change projected consumption only within their inclusive dates', () => {
  const c = category({stock: 600, daily: 40, stockDate: '2026-12-07'});
  const travel = {...defaultPrefs, adjustments: [
    {id: 'trip', start: '2026-12-14', end: '2026-12-20', multiplier: 0, label: 'Away'},
  ]};
  assert.equal(estimateDemand(c, travel, 7, '2026-12-14'), 0);
  assert.equal(projectedStock(c, travel, '2026-12-21'), 320);
  assert.equal(predict(c, travel, '2026-12-07').depletionDate, '2026-12-29');
  const guests = {...defaultPrefs, adjustments: [
    {id: 'guests', start: '2026-12-08', end: '2026-12-09', multiplier: 2, label: 'Visitors'},
  ]};
  assert.equal(estimateDemand(c, guests, 4, '2026-12-07'), 240);
});

test('safety stock makes the buy-by date earlier and reports low stock in words', () => {
  const c = category({stock: 100, daily: 10, safetyStock: 20});
  assert.equal(predict(c, {...defaultPrefs, lead: 3}).buyIn, 5);
  assert.equal(predict({...c, stock: 20}, defaultPrefs).status, 'Running low');
  assert.equal(predict({...c, stock: 40}, defaultPrefs).status, 'Refill soon');
  assert.equal(predict({...c, stock: 1000}, defaultPrefs).status, 'Overstocked');
});

test('no purchase when inventory covers both the horizon and safety stock', () => {
  const c = {...seedCategories[0], stock: 10000};
  const [p] = optimise([c], products, defaultPrefs);
  assert.equal(p.choice.count, 0);
  assert.equal(p.forecast.need, 0);
});

test('zero usage produces zero need without safety stock and never invents a depletion date', () => {
  const c = category({daily: 0});
  const f = predict(c, defaultPrefs);
  assert.equal(f.need, 0);
  assert.equal(f.days, Infinity);
  assert.equal(f.depletionDate, null);
  assert.equal(predict({...c, safetyStock: 3}, defaultPrefs).need, 3);
});

test('hard exclusions distinguish conflict from missing information and never accept unknown as safe', () => {
  const p = {...defaultPrefs, fragranceFree: true, excludedBrands: ['Blocked'], excludedIngredients: ['Fragrance']};
  assert.equal(productCheck(product({brand: 'Blocked'}), p).status, 'Conflict');
  assert.equal(productCheck(product({fragrance: 'unknown'}), p).status, 'Unknown');
  assert.equal(productCheck(product({ingredientsKnown: false}), p).status, 'Unknown');
  assert.equal(productCheck(product({ingredients: ['Water', 'Fragrance blend']}), p).status, 'Conflict');
  const allowed = product({id: 'allowed'});
  const catalogue = [allowed, product({id: 'unknown', ingredientsKnown: false}), product({id: 'bad', brand: 'Blocked'})];
  assert.ok(choices(predict(category(), p), catalogue, p).every(option => !option.product || option.product.id === allowed.id));
});

test('all-zero weights have a documented normalized fallback; eco unknown receives no points', () => {
  const p = {...defaultPrefs, priceWeight: 0, needWeight: 0, preferenceWeight: 0, ecoWeight: 0};
  assert.deepEqual(normalisedWeights(p), {price: .45, need: .4, preference: .15, eco: 0});
  assert.deepEqual(normalisedWeights({...p, ecoPackaging: true}), {price: .45, need: .4, preference: .15, eco: 0});
  const eco = {...p, ecoWeight: 100};
  assert.deepEqual(normalisedWeights(eco), {price: 0, need: 0, preference: 0, eco: 1});
  const f = predict(category(), eco);
  const details = candidateDetails(f, [product({eco: 'unknown'})], eco);
  assert.equal(details[0].metrics.eco, 0);
  assert.equal(details[0].contributions.eco, 0);
});

test('three modes select lower payment, closer pack fit, or preferred brand on the same need', () => {
  const c = category();
  const catalogue = [
    product({id: 'cheap', pack: 200, price: 100, fragrance: 'yes', brand: 'Other'}),
    product({id: 'fit', pack: 100, price: 180, fragrance: 'yes', brand: 'Other'}),
    product({id: 'preferred', pack: 150, price: 250, brand: 'Favourite'}),
  ];
  const p = {...defaultPrefs, budget: 1000, horizon: 10, preferredBrands: ['Favourite']};
  const result = mode => optimise([c], catalogue, {...p, mode})[0].choice.product.id;
  assert.equal(result('lowest-cost'), 'cheap');
  assert.equal(result('minimal-waste'), 'fit');
  assert.equal(result('preference-first'), 'preferred');
});

test('all modes stay within an integer-pence budget and explicit constraints', () => {
  for (const mode of ['lowest-cost', 'preference-first', 'minimal-waste']) {
    for (const budget of [0, 100, 500, 1500, 3500]) {
      const p = {...defaultPrefs, budget, fragranceFree: true, mode};
      const plan = optimise(seedCategories, products, p);
      assert.ok(totals(plan).cost <= budget);
      assert.ok(plan.every(item => Number.isInteger(item.choice.count)));
      assert.ok(plan.every(item => !item.choice.product || item.choice.product.fragrance === 'no'));
    }
  }
});

test('all modes match exhaustive search on small catalogues including tie-breaking by lower cost', () => {
  const cats = seedCategories.slice(0, 3);
  for (const mode of ['lowest-cost', 'preference-first', 'minimal-waste']) {
    const p = {...defaultPrefs, budget: 1300, mode};
    const groups = cats.map(c => choices(predict(c, p), products, p));
    let best = -Infinity;
    let cheapest = Infinity;
    for (const a of groups[0]) for (const b of groups[1]) for (const c of groups[2]) {
      const cost = a.cost + b.cost + c.cost;
      const score = a.score + b.score + c.score;
      if (cost <= p.budget && (score > best + 1e-9 || (Math.abs(score - best) < 1e-9 && cost < cheapest))) {
        best = score;
        cheapest = cost;
      }
    }
    const plan = optimise(cats, products, p);
    assert.ok(Math.abs(plan.reduce((sum, item) => sum + item.choice.score, 0) - best) < 1e-8);
    assert.equal(totals(plan).cost, cheapest);
  }
});

test('tight budget prioritises urgent high-priority demand and marks others unmet', () => {
  const cats = [category({id: 'urgent', priority: 3, stock: 0}), category({id: 'later', priority: 1, stock: 0})];
  const catalogue = [product({id: 'a', category: 'urgent', price: 100}), product({id: 'b', category: 'later', price: 100})];
  const plan = optimise(cats, catalogue, {...defaultPrefs, budget: 100, horizon: 10});
  assert.equal(plan[0].choice.count, 1);
  assert.equal(plan[1].choice.count, 0);
  assert.equal(plan[1].choice.coverage, 0);
});

test('candidate scores explain normalized contributions and retain exclusions', () => {
  const p = {...defaultPrefs, fragranceFree: true};
  const details = candidateDetails(predict(category(), p), [product(), product({id: 'excluded', fragrance: 'yes'})], p);
  const eligible = details.find(item => item.product.id === 'test-product');
  const score = Object.values(eligible.contributions).reduce((sum, value) => sum + value, 0) * 100;
  assert.ok(Math.abs(score - eligible.score) < .006);
  assert.equal(details.find(item => item.product.id === 'excluded').check.status, 'Conflict');
});

test('calendar arithmetic remains deterministic across leap days and daylight-saving changes', () => {
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.throws(() => addDays('2026-02-30', 1), /Invalid/);
});


test('splitting same-day usage into multiple clicks cannot bias the EMA', () => {
  const base = category({daily: 10});
  const one = {...base, observations: [{date: '2026-12-10', amount: 20, days: 1}]};
  const split = {...base, observations: [
    {date: '2026-12-10', amount: 7, days: 1},
    {date: '2026-12-10', amount: 13, days: 1},
  ]};
  assert.equal(predict(one, defaultPrefs, '2026-12-11').rate, predict(split, defaultPrefs, '2026-12-11').rate);
  const interval = {...base, observations: [{date: '2026-12-10', amount: 40, days: 2}]};
  const days = {...base, observations: [
    {date: '2026-12-09', amount: 20, days: 1},
    {date: '2026-12-10', amount: 20, days: 1},
  ]};
  assert.equal(predict(interval, defaultPrefs, '2026-12-11').rate, predict(days, defaultPrefs, '2026-12-11').rate);
});

test('a stale usage history is marked limited, and unobserved days are not invented as zero', () => {
  const c = category({observations: [{date: '2026-10-01', amount: 70, days: 7}]});
  const f = predict(c, defaultPrefs, '2026-12-07');
  assert.equal(f.rate, 10);
  assert.equal(f.confidence, 'Limited history');
});
