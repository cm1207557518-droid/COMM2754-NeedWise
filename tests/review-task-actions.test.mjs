import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../src/storage.js";
import { addDays, todayISO } from "../src/engine.js";
import { saveMissionSelection, taskList, taskPurchase } from "../src/household.js";
import {
  confirmMissionCheck, missionSummary, prepareMission, startMission,
  startMissionShopping,
} from "../src/mission.js";
import { mount, prepareShop, rawState } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories = [{
    id: "soap", name: "Hand wash", unit: "ml", stock: 10,
    stockDate: todayISO(), stockMethod: "measured", packSize: 100,
    daily: 10, priority: 3, history: [], observations: [], safetyStock: 5,
  }];
  state.prefs = {
    ...state.prefs, budget: 3000, monthlyBudget: 5000, horizon: 14,
    nextShoppingDate: todayISO(), shoppingDay: -1, shoppingFrequency: 7,
  };
  state.customProducts = [{
    id: "local-soap", category: "soap", name: "Local hand wash",
    pack: 100, price: 100, fragrance: "no", barcode: "local-soap",
    ingredients: [], ingredientsKnown: true, discount: 0, brand: "Local",
    eco: "unknown", source: "Checked local price", priceDate: todayISO(),
    priceType: "snapshot",
  }];
  return state;
}

function shoppingState() {
  const state = household();
  startMission(state);
  for (const check of missionSummary(state).checks)
    confirmMissionCheck(state, check.categoryId);
  prepareMission(state);
  startMissionShopping(state);
  assert.ok(state.mission.plan.length);
  return state;
}

async function open(t, state, page) {
  const factory = new IDBFactory();
  await rawState(factory, state);
  return mount(t, factory, "#" + page);
}

function purchases(ui, date) {
  if (!ui.get("#calendarDateDialog").open)
    ui.get(`.calendar-day[data-calendar-date="${date}"]`).click();
  ui.get('[data-calendar-tab="purchases"]').click();
}

test("Shop offers ordinary per-task postponement, skipping and restoration through the existing comparison form", async (t) => {
  const ui = await open(t, household(), "shopping");
  await prepareShop(ui);
  const task = taskList(await rawState(ui.factory))[0];
  ui.get(`#missionPanel-review [data-postpone-task="${task.id}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.equal(ui.get('#taskForm [name="taskId"]').value, task.id);
  assert.equal(ui.get('#taskForm [name="taskAction"]').value, "postpone");
  ui.submit("#taskForm");
  await ui.settled();
  let saved = await rawState(ui.factory);
  assert.equal(saved.tasks.find((item) => item.id === task.id).date, addDays(task.date, 1));
  assert.equal(saved.tasks.find((item) => item.id === task.id).status, "postponed");
  assert.equal(saved.ledger.length, 0);

  ui.get(`#missionPanel-review [data-reject-task="${task.id}"]`).click();
  assert.equal(ui.get('#taskForm [name="taskAction"]').value, "skip");
  ui.submit("#taskForm");
  await ui.settled();
  saved = await rawState(ui.factory);
  assert.equal(saved.tasks.find((item) => item.id === task.id).status, "cancelled");
  const recovery = ui.get('[data-paged-list="skipped-purchases"]');
  assert.equal(recovery.closest("[data-mission-panel]").dataset.missionPanel, "review");
  assert.equal(recovery.dataset.pageSize, "3");
  assert.equal(recovery.dataset.mobileSize, "1");
  ui.get(`[data-paged-list="skipped-purchases"] [data-restore-task="${task.id}"]`).click();
  assert.equal(ui.get('#taskForm [name="taskAction"]').value, "restore");
  ui.submit("#taskForm");
  await ui.settled();
  saved = await rawState(ui.factory);
  assert.equal(saved.tasks.some((item) => item.id === task.id && item.status === "cancelled"), false);
  assert.equal(taskList(saved).find((item) => item.id === task.id).status, "planned");
  assert.equal(saved.ledger.length, 0);
});

test("legacy cancelled tasks are reachable in Shop and calendar without appearing as pending purchases", async (t) => {
  const state = household();
  const task = taskList(state)[0];
  state.tasks = [{ ...task, manual: true, status: "cancelled" }];
  const ui = await open(t, state, "calendar");
  const day = ui.get(`.calendar-day[data-calendar-date="${task.date}"]`);
  assert.equal(day.classList.contains("has-purchases"), false);
  purchases(ui, task.date);
  assert.ok(ui.get(`#calendarPanel-purchases [data-restore-task="${task.id}"]`));
  assert.equal(ui.document.querySelector("#calendarPanel-purchases [data-complete-task]"), null);
  assert.equal(ui.document.querySelector("#calendarPanel-purchases [data-reject-task]"), null);
  ui.get("[data-close-calendar]").click();
  ui.nav("shopping");
  ui.get("#missionTab-review").click();
  ui.get(`[data-paged-list="skipped-purchases"] [data-restore-task="${task.id}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(ui.factory);
  assert.equal(taskList(saved).find((item) => item.id === task.id).status, "planned");
  assert.equal(saved.ledger.length, 0);
});

test("calendar editing keeps task identity and does not bypass invalid quantity or date checks", async (t) => {
  const state = household();
  const task = taskList(state)[0];
  const ui = await open(t, state, "calendar");
  purchases(ui, task.date);
  ui.get(`#calendarPanel-purchases [data-edit-task="${task.id}"]`).click();
  assert.equal(ui.get('#taskForm [name="taskId"]').value, task.id);
  ui.fill("count", 0, "#taskForm");
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), true);
  ui.fill("count", task.count, "#taskForm");
  ui.fill("date", addDays(todayISO(), -1), "#taskForm");
  assert.equal(ui.get("#taskApply").hasAttribute("data-unavailable"), true);
  assert.deepEqual(await rawState(ui.factory), state);
  assert.equal(ui.get("#taskDialog").open, true);
});

