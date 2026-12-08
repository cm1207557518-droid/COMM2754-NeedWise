import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { addDays, todayISO } from "../src/engine.js";
import { initialState } from "../src/storage.js";
import { mount, rawState, until } from "./dom-helper.mjs";

async function assistantUI(t, factory = new IDBFactory()) {
  const state = initialState();
  state.setupCompleted = true;
  await rawState(factory, state);
  return mount(t, factory, "#assistant");
}

function ask(ui, question) {
  ui.fill("question", question, "#assistantForm");
  ui.submit("#assistantForm");
  assert.ok(ui.document.querySelector(".assistant-answer"));
}

function action(ui, label) {
  const button = [
    ...ui.document.querySelectorAll("[data-assistant-action]"),
  ].find((element) => element.textContent.trim() === label);
  assert.ok(button, `Expected assistant action: ${label}`);
  return button;
}

test("assistant is an honest read-only preview and safely retains a conversation across routes", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  assert.equal(ui.get("#assistantQuestion").closest("details"), null);
  assert.equal(ui.get("#assistantForm").hidden, false);
  assert.match(
    ui.get(".assistant-mode-note").textContent,
    /Chat model not connected/,
  );
  assert.match(
    ui.get(".assistant-support").textContent,
    /Receipt photo OCR still uses a\s+real local model/,
  );
  const question = "<img src=x onerror=alert(1)> What should I buy this week?";
  ask(ui, question);
  assert.equal(ui.get("#assistantQuestion").value, "");
  assert.match(
    ui.get(".assistant-answer-source").textContent,
    /Local planning preview/,
  );
  assert.match(ui.get(".assistant-question").textContent, /<img src=x/);
  assert.equal(ui.document.querySelector("#assistantMessages img"), null);
  assert.deepEqual(await rawState(ui.factory), before);
  const originalRoute = ui.window.location.hash;
  action(ui, "View the next step").click();
  assert.equal(ui.window.location.hash, originalRoute);
  assert.equal(ui.document.activeElement.id, "workspaceTask");
  assert.deepEqual(await rawState(ui.factory), before);
  ui.nav("shopping");
  ui.nav("assistant");
  assert.match(
    ui.get(".assistant-question").textContent,
    /What should I buy this week/,
  );
  assert.equal(ui.document.querySelectorAll(".assistant-turn").length, 1);
  assert.deepEqual(await rawState(ui.factory), before);
});

test("budget proposals are cancelled without writes and save only reviewed preferences", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "预算只有10英镑");
  action(ui, "Preview budget changes").click();
  assert.equal(ui.get("#assistantBudgetDialog").open, true);
  assert.match(ui.get("#assistantBudgetPreview").textContent, /£10\.00/);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get("#assistantBudgetCancel").click();
  assert.equal(ui.get("#assistantBudgetDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), before);
  action(ui, "Preview budget changes").click();
  ui.submit("#assistantBudgetForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.budget, 1000);
  assert.equal(after.prefs.mode, "lowest-cost");
  assert.equal(after.prefs.monthlyBudget, before.prefs.monthlyBudget);
  assert.equal(after.revision, before.revision + 1);
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(after.ledger, before.ledger);
  assert.deepEqual(after.events, before.events);
  assert.deepEqual(after.tasks, before.tasks);
  assert.equal(action(ui, "Preview budget changes").disabled, true);
  assert.match(
    ui.get("#assistantMessages").textContent,
    /saved plan has changed/,
  );
});

test("asking and clearing keep shopping drafts protected from navigation and another tab", async (t) => {
  const factory = new IDBFactory();
  const ui = await assistantUI(t, factory);
  const form = ui.get("#missionForm");
  const route = ui.window.location.hash;
  const date = addDays(todayISO(), 3);
  const note = "Check the bathroom cupboard before leaving";
  ui.fill("shoppingDate", date, "#missionForm");
  ui.fill("note", note, "#missionForm");
  let leavePrompts = 0;
  ui.window.confirm = () => {
    leavePrompts += 1;
    return false;
  };

  ask(ui, "What should I buy this week?");
  ui.nav("inventory");
  assert.equal(leavePrompts, 1);
  assert.equal(ui.window.location.hash, route);
  assert.equal(ui.get("#missionForm"), form);

  ui.get("#assistantClear").click();
  assert.equal(ui.document.querySelector(".assistant-turn"), null);
  ui.nav("inventory");
  assert.equal(leavePrompts, 2);
  assert.equal(ui.window.location.hash, route);
  assert.equal(ui.get("#missionForm"), form);
  assert.equal(form.elements.namedItem("shoppingDate").value, date);
  assert.equal(form.elements.namedItem("note").value, note);

  const editor = await mount(t, factory, "#inventory");
  editor.get('[data-edit="toothpaste"]').click();
  editor.fill("stock", "40");
  editor.submit();
  await editor.settled();
  const committed = await rawState(factory);
  ui.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(ui.status()),
    "shopping draft conflict warning after clearing the conversation",
  );
  assert.equal(ui.get("#missionForm"), form);
  assert.equal(form.elements.namedItem("shoppingDate").value, date);
  assert.equal(form.elements.namedItem("note").value, note);
  assert.equal(ui.get('#missionForm button[type="submit"]').disabled, true);
  assert.deepEqual(await rawState(factory), committed);
});

