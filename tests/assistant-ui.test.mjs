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
    /household settings, stock and budget/,
  );
  assert.match(
    ui.get(".assistant-support").textContent,
    /Open receipt reader/,
  );
  const question = "<img src=x onerror=alert(1)> What should I buy this week?";
  ask(ui, question);
  assert.equal(ui.get("#assistantQuestion").value, "");
  assert.match(
    ui.get(".assistant-answer-source").textContent,
    /Household planning preview/,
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
  assert.equal(
    ui.document.querySelectorAll("#assistantMessages .assistant-turn").length,
    1,
  );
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

test("setup drafts can be reviewed and cancelled without starting a shop", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  assert.match(
    ui.get("#assistantChatTitle").textContent,
    /Let the assistant help you set up/,
  );
  ui.get('[data-assistant-prompt="Help me set up a shop"]').click();
  action(ui, "Review setup draft").click();
  assert.equal(ui.get("#assistantSetupDialog").open, true);
  assert.equal(
    ui.get('#assistantSetupForm [name="budget"]').value,
    (before.prefs.budget / 100).toFixed(2),
  );
  ui.fill("shoppingDate", addDays(todayISO(), 3), "#assistantSetupForm");
  ui.fill("budget", "12.50", "#assistantSetupForm");
  ui.fill("note", "Check before leaving", "#assistantSetupForm");
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get("#assistantSetupCancel").click();
  assert.equal(ui.get("#assistantSetupDialog").open, false);
  assert.deepEqual(await rawState(ui.factory), before);
  let confirmations = 0;
  ui.window.confirm = () => {
    confirmations++;
    return false;
  };
  ui.nav("inventory");
  assert.equal(ui.window.location.hash, "#inventory");
  assert.equal(
    confirmations,
    0,
    "A cancelled setup must not leave a dirty-form warning",
  );
});

test("reviewed assisted setup saves preferences and starts stock checks without purchases", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "Help me set up a shop");
  action(ui, "Review setup draft").click();
  const date = addDays(todayISO(), 2);
  const note = "<img src=x> Check the bathroom cupboard";
  ui.fill("shoppingDate", date, "#assistantSetupForm");
  ui.fill("budget", "12.50", "#assistantSetupForm");
  ui.fill("note", note, "#assistantSetupForm");
  ui.submit("#assistantSetupForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.nextShoppingDate, date);
  assert.equal(after.prefs.budget, 1250);
  assert.equal(after.prefs.monthlyBudget, before.prefs.monthlyBudget);
  assert.equal(after.mission.stage, "checking");
  assert.equal(after.mission.shoppingDate, date);
  assert.equal(after.mission.note, note);
  assert.equal(after.revision, before.revision + 1);
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(after.ledger, before.ledger);
  assert.deepEqual(after.tasks, before.tasks);
  assert.equal(ui.document.activeElement.id, "workspaceTask");
  assert.equal(ui.get("#assistantSetupDialog").open, false);
  assert.equal(action(ui, "Review setup draft").disabled, true);
});

test("assisted setup validates dates, decimal budgets and note length before any write", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "帮我配置一次采买");
  action(ui, "Review setup draft").click();
  const invalid = [
    ["shoppingDate", "", /within the next 90 days/],
    ["shoppingDate", addDays(todayISO(), -1), /within the next 90 days/],
    ["shoppingDate", addDays(todayISO(), 91), /within the next 90 days/],
    ["budget", "", /remaining budget/],
    ["budget", "-1", /remaining budget/],
    ["budget", "201", /remaining budget/],
    ["budget", "12.345", /remaining budget/],
    ["note", "n".repeat(301), /within 300 characters/],
  ];
  for (const [name, value, expected] of invalid) {
    ui.fill("shoppingDate", todayISO(), "#assistantSetupForm");
    ui.fill("budget", "12.50", "#assistantSetupForm");
    ui.fill("note", "", "#assistantSetupForm");
    ui.fill(name, value, "#assistantSetupForm");
    ui.submit("#assistantSetupForm");
    await until(
      () => expected.test(ui.status()),
      "assisted setup validation feedback",
    );
    assert.equal(ui.get("#assistantSetupDialog").open, true);
    assert.deepEqual(await rawState(ui.factory), before);
  }
});

test("another tab cannot overwrite an edited assisted setup draft", async (t) => {
  const factory = new IDBFactory();
  const draft = await assistantUI(t, factory);
  const editor = await mount(t, factory, "#inventory");
  ask(draft, "帮我配置一次采买");
  action(draft, "Review setup draft").click();
  draft.fill("budget", "12.50", "#assistantSetupForm");
  draft.fill("note", "Keep this unsaved note", "#assistantSetupForm");
  const form = draft.get("#assistantSetupForm");
  editor.edit("toothpaste");
  editor.fill("stock", "40");
  editor.submit();
  await editor.settled();
  const committed = await rawState(factory);
  draft.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(draft.status()),
    "assisted setup conflict warning",
  );
  assert.equal(draft.get("#assistantSetupForm"), form);
  assert.equal(draft.get('#assistantSetupForm [name="budget"]').value, "12.50");
  assert.equal(
    draft.get('#assistantSetupForm [name="note"]').value,
    "Keep this unsaved note",
  );
  assert.equal(
    draft.get('#assistantSetupForm button[type="submit"]').disabled,
    true,
  );
  form.dispatchEvent(
    new draft.window.Event("submit", { bubbles: true, cancelable: true }),
  );
  assert.deepEqual(await rawState(factory), committed);
});

