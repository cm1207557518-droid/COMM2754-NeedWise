import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { addDays, money, todayISO } from "../src/engine.js";
import { initialState } from "../src/storage.js";
import { modifyTask } from "../src/household.js";
import {
  confirmMissionCheck,
  missionChecks,
  missionSummary,
  prepareMission,
  previewMissionPlan,
  startMission,
  startMissionShopping,
} from "../src/mission.js";
import {
  renderMissionSetup,
  renderMissionShopping,
} from "../src/mission-view.js";
import { installExperience } from "../src/experience.js";

function readyTrip() {
  const state = initialState();
  state.categories = [{
    id: "soap",
    name: "Hand wash",
    unit: "ml",
    stock: 10,
    daily: 10,
    stockDate: todayISO(),
    stockMethod: "estimated",
    priority: 3,
    history: [],
    observations: [],
    safetyStock: 0,
  }];
  state.prefs = {
    ...state.prefs,
    budget: 1000,
    monthlyBudget: 1000,
    horizon: 7,
    nextShoppingDate: todayISO(),
    fragranceFree: false,
    preferredBrands: [],
    excludedBrands: [],
    excludedIngredients: [],
  };
  startMission(state);
  for (const check of missionChecks(state)) {
    confirmMissionCheck(state, check.categoryId);
  }
  prepareMission(state);
  return state;
}

test("an updated list previews exactly the plan that confirmation saves", () => {
  const state = readyTrip();
  const original = structuredClone(state.mission.plan);
  const item = original[0];
  modifyTask(state, { id: item.taskId, count: item.count + 1 });
  const beforePreview = structuredClone(state);
  const candidate = previewMissionPlan(state);

  assert.equal(missionSummary(state).planChanged, true);
  assert.equal(candidate[0].count, item.count + 1);
  assert.deepEqual(state, beforePreview);
  assert.deepEqual(state.mission.plan, original);
  for (const html of [renderMissionSetup(state), renderMissionShopping(state)]) {
    assert.match(html, /Updated list to confirm/);
    assert.ok(html.includes(`${candidate[0].count} \u00d7 ${candidate[0].productName}`));
    assert.ok(html.includes(money(candidate[0].cost)));
    assert.ok(!html.includes(`${item.count} \u00d7 ${item.productName}`));
    assert.match(html, /Confirm the updated list/);
  }
  assert.deepEqual(state, beforePreview);
  prepareMission(state);
  assert.deepEqual(state.mission.plan, candidate);
});

test("a budget edit previews a replacement without saving the old snapshot", () => {
  const state = readyTrip();
  const original = structuredClone(state.mission.plan);
  state.prefs.budget = 0;
  const beforePreview = structuredClone(state);
  const candidate = previewMissionPlan(state);

  assert.notDeepEqual(candidate, original);
  const html = renderMissionSetup(state);
  assert.match(html, /Updated list to confirm/);
  assert.ok(html.includes(money(candidate.reduce((sum, item) => sum + item.cost, 0))));
  assert.deepEqual(state, beforePreview);
  assert.deepEqual(state.mission.plan, original);
  prepareMission(state);
  assert.deepEqual(state.mission.plan, candidate);
});

test("candidate previews cannot bypass pending stock checks", () => {
  const state = readyTrip();
  state.categories[0].stock = 15;
  const beforePreview = structuredClone(state);
  assert.throws(() => previewMissionPlan(state), /stock checks/);
  assert.deepEqual(state, beforePreview);
  const html = renderMissionSetup(state);
  assert.match(html, /Finish stock checks/);
  assert.doesNotMatch(html, /Confirm the updated list/);
});

test("the date tab shows the confirmed shop date without an update form while shopping", () => {
  const state = readyTrip();
  startMissionShopping(state);
  const confirmedDate = state.mission.shoppingDate;
  state.prefs.nextShoppingDate = addDays(confirmedDate, 5);
  const beforeRender = structuredClone(state);
  const html = renderMissionSetup(state);
  const [year, month, day] = confirmedDate.split("-");
  const monthName = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(month) - 1];

  assert.match(html, /Confirmed shopping date/);
  assert.ok(html.includes(`${Number(day)} ${monthName} ${year}`));
  assert.doesNotMatch(html, /id="weeklyPlanForm"/);
  assert.doesNotMatch(html, /Update this shop/);
  assert.deepEqual(state, beforeRender);
});

test("a stale date form cannot save household preferences while shopping", async (t) => {
  const state = readyTrip();
  startMissionShopping(state);
  const beforeSubmit = structuredClone(state);
  const dom = new JSDOM(`<form id="weeklyPlanForm">
    <input name="nextShoppingDate" value="${addDays(todayISO(), 5)}">
    <input name="budget" value="5">
  </form>`);
  const globals = ["document", "HTMLFormElement", "FormData"];
  for (const name of globals) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {
      value: dom.window[name], configurable: true, writable: true,
    });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  t.after(() => dom.window.close());
  let saves = 0;
  const messages = [];
  installExperience({
    getState: () => state,
    canSave: () => true,
    persist: async () => { saves += 1; },
    notify: (message, error) => messages.push({ message, error }),
  });
  dom.window.document.querySelector("form").dispatchEvent(
    new dom.window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await Promise.resolve();

  assert.equal(saves, 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0].message, /confirmed date and list cannot be changed/);
  assert.equal(messages[0].error, true);
  assert.deepEqual(state, beforeSubmit);
});
