import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../docs/assets/storage.js';
import { todayISO, addDays } from '../docs/assets/engine.js';
import { availableBudget, catalogue, currentPlan, taskList, recordStock, modifyTask, rejectTask, restoreTask, completeTask, dueTasks } from '../docs/assets/household.js';

function smallHousehold() {
  const state = initialState();
  state.categories = [
    { id: 'soap', name: 'Hand wash', unit: 'ml', stock: 10, stockDate: todayISO(), daily: 10, priority: 3, history: [], safetyStock: 5, observations: [] },
    { id: 'custom', name: 'Kitchen cleaner', unit: 'ml', stock: 0, stockDate: todayISO(), daily: 10, priority: 2, history: [], safetyStock: 0, observations: [] },
  ];
  state.prefs = { ...state.prefs, horizon: 7, budget: 500, fragranceFree: false, preferredBrands: [], excludedBrands: [], excludedIngredients: [], shoppingDay: -1, shoppingFrequency: 7 };
  state.customProducts = [
    { id: 'hand-small', category: 'soap', name: 'Small soap', pack: 100, price: 100, fragrance: 'no', barcode: '9001', ingredients: [], ingredientsKnown: true, discount: 0 },
    { id: 'kitchen-small', category: 'custom', name: 'Small cleaner', pack: 100, price: 100, fragrance: 'no', barcode: '9002', ingredients: [], ingredientsKnown: true, discount: 0 },
  ];
  return state;
}

test('dated use and disposal update factual stock and preserve an auditable ledger', () => {
  const state = smallHousehold();
  recordStock(state, { categoryId: 'soap', kind: 'use', quantity: 4, days: 2, note: 'Used over two days' });
  assert.equal(state.categories[0].stock, 6);
  assert.deepEqual(state.categories[0].observations, [{ date: todayISO(), amount: 4, days: 2 }]);
  recordStock(state, { categoryId: 'soap', kind: 'discard', quantity: 1 });
  assert.equal(state.categories[0].stock, 5);
  assert.equal(state.ledger[0].before, 6);
  assert.equal(state.ledger[0].after, 5);
  assert.equal(state.ledger[1].before, 10);
  assert.equal(state.ledger[1].after, 6);
  assert.throws(() => recordStock(state, { categoryId: 'soap', kind: 'use', quantity: 20 }), /cannot exceed/);
  assert.equal(state.categories[0].stock, 5);
  assert.equal(state.ledger.length, 2);
});

test('record corrections, initial stock, and item deletion remain traceable', () => {
  const state = smallHousehold();
  recordStock(state, { categoryId: 'soap', kind: 'correction', quantity: 32, note: 'Measured the bottle' });
  assert.equal(state.categories[0].stock, 32);
  assert.equal(state.ledger[0].quantity, 22);
  state.categories.push({ id: 'new', name: 'New item', unit: 'items', stock: 3, daily: 1, priority: 1, history: [] });
  recordStock(state, { categoryId: 'new', kind: 'create', quantity: 3 });
  assert.equal(state.ledger[0].before, 0);
  assert.equal(state.ledger[0].after, 3);
  recordStock(state, { categoryId: 'new', kind: 'delete', quantity: 0 });
  assert.equal(state.categories.some(item => item.id === 'new'), false);
  assert.equal(state.ledger[0].kind, 'delete');
  assert.equal(state.ledger[0].before, 3);
});

test('future or out-of-order actual events fail before changing stock or history', () => {
  const state = smallHousehold();
  const original = structuredClone(state);
  for (const date of [addDays(todayISO(), 1), addDays(todayISO(), -1), '2026-02-31']) {
    assert.throws(() => recordStock(state, { categoryId: 'soap', kind: 'purchase', quantity: 10, date }), /future|later|valid date/);
  }
  assert.deepEqual(state, original);
});

test('a manual product and quantity reserve budget before automatic recommendations', () => {
  const state = smallHousehold();
  const task = taskList(state).find(item => item.categoryId === 'soap');
  assert.ok(task);
  modifyTask(state, { id: task.id, productId: 'hand-small', count: 3, date: addDays(todayISO(), 2), status: 'postponed' });
  const plan = currentPlan(state);
  const soap = plan.find(item => item.forecast.category.id === 'soap');
  assert.equal(soap.choice.product.id, 'hand-small');
  assert.equal(soap.choice.count, 3);
  assert.ok(plan.reduce((sum, item) => sum + item.choice.cost, 0) <= state.prefs.budget);
  assert.equal(taskList(state).find(item => item.id === task.id).date, addDays(todayISO(), 2));
});