test("routine suggestions prefill the existing form and require Add scenario before saving", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  ask(ui, "全家下周出门7天");
  action(ui, "Review routine in Preferences").click();
  assert.equal(ui.window.location.hash, "#settings");
  assert.equal(ui.get('#preference-panel-routines').hidden, false);
  assert.equal(ui.get('[data-preference-tab="routines"]').getAttribute("aria-selected"), "true");
  assert.equal(ui.get('#adjustmentForm [name="multiplier"]').value, "0");
  assert.equal(ui.get("#routineDraft").hidden, false);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.fill("label", "Reviewed family holiday", "#adjustmentForm");
  ui.submit("#adjustmentForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.adjustments.length, 1);
  assert.equal(ui.get('#preference-panel-routines').hidden, false);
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
  assert.equal(ui.window.location.hash, "#shopping");
  assert.equal(ui.get("#receiptDialog").open, true);
  assert.ok(ui.get("#receiptRead"));
  assert.ok(ui.get("#receiptText"));
  assert.deepEqual(await rawState(ui.factory), before);
});

test("an unrelated saved stock update invalidates retained proposal actions", async (t) => {
  const ui = await assistantUI(t);
  ask(ui, "Can I spend less?");
  ui.nav("inventory");
  ui.edit("toothpaste");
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
  editor.edit("toothpaste");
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

test("the expanded conversation is one read-only history and preserves the input draft across reopening", async (t) => {
  const ui = await assistantUI(t);
  const before = await rawState(ui.factory);
  assert.equal(ui.get("#assistantThread").hidden, true);
  assert.match(ui.get("#assistantQuestion").placeholder, /^For example:/);
  assert.equal(ui.get("#assistantConversationDialog").open, false);
  ui.get('[data-assistant-prompt="Help me set up a shop"]').click();
  assert.match(
    ui.get("#assistantMessages .assistant-question").textContent,
    /Help me set up a shop/,
  );
  ui.get(
    '[data-assistant-prompt="I will be away next week for 7 days."]',
  ).click();
  assert.ok(action(ui, "Review routine in Preferences"));
  assert.equal(ui.get("#assistantThread").hidden, false);
  const originalRoute = ui.window.location.hash;
  const draft = "Keep this question while I review the full conversation";
  ui.fill("question", draft, "#assistantForm");
  const history = ui.get("#assistantMessages").textContent;
  ui.get("#assistantExpand").click();
  assert.equal(ui.get("#assistantConversationDialog").open, true);
  assert.equal(ui.get("#assistantFullMessages").textContent, history);
  assert.equal(
    ui.document.querySelector("#assistantConversationDialog textarea"),
    null,
  );
  assert.equal(ui.get("#assistantQuestion").value, draft);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get("#assistantConversationClose").click();
  assert.equal(ui.get("#assistantConversationDialog").open, false);
  ui.get("#assistantExpand").click();
  assert.equal(ui.get("#assistantFullMessages").textContent, history);
  assert.equal(ui.get("#assistantQuestion").value, draft);
  ui.get("#assistantConversationClose").click();
  assert.deepEqual(await rawState(ui.factory), before);
  ui.window.confirm = () => false;
  ui.nav("inventory");
  assert.equal(
    ui.window.location.hash,
    originalRoute,
    "Closing the viewer must not clear the independent question draft",
  );
  assert.equal(ui.get("#assistantQuestion").value, draft);
});

test("expanded proposal actions still require review and stay safe after another saved change", async (t) => {
  const factory = new IDBFactory();
  const ui = await assistantUI(t, factory);
  const before = await rawState(factory);
  const hostile = "<img src=x onerror=alert(1)> My budget is £10";
  ask(ui, hostile);
  assert.equal(ui.document.querySelector("#assistantFullMessages img"), null);
  assert.match(
    ui.get("#assistantFullMessages .assistant-question").textContent,
    /<img src=x/,
  );
  ui.get("#assistantExpand").click();
  const proposal = ui.get("#assistantFullMessages [data-assistant-action]");
  proposal.click();
  assert.equal(ui.get("#assistantConversationDialog").open, false);
  assert.equal(ui.get("#assistantBudgetDialog").open, true);
  assert.deepEqual(await rawState(factory), before);
  ui.get("#assistantBudgetCancel").click();
  assert.equal(ui.get("#assistantBudgetDialog").open, false);
  assert.deepEqual(await rawState(factory), before);

  const editor = await mount(t, factory, "#inventory");
  editor.edit("toothpaste");
  editor.fill("stock", "40");
  editor.submit();
  await editor.settled();
  const committed = await rawState(factory);
  ui.fill("question", "Retain this unsent question", "#assistantForm");
  ui.focus();
  await until(
    () => /another (?:NeedWise )?tab/i.test(ui.status()),
    "conversation conflict warning",
  );
  const status = ui.status();
  ui.get("#assistantExpand").click();
  assert.equal(
    ui.get("#assistantConversationDialog").open,
    true,
    "A read-only conversation remains available during a storage conflict",
  );
  assert.equal(ui.status(), status);
  assert.equal(
    ui.get("#assistantFullMessages [data-assistant-action]").disabled,
    true,
  );
  ui.get("#assistantFullMessages [data-assistant-action]").click();
  assert.equal(ui.get("#assistantBudgetDialog").open, false);
  assert.equal(
    ui.get("#assistantQuestion").value,
    "Retain this unsent question",
  );
  ui.get("#assistantConversationClose").click();
  assert.equal(ui.get("#assistantConversationDialog").open, false);
  assert.equal(ui.status(), status);
  assert.deepEqual(await rawState(factory), committed);
});