test("calendar confirms a frozen shopping task using its saved mission price, not a new catalogue price", async (t) => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  for (const product of state.customProducts) product.price += 700;
  const ui = await open(t, state, "calendar");
  purchases(ui, item.date);
  const button = ui.get(`#calendarPanel-purchases [data-complete-task="${item.taskId}"]`);
  assert.equal(button.dataset.purchaseSource, "mission");
  assert.equal(button.disabled, false);
  let prompt = "";
  ui.window.confirm = (message) => { prompt = message; return true; };
  button.click();
  await ui.settled();
  const saved = await rawState(ui.factory);
  const event = saved.ledger.find((entry) => entry.kind === "purchase");
  assert.ok(event);
  assert.equal(event.cost, item.cost);
  assert.equal(event.quantity, item.count * item.pack);
  assert.equal(event.missionId, state.mission.id);
  assert.match(prompt, /as purchased\?/);
});

test("frozen task skipping and restoration retain Not bought and Put back semantics in calendar", async (t) => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  const ui = await open(t, state, "calendar");
  purchases(ui, item.date);
  assert.equal(ui.document.querySelector("#calendarPanel-purchases [data-reject-task]"), null);
  assert.equal(ui.document.querySelector("#calendarPanel-purchases [data-restore-task]"), null);
  ui.get(`#calendarPanel-purchases [data-mission-unavailable="${item.categoryId}"]`).click();
  await ui.settled();
  let saved = await rawState(ui.factory);
  assert.ok(saved.mission.unavailableCategoryIds.includes(item.categoryId));
  assert.equal(saved.tasks.some((task) => task.status === "cancelled"), false);
  assert.equal(saved.ledger.length, 0);
  purchases(ui, item.date);
  assert.equal(ui.document.querySelector("#calendarPanel-purchases [data-complete-task]"), null);
  ui.get(`#calendarPanel-purchases [data-mission-available="${item.categoryId}"]`).click();
  await ui.settled();
  saved = await rawState(ui.factory);
  assert.equal(saved.mission.unavailableCategoryIds.includes(item.categoryId), false);
  assert.equal(saved.ledger.length, 0);
});

test("postponing a frozen shopping selection preserves its purchase terms and source", async (t) => {
  const state = shoppingState();
  const item = state.mission.plan[0];
  saveMissionSelection(state, item.taskId, state.mission.id);
  const selection = structuredClone(state.tasks.find((task) => task.id === item.taskId).missionSelection);
  const ui = await open(t, state, "shopping");
  assert.equal(ui.document.querySelector("#missionPanel-review [data-reject-task]"), null);
  ui.get(`#missionPanel-review [data-postpone-task="${item.taskId}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  const saved = await rawState(ui.factory);
  const task = saved.tasks.find((entry) => entry.id === item.taskId);
  assert.equal(task.date, addDays(item.date, 1));
  assert.deepEqual(task.missionSelection, selection);
  assert.equal(taskPurchase(saved, item.taskId, todayISO(), "mission").cost, selection.cost);
  assert.equal(ui.get(`[data-complete-task="${item.taskId}"]`).dataset.purchaseSource, "mission");
  assert.equal(ui.get(`[data-complete-task="${item.taskId}"]`).disabled, false);
});