test('reject and restore recalculate the basket, and hard preference changes block a manual choice', () => {
  const state = smallHousehold();
  const task = taskList(state).find(item => item.categoryId === 'soap');
  rejectTask(state, task.id);
  assert.equal(currentPlan(state).find(item => item.forecast.category.id === 'soap').choice.count, 0);
  assert.equal(taskList(state).find(item => item.id === task.id).status, 'cancelled');
  restoreTask(state, task.id);
  assert.ok(currentPlan(state).find(item => item.forecast.category.id === 'soap').choice.count > 0);
  modifyTask(state, { id: task.id, productId: 'hand-small', count: 1 });
  state.customProducts.find(item => item.id === 'hand-small').fragrance = 'unknown';
  state.prefs.fragranceFree = true;
  const changed = taskList(state).find(item => item.id === task.id);
  assert.match(changed.issue, /preferences|budget/);
  assert.equal(currentPlan(state).find(item => item.forecast.category.id === 'soap').choice.count, 0);
  const original = structuredClone(state);
  assert.throws(() => completeTask(state, task.id), /preferences|budget/);
  assert.deepEqual(state, original);
});

test('completing a purchase updates inventory, budget and ledger exactly once', () => {
  const state = smallHousehold();
  const task = taskList(state).find(item => item.categoryId === 'soap');
  modifyTask(state, { id: task.id, productId: 'hand-small', count: 1 });
  completeTask(state, task.id);
  assert.equal(state.categories[0].stock, 110);
  assert.equal(state.prefs.budget, 400);
  assert.equal(state.ledger[0].kind, 'purchase');
  assert.equal(state.ledger[0].cost, 100);
  assert.equal(state.tasks.find(item => item.id === task.id).status, 'completed');
  assert.throws(() => completeTask(state, task.id), /already/);
  assert.equal(state.categories[0].stock, 110);
  recordStock(state, { categoryId: 'soap', kind: 'correction', quantity: 0 });
  const nextTask = taskList(state).find(item => item.categoryId === 'soap' && item.status === 'planned');
  assert.ok(nextTask);
  assert.notEqual(nextTask.id, task.id);
});

test('empty inventories have no plans or due tasks and deleted categories leave no catalogue entries', () => {
  const state = smallHousehold();
  for (const category of [...state.categories]) recordStock(state, { categoryId: category.id, kind: 'delete', quantity: 0 });
  assert.deepEqual(currentPlan(state), []);
  assert.deepEqual(taskList(state), []);
  assert.deepEqual(dueTasks(state), []);
  assert.deepEqual(catalogue(state), []);
});

test('fixed shopping weekday chooses an earlier visit when possible and never misses the refill deadline', () => {
  const state = smallHousehold();
  state.categories[0].stock = 100;
  state.categories[0].safetyStock = 0;
  state.prefs.horizon = 30;
  const today = new Date(todayISO() + 'T12:00:00').getDay();
  state.prefs.shoppingDay = (today + 2) % 7;
  const task = taskList(state).find(item => item.categoryId === 'soap');
  assert.equal(task.date, addDays(todayISO(), 2));
  assert.equal(new Date(task.date + 'T12:00:00').getDay(), state.prefs.shoppingDay);
  assert.ok(task.date <= addDays(todayISO(), 7));
});


test('monthly spending caps purchases independently of the remaining planning allowance', () => {
  const state = smallHousehold();
  state.prefs.monthlyBudget = 200;
  recordStock(state, { categoryId: 'soap', kind: 'purchase', quantity: 100, cost: 150 });
  assert.equal(state.prefs.budget, 350);
  assert.equal(availableBudget(state), 50);
  assert.ok(currentPlan(state).reduce((sum, item) => sum + item.choice.cost, 0) <= 50);
  const unchanged = structuredClone(state);
  assert.throws(() => recordStock(state, { categoryId: 'soap', kind: 'purchase', quantity: 100, cost: 100 }), /month/);
  assert.deepEqual(state, unchanged);
  const nextMonth = addDays(todayISO().slice(0, 7) + '-01', 32).slice(0, 7) + '-01';
  assert.equal(availableBudget(state, nextMonth), 200);
  assert.equal(state.prefs.budget, 350, 'A new month does not reset the planning allowance');
  assert.ok(currentPlan(state, nextMonth).reduce((sum, item) => sum + item.choice.cost, 0) <= 200);
});
