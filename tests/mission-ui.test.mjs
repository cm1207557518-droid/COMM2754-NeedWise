import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { addDays, todayISO } from "../src/engine.js";
import {
  confirmMissionCheck,
  finishMission,
  missionChecks,
  missionSummary,
  prepareMission,
  setMissionUnavailable,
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

function progressState(ui) {
  const steps = [
    ...ui.document.querySelectorAll(".mission-progress .mission-stage"),
  ];
  const current = steps.find(
    (step) => step.getAttribute("aria-selected") === "true",
  );
  return {
    current: current
      ? current.querySelector(".mission-tab-copy > span").textContent.trim()
      : null,
    done: steps.filter((step) => step.classList.contains("done")).length,
  };
}

function assertSelectedTab(ui, value) {
  const tabs = [...ui.document.querySelectorAll('.mission-progress [role="tab"]')];
  assert.equal(tabs.length, 3);
  assert.deepEqual(
    tabs.filter((tab) => tab.getAttribute("aria-selected") === "true")
      .map((tab) => tab.dataset.missionTab),
    [value],
  );
  for (const tab of tabs) {
    const panel = ui.get(`#${tab.getAttribute("aria-controls")}`);
    assert.equal(panel.getAttribute("role"), "tabpanel");
    assert.equal(panel.getAttribute("aria-labelledby"), tab.id);
    assert.equal(panel.hidden, tab.dataset.missionTab !== value);
    assert.equal(tab.tabIndex, tab.dataset.missionTab === value ? 0 : -1);
  }
}

test("the home page leads to four manual steps without changing household records", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory);
  assert.ok(ui.get("#workspaceAssistant #assistantForm"));
  assert.equal(ui.document.querySelector("#missionForm"), null);
  assert.equal(ui.document.querySelector("#weeklyPlanForm"), null);
  const steps = [
    ["settings", "Household preferences", "#settingsForm"],
    ["inventory", "Check your stock", ".inventory-table"],
    ["shop-setup", "Plan this shop", "#missionForm"],
    ["shopping", "Review & shop", ".plan-card"],
  ];
  assert.deepEqual(
    [...ui.document.querySelectorAll(".shopping-path button[data-go]")].map(
      (button) => [
        button.dataset.go,
        button.querySelector("strong").textContent,
      ],
    ),
    steps.map(([page, label]) => [page, label]),
  );
  for (const [page, , selector] of steps) {
    ui.get(`.shopping-path [data-go="${page}"]`).click();
    assert.equal(ui.window.location.hash, "#" + page);
    assert.ok(ui.get(selector));
    assert.deepEqual(await rawState(factory), before);
    ui.nav("dashboard");
  }
});

test("sidebar steps match the home path and highlight the page that was opened", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory);
  const manual = ui.get(".nav-manual-steps");
  const pages = ["settings", "inventory", "shop-setup", "shopping"];
  assert.deepEqual(
    [...manual.querySelectorAll("button[data-page]")].map(
      (button) => button.dataset.page,
    ),
    pages,
  );
  assert.deepEqual(
    [...ui.document.querySelectorAll(".shopping-path [data-go]")].map(
      (button) => button.dataset.go,
    ),
    pages,
  );
  for (const page of ["calendar", "lookup"]) {
    const tool = ui.get(`.nav-tools [data-page="${page}"]`);
    assert.equal(manual.contains(tool), false);
  }

  for (const page of pages) {
    ui.get(`.nav-manual-steps [data-page="${page}"]`).click();
    assert.equal(ui.window.location.hash, "#" + page);
    assert.deepEqual(
      [
        ...ui.document.querySelectorAll(
          'button[data-page][aria-current="page"]',
        ),
      ].map((button) => button.dataset.page),
      [page],
    );
  }

  ui.nav("dashboard");
  ui.get('.shopping-path [data-go="shop-setup"]').click();
  assert.equal(ui.window.location.hash, "#shop-setup");
  const current = [
    ...ui.document.querySelectorAll('button[data-page][aria-current="page"]'),
  ];
  assert.equal(current.length, 1);
  assert.equal(current[0], ui.get('.nav-manual-steps [data-page="shop-setup"]'));
  assert.match(current[0].textContent, /Plan this shop/);
  assert.deepEqual(await rawState(factory), before);
});

