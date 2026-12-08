import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { addDays, todayISO } from "../src/engine.js";
import {
  confirmMissionCheck,
  missionChecks,
  missionSummary,
  prepareMission,
  startMission,
  startMissionShopping,
} from "../src/mission.js";
import { initialState } from "../src/storage.js";
import { mount, rawState, until } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.prefs.nextShoppingDate = todayISO();
  return state;
}

function preparedShop(state) {
  startMission(state);
  for (const item of missionChecks(state)) {
    confirmMissionCheck(state, item.categoryId);
  }
  prepareMission(state);
  return state;
}

test("a shopping task saves its date, budget and note and resumes after reopening", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory);
  let scrolled = false;
  ui.get("#missionStartTitle").scrollIntoView = () => {
    scrolled = true;
  };
  ui.get('[data-mission-jump="missionStartTitle"]').click();
  assert.equal(scrolled, true);
  assert.equal(ui.document.activeElement.id, "missionStartTitle");
  assert.deepEqual(await rawState(factory), before);
  ui.fill("shoppingDate", addDays(todayISO(), 2), "#missionForm");
  ui.fill("budget", "18.50", "#missionForm");
  ui.fill("note", "<img src=x> Check bathroom first", "#missionForm");
  ui.submit("#missionForm");
  await ui.settled();
  const saved = await rawState(factory);
  assert.equal(saved.mission.stage, "checking");
  assert.equal(saved.prefs.nextShoppingDate, addDays(todayISO(), 2));
  assert.equal(saved.prefs.budget, 1850);
  assert.equal(saved.mission.note, "<img src=x> Check bathroom first");
  assert.deepEqual(saved.categories, before.categories);
  assert.deepEqual(saved.ledger, before.ledger);
  assert.equal(ui.document.querySelector(".mission-context-line img"), null);

  const reopened = await mount(t, factory);
  assert.equal(reopened.document.querySelector("#missionForm"), null);
  assert.match(
    reopened.get(".mission-context-line").textContent,
    /Check bathroom first/,
  );
  assert.equal(
    reopened
      .get('[aria-current="step"]')
      .textContent.includes("Check what is left"),
    true,
  );
  assert.equal((await rawState(factory)).mission.id, saved.mission.id);
});

test("stock checks can be reviewed without a purchase and missing usage cannot be accepted", async (t) => {
  const state = household();
  state.categories[0].daily = 0;
  startMission(state);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory);
  assert.ok(ui.get('[data-edit="toothpaste"]'));
  assert.equal(
    ui.document.querySelector('[data-mission-confirm="toothpaste"]'),
    null,
  );
  const before = await rawState(factory);
  const check = ui.get("[data-mission-check-stock]");
  check.click();
  assert.equal(ui.get("#quickStockDialog").open, true);
  ui.get("#quickStockDialog [data-close]").click();
  assert.deepEqual(await rawState(factory), before);
  ui.get("[data-mission-confirm]").click();
  await ui.settled();
  const after = await rawState(factory);
  assert.equal(after.mission.checks.length, 1);
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(after.ledger, before.ledger);
});

test("a shopping list records a real purchase, resolves unbought items and produces a result", async (t) => {
  const state = preparedShop(household());
  startMissionShopping(state);
  assert.ok(state.mission.plan.length > 0);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shopping");
  assert.equal(
    ui.document.querySelector('.mission-shopping-panel [data-go="shopping"]'),
    null,
  );
  assert.ok(
    [...ui.document.querySelectorAll(".mission-review-table td")].every(
      (cell) => ["Result", "Actual spend", "Next step"].includes(cell.dataset.label),
    ),
  );
  const first = state.mission.plan[0];
  ui.get(
    `.mission-review-table [data-complete-task="${first.taskId}"]`,
  ).click();
  await ui.settled();
  const purchased = await rawState(factory);
  assert.equal(
    purchased.ledger.filter((entry) => entry.kind === "purchase").length,
    1,
  );
  assert.equal(missionSummary(purchased).purchasedCount, 1);
  assert.equal(
    ui.document.querySelector(
      `.mission-review-table [data-complete-task="${first.taskId}"]`,
    ),
    null,
  );
  const actualCost = missionSummary(purchased).actualCost;

  while (ui.document.querySelector("[data-mission-unavailable]")) {
    ui.get("[data-mission-unavailable]").click();
    await ui.settled();
  }
  const reconciled = await rawState(factory);
  assert.equal(reconciled.ledger.length, purchased.ledger.length);
  assert.equal(reconciled.prefs.budget, purchased.prefs.budget);
  ui.get('[data-mission-action="finish"]').click();
  await ui.settled();
  const finished = await rawState(factory);
  assert.equal(finished.mission.stage, "completed");
  assert.equal(missionSummary(finished).actualCost, actualCost);
  assert.match(
    ui.get(".mission-summary").textContent,
    /Here is what actually happened/,
  );
  assert.deepEqual(finished.ledger, reconciled.ledger);
});

test("an older tab keeps a new shopping form and cannot overwrite another tab's changes", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, household());
  const draft = await mount(t, factory);
  const editor = await mount(t, factory, "#inventory");
  draft.fill("note", "Keep my draft", "#missionForm");
  const original = draft.get("#missionForm");
  editor.get('[data-edit="toothpaste"]').click();
  editor.fill("stock", "42");
  editor.submit();
  await editor.settled();
  const committed = await rawState(factory);
  draft.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(draft.status()),
    "mission form conflict warning",
  );
  assert.equal(draft.get("#missionForm"), original);
  assert.equal(draft.get('#missionForm [name="note"]').value, "Keep my draft");
  assert.equal(draft.get('#missionForm button[type="submit"]').disabled, true);
  draft.submit("#missionForm");
  assert.deepEqual(await rawState(factory), committed);
});