test("saving one workspace form preserves the other side's unsubmitted fields", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  const date = addDays(todayISO(), 4);
  const note = "Compare refill packs in the shop";
  ui.fill("shoppingDate", date, "#missionForm");
  ui.fill("budget", "17.50", "#missionForm");
  ui.fill("note", note, "#missionForm");
  ask(ui, "预算只有10英镑");
  action(ui, "Preview budget changes").click();
  ui.submit("#assistantBudgetForm");
  await ui.settled();

  const budgetSaved = await rawState(ui.factory);
  assert.equal(budgetSaved.prefs.budget, 1000);
  assert.deepEqual(budgetSaved.mission, before.mission);
  assert.equal(ui.get('#missionForm [name="shoppingDate"]').value, date);
  assert.equal(ui.get('#missionForm [name="budget"]').value, "17.50");
  assert.equal(ui.get('#missionForm [name="note"]').value, note);

  const question = "Could you explain the refill choice?";
  ui.fill("question", question, "#assistantForm");
  ui.submit("#missionForm");
  await ui.settled();
  const missionSaved = await rawState(ui.factory);
  assert.equal(missionSaved.mission.stage, "checking");
  assert.equal(missionSaved.mission.note, note);
  assert.equal(missionSaved.prefs.nextShoppingDate, date);
  assert.equal(missionSaved.prefs.budget, 1750);
  assert.equal(ui.document.querySelector("#missionForm"), null);
  assert.equal(ui.get("#assistantQuestion").value, question);
  assert.equal(ui.document.querySelectorAll(".assistant-turn").length, 1);
});

test("routine suggestions prefill the existing form and require Add scenario before saving", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "全家下周出门7天");
  action(ui, "Review routine in Preferences").click();
  assert.equal(ui.window.location.hash, "#settings");
  assert.equal(ui.get('#adjustmentForm [name="multiplier"]').value, "0");
  assert.equal(ui.get("#routineDraft").hidden, false);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.fill("label", "Reviewed family holiday", "#adjustmentForm");
  ui.submit("#adjustmentForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.adjustments.length, 1);
  assert.equal(after.prefs.adjustments[0].label, "Reviewed family holiday");
  assert.equal(after.prefs.adjustments[0].multiplier, 0);
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(after.ledger, before.ledger);
});

test("a recommendation explanation opens an existing purchase preview without recording a purchase", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "为什么要买洗衣液");
  action(ui, "Preview this purchase").click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.match(ui.get("#taskPreview").textContent, /Current plan/);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get("#taskDialog [data-close]").click();
  assert.equal(ui.get("#taskDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), before);
});

test("the receipt capability opens the real local receipt reader without altering household records", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ui.nav("shopping");
  ui.get('[data-open-capture="receipt"]').click();
  assert.equal(ui.window.location.hash, "#lookup");
  assert.equal(ui.get("#receiptCapture").open, true);
  assert.ok(ui.get("#receiptRead"));
  assert.ok(ui.get("#receiptText"));
  assert.deepEqual(await rawState(ui.factory), before);
});

test("an unrelated saved stock update invalidates retained proposal actions", async (t) => {
  const ui = await assistantUI(t);
  ask(ui, "Can I spend less?");
  ui.nav("inventory");
  ui.get('[data-edit="toothpaste"]').click();
  ui.fill("stock", "40");
  ui.submit();
  await ui.settled();
  const committed = await rawState(ui.factory);
  ui.nav("assistant");
  assert.equal(action(ui, "Preview budget changes").disabled, true);
  action(ui, "Preview budget changes").click();
  assert.equal(ui.get("#assistantBudgetDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), committed);
});

test("another tab cannot overwrite a question draft or apply its old proposal", async (t) => {
  const factory = new IDBFactory();
  const draft = await assistantUI(t, factory);
  const editor = await mount(t, factory, "#inventory");
  ask(draft, "My budget is £10");
  draft.fill("question", "请再解释一下这个预算", "#assistantForm");
  const originalForm = draft.get("#assistantForm");
  editor.get('[data-edit="toothpaste"]').click();
  editor.fill("stock", "40");
  editor.submit();
  await editor.settled();
  const committed = await rawState(factory);
  draft.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(draft.status()),
    "assistant draft conflict warning",
  );
  assert.equal(draft.get("#assistantForm"), originalForm);
  assert.equal(draft.get("#assistantQuestion").value, "请再解释一下这个预算");
  assert.equal(draft.get("#assistantSend").disabled, true);
  assert.equal(action(draft, "Preview budget changes").disabled, true);
  action(draft, "Preview budget changes").click();
  draft.submit("#assistantForm");
  assert.equal(draft.get("#assistantBudgetDialog").open, false);
  assert.deepEqual(await rawState(factory), committed);
});