test("an assistant answer focuses the manual path without hiding content or saving", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#dashboard", (window) => {
    window.matchMedia = (query) => ({
      matches: query === "(max-width: 850px)",
      media: query,
    });
  });
  const assistant = ui.get("#workspaceAssistant");
  const task = ui.get("#workspaceTask");
  const question = ui.get("#assistantQuestion");
  const route = ui.window.location.hash;
  assert.equal(assistant.hidden, false);
  assert.equal(task.hidden, false);
  ui.fill("question", "What should I buy this week?", "#assistantForm");
  ui.get("[data-manual-start]").click();
  assert.equal(ui.document.activeElement, task);
  assert.equal(question.value, "What should I buy this week?");
  assert.equal(ui.window.location.hash, route);
  ui.window.dispatchEvent(new ui.window.Event("resize"));
  assert.equal(ui.get("#assistantQuestion"), question);
  assert.equal(question.value, "What should I buy this week?");
  ui.submit("#assistantForm");
  const nextStep = [
    ...ui.document.querySelectorAll("[data-assistant-action]"),
  ].find((button) => button.textContent.trim() === "View the next step");
  assert.ok(nextStep);
  let scrollOptions;
  task.scrollIntoView = (options) => {
    scrollOptions = options;
  };
  nextStep.click();
  assert.equal(ui.document.activeElement, task);
  assert.equal(scrollOptions.block, "start");
  assert.equal(scrollOptions.behavior, "auto");
  assert.equal(ui.window.location.hash, route);
  assert.equal(assistant.hidden, false);
  assert.equal(task.hidden, false);
  assert.equal(
    task.querySelectorAll(".shopping-path button[data-go]").length,
    4,
  );
  assert.deepEqual(await rawState(factory), before);
});

test("a shopping task saves its date, budget and note and resumes after reopening", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory);
  ui.get('.shopping-path [data-go="shop-setup"]').click();
  assert.equal(ui.window.location.hash, "#shop-setup");
  ui.fill("shoppingDate", addDays(todayISO(), 2), "#missionForm");
  ui.fill("budget", "18.50", "#missionForm");
  ui.fill("note", "<img src=x> Check bathroom first", "#missionForm");
  ui.submit("#missionForm");
  await ui.settled();
  const saved = await rawState(factory);
  assert.equal(ui.window.location.hash, "#shop-setup");
  assert.equal(saved.mission.stage, "checking");
  assert.equal(saved.prefs.nextShoppingDate, addDays(todayISO(), 2));
  assert.equal(saved.prefs.budget, 1850);
  assert.equal(saved.mission.note, "<img src=x> Check bathroom first");
  assert.deepEqual(saved.categories, before.categories);
  assert.deepEqual(saved.ledger, before.ledger);
  assert.equal(ui.document.querySelector(".workspace-context img"), null);

  const reopened = await mount(t, factory, "#shop-setup");
  assert.equal(reopened.document.querySelector("#missionForm"), null);
  assert.match(
    reopened.get(".workspace-context").textContent,
    /Check bathroom first/,
  );
  assert.ok(reopened.get("#weeklyPlanForm"));
  assert.equal(
    reopened.get('#weeklyPlanForm [name="nextShoppingDate"]').value,
    addDays(todayISO(), 2),
  );
  assert.ok(reopened.get(".mission-check-section"));
  assert.deepEqual(progressState(reopened), {
    current: "Check what is left",
    done: 1,
  });
  assert.equal((await rawState(factory)).mission.id, saved.mission.id);
});

test("selected planning tabs and completed steps are independent", async (t) => {
  const readyState = preparedShop(household());
  const readyFactory = new IDBFactory();
  await rawState(readyFactory, readyState);
  const ready = await mount(t, readyFactory, "#shop-setup");
  assertSelectedTab(ready, "review");
  assert.deepEqual(progressState(ready), {
    current: "Review the list",
    done: 2,
  });

  startMissionShopping(readyState);
  const shoppingFactory = new IDBFactory();
  await rawState(shoppingFactory, readyState);
  const shopping = await mount(t, shoppingFactory, "#shop-setup");
  assertSelectedTab(shopping, "review");
  assert.ok(shopping.get("#missionPanel-review .mission-review-table"));
  assert.deepEqual(progressState(shopping), {
    current: "Review the list",
    done: 3,
  });
  shopping.get("#missionTab-date").click();
  assertSelectedTab(shopping, "date");
  assert.deepEqual(progressState(shopping), {
    current: "When are you shopping?",
    done: 3,
  });
  shopping.get("#missionTab-checks").click();
  assertSelectedTab(shopping, "checks");
  assert.match(shopping.get("#missionPanel-checks").textContent, /Stock checks are complete/);
  assert.equal(shopping.get("#missionPanel-checks").querySelector("[data-mission-confirm]"), null);
  for (const item of readyState.mission.plan) {
    setMissionUnavailable(readyState, item.categoryId);
  }
  finishMission(readyState);
  const completedFactory = new IDBFactory();
  await rawState(completedFactory, readyState);
  const completed = await mount(t, completedFactory, "#shop-setup");
  assertSelectedTab(completed, "review");
  assert.equal(progressState(completed).done, 3);
  assert.match(completed.get("#missionPanel-review").textContent, /Here is what actually happened/);
});

test("planning tabs switch in place and keep an unsaved new-shop form", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#shop-setup");
  assertSelectedTab(ui, "date");
  const form = ui.get("#missionForm");
  ui.fill("shoppingDate", addDays(todayISO(), 2), "#missionForm");
  ui.fill("budget", "18.50", "#missionForm");
  ui.fill("note", "Check bathroom first", "#missionForm");
  for (const value of ["checks", "review", "date"]) {
    ui.get(`#missionTab-${value}`).click();
    assertSelectedTab(ui, value);
    assert.equal(ui.window.location.hash, "#shop-setup");
    assert.equal(ui.get("#missionForm"), form);
    assert.deepEqual(await rawState(factory), before);
  }
  assert.equal(form.elements.namedItem("shoppingDate").value, addDays(todayISO(), 2));
  assert.equal(form.elements.namedItem("budget").value, "18.50");
  assert.equal(form.elements.namedItem("note").value, "Check bathroom first");
  ui.submit("#missionForm");
  await ui.settled();
  assertSelectedTab(ui, "checks");
});

test("planning tabs support arrow keys, Home and End without saving", async (t) => {
  const factory = new IDBFactory();
  const before = household();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#shop-setup");
  for (const [from, key, to] of [
    ["date", "ArrowRight", "checks"],
    ["checks", "End", "review"],
    ["review", "ArrowRight", "date"],
    ["date", "ArrowLeft", "review"],
    ["review", "Home", "date"],
  ]) {
    ui.get(`#missionTab-${from}`).dispatchEvent(new ui.window.KeyboardEvent(
      "keydown", { key, bubbles: true, cancelable: true },
    ));
    assertSelectedTab(ui, to);
    assert.equal(ui.document.activeElement, ui.get(`#missionTab-${to}`));
  }
  assert.deepEqual(await rawState(factory), before);
});

test("opening the review tab cannot bypass stock checks and saves retain date drafts", async (t) => {
  const state = household();
  startMission(state);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup");
  ui.get("#missionTab-date").click();
  ui.fill("budget", "19.25", "#weeklyPlanForm");
  const dateForm = ui.get("#weeklyPlanForm");
  ui.get("#missionTab-review").click();
  assertSelectedTab(ui, "review");
  assert.match(ui.get("#missionPanel-review").textContent, /Finish the stock checks first/);
  assert.equal(ui.get("#missionPanel-review").querySelector('[data-mission-action="shop"]'), null);
  assert.equal(ui.get("#missionPanel-review").querySelector('[data-mission-action="prepare"]'), null);
  assert.equal(ui.get("#weeklyPlanForm"), dateForm);
  assert.deepEqual(await rawState(factory), state);
  ui.get('#missionPanel-review [data-mission-tab="checks"]').click();
  while (ui.document.querySelector("[data-mission-confirm]")) {
    ui.get("[data-mission-confirm]").click();
    await ui.settled();
    assertSelectedTab(ui, "checks");
    assert.equal(ui.get('#weeklyPlanForm [name="budget"]').value, "19.25");
  }
  assert.equal((await rawState(factory)).prefs.budget, state.prefs.budget);
  ui.get('#missionPanel-checks [data-mission-action="prepare"]').click();
  await ui.settled();
  assertSelectedTab(ui, "review");
  assert.equal((await rawState(factory)).mission.stage, "ready");
});

test("saved date edits retain the selected tab and require updated list confirmation", async (t) => {
  const state = preparedShop(household());
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup");
  ui.get("#missionTab-date").click();
  ui.fill("nextShoppingDate", addDays(todayISO(), 2), "#weeklyPlanForm");
  ui.submit("#weeklyPlanForm");
  await ui.settled();
  assertSelectedTab(ui, "date");
  ui.get("#missionTab-review").click();
  assertSelectedTab(ui, "review");
  assert.match(ui.get("#missionPanel-review").textContent, /Your plan changed/);
  assert.equal(ui.get("#missionPanel-review").querySelector('[data-mission-action="shop"]'), null);
  ui.get('#missionPanel-review [data-mission-action="prepare"]').click();
  await ui.settled();
  assertSelectedTab(ui, "review");
  assert.ok(ui.get('#missionPanel-review [data-mission-action="shop"]'));
});

test("an invalidated stock check updates tab status and opens the checks panel", async (t) => {
  const state = preparedShop(household());
  state.categories.find((item) => item.id === state.mission.checkCategoryIds[0]).stock += 1;
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup");
  assertSelectedTab(ui, "review");
  assert.equal(progressState(ui).done, 1);
  assert.match(ui.get("#missionTab-checks").textContent, /1 still to check/);
  ui.get("[data-mission-checks]").click();
  assertSelectedTab(ui, "checks");
  assert.equal(ui.document.activeElement, ui.get("#missionChecksTitle"));
  assert.deepEqual(await rawState(factory), state);
});

test("stock checks can be reviewed without a purchase and missing usage cannot be accepted", async (t) => {
  const state = household();
  state.categories[0].daily = 0;
  startMission(state);
  const factory = new IDBFactory();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup");
  assert.ok(ui.get('[data-edit="toothpaste"]'));
  assert.equal(
    ui.document.querySelector('[data-mission-confirm="toothpaste"]'),
    null,
  );

  ui.get('[data-edit="toothpaste"]').click();
  ui.fill("daily", "1");
  ui.submit();
  await ui.settled();
  const usageSaved = await rawState(factory);
  assert.equal(
    usageSaved.categories.find((item) => item.id === "toothpaste").daily,
    1,
  );
  ui.nav("dashboard");
  ui.get('.shopping-path [data-go="shop-setup"]').click();
  ui.get('[data-mission-confirm="toothpaste"]').click();
  await ui.settled();
  const before = await rawState(factory);
  assert.equal(before.mission.checks.length, 1);
  assert.deepEqual(before.categories, usageSaved.categories);
  assert.deepEqual(before.ledger, usageSaved.ledger);

  const check = ui.get("[data-mission-check-stock]");
  const nextCategoryId = check.dataset.missionCheckStock;
  assert.notEqual(nextCategoryId, "toothpaste");
  check.click();
  assert.equal(ui.get("#quickStockDialog").open, true);
  ui.get("#quickStockDialog [data-close]").click();
  assert.deepEqual(await rawState(factory), before);
  ui.get(`[data-mission-confirm="${nextCategoryId}"]`).click();
  await ui.settled();
  const after = await rawState(factory);
  assert.equal(after.mission.checks.length, 2);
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
      (cell) =>
        ["Result", "Actual spend", "Next step"].includes(cell.dataset.label),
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
  const draft = await mount(t, factory, "#shop-setup");
  const editor = await mount(t, factory, "#inventory");
  draft.fill("note", "Keep my draft", "#missionForm");
  const original = draft.get("#missionForm");
  editor.edit("toothpaste");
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
  draft.get("#missionTab-checks").click();
  assertSelectedTab(draft, "checks");
  draft.get("#missionTab-date").click();
  assertSelectedTab(draft, "date");
  assert.equal(draft.get("#missionForm"), original);
  assert.equal(draft.get('#missionForm [name="note"]').value, "Keep my draft");
  assert.equal(draft.get('#missionForm button[type="submit"]').disabled, true);
  draft.submit("#missionForm");
  assert.deepEqual(await rawState(factory), committed);
});
