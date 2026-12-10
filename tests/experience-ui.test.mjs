import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../docs/assets/storage.js";
import { addDays, todayISO } from "../docs/assets/engine.js";
import { mount, rawState, until } from "./dom-helper.mjs";

function household() {
  const state = initialState();
  state.setupCompleted = true;
  state.categories = [
    {
      id: "soap",
      name: "Hand wash",
      unit: "ml",
      stock: 10,
      stockDate: todayISO(),
      stockMethod: "measured",
      packSize: 100,
      daily: 10,
      priority: 3,
      history: [],
      observations: [],
      safetyStock: 5,
    },
    {
      id: "paper",
      name: "Toilet paper",
      unit: "rolls",
      stock: 100,
      stockDate: todayISO(),
      stockMethod: "measured",
      packSize: 4,
      daily: 0.3,
      priority: 2,
      history: [],
      observations: [],
      safetyStock: 1,
    },
    {
      id: "bags",
      name: "Bin bags",
      unit: "bags",
      stock: 10,
      stockDate: todayISO(),
      stockMethod: "measured",
      packSize: 15,
      daily: 0.5,
      priority: 1,
      history: [],
      observations: [],
      safetyStock: 0,
    },
  ];
  state.prefs = {
    ...state.prefs,
    budget: 2000,
    monthlyBudget: 3500,
    horizon: 30,
    nextShoppingDate: addDays(todayISO(), 3),
    shoppingDay: -1,
    shoppingFrequency: 7,
  };
  state.customProducts = [
    {
      id: "local-soap",
      category: "soap",
      name: "My local soap",
      pack: 100,
      price: 100,
      fragrance: "no",
      barcode: "local-soap",
      ingredients: [],
      ingredientsKnown: true,
      discount: 0,
      brand: "Local",
      eco: "unknown",
      source: "Checked local price",
      priceDate: todayISO(),
      priceType: "snapshot",
    },
    {
      id: "local-bags",
      category: "bags",
      name: "My local bags",
      pack: 10,
      price: 100,
      fragrance: "no",
      barcode: "local-bags",
      ingredients: [],
      ingredientsKnown: true,
      discount: 0,
      brand: "Local",
      eco: "unknown",
      source: "Checked local price",
      priceDate: todayISO(),
      priceType: "snapshot",
    },
  ];
  return state;
}

async function householdUI(t, page = "dashboard", state = household()) {
  const factory = new IDBFactory();
  await rawState(factory, state);
  return mount(t, factory, "#" + page);
}

function selectSetupItems(ui, ids) {
  for (const input of ui.document.querySelectorAll(
    '#setupForm [name="itemIds"]',
  )) {
    ui.change(
      `#setupForm [name="itemIds"][value="${input.value}"]`,
      ids.includes(input.value),
    );
  }
}

async function parseReceipt(ui, text) {
  if (!ui.get("#receiptDialog").open)
    ui.get('[data-open-capture="receipt"]').click();
  ui.fill("receiptText", text, "#receiptTextForm");
  ui.submit("#receiptTextForm");
  await until(
    () => ui.document.querySelector("#receiptReviewForm"),
    "receipt review rows",
  );
}

test("cupboard setup can be cancelled, merges selected essentials, and replaces only after explicit confirmation", async (t) => {
  const ui = await householdUI(t);
  const before = await rawState(ui.factory);
  ui.nav("inventory");
  ui.get("[data-setup-household]").click();
  assert.equal(ui.document.querySelectorAll("#setupDialog").length, 1);
  assert.equal(ui.get("#setupDialog").open, true);
  selectSetupItems(ui, ["soap"]);
  ui.fill("pack-soap", 100, "#setupForm");
  ui.fill("remaining-soap", 0.5, "#setupForm");
  // An unchecked essential is outside this update, including its draft fields.
  ui.fill("pack-paper", 0, "#setupForm");
  ui.change('#setupForm [name="replace"]', false);
  ui.get("#setupDialog [data-close]").click();
  assert.deepEqual(await rawState(ui.factory), before);
  assert.equal(ui.get("#setupDialog").open, false);
  ui.get("[data-setup-household]").click();
  assert.equal(ui.get('#setupForm [name="remaining-soap"]').value, "0.5");
  ui.submit("#setupForm");
  await ui.settled();
  let after = await rawState(ui.factory);
  assert.equal(after.categories.length, 3);
  assert.equal(
    after.categories.find((category) => category.id === "soap").stock,
    50,
  );
  assert.equal(
    after.categories.find((category) => category.id === "soap").stockMethod,
    "estimated",
  );
  assert.equal(
    after.categories.find((category) => category.id === "paper").stock,
    100,
  );
  assert.equal(
    after.categories.find((category) => category.id === "paper").packSize,
    4,
  );
  assert.equal(after.setupCompleted, true);
  ui.get("[data-setup-household]").click();
  selectSetupItems(ui, ["soap"]);
  ui.change('#setupForm [name="replace"]', true);
  const beforeReplacement = await rawState(ui.factory);
  ui.window.confirm = () => false;
  ui.submit("#setupForm");
  await ui.settled();
  assert.deepEqual(await rawState(ui.factory), beforeReplacement);
  assert.equal(ui.get("#setupDialog").open, true);
  assert.equal(ui.get('#setupForm [name="replace"]').checked, true);
  assert.equal(ui.get('#setupForm [name="remaining-soap"]').value, "keep");
  ui.window.confirm = () => true;
  ui.submit("#setupForm");
  await ui.settled();
  after = await rawState(ui.factory);
  assert.deepEqual(
    after.categories.map((category) => category.id),
    ["soap"],
  );
  assert.equal(
    after.ledger.filter((event) => event.kind === "delete").length,
    2,
  );
  assert.equal(
    after.ledger.filter((event) => event.kind === "correction").length,
    1,
  );
});

test("the assistant snapshot groups needs by the shopping visit and the list explains sufficient stock", async (t) => {
  const ui = await householdUI(t);
  assert.equal(ui.get(".workspace-context dialog").open, false);
  ui.get('[data-workspace="home"] [data-workspace-tab="manual"]').click();
  ui.get(".workspace-context > button").click();
  assert.equal(ui.get(".workspace-context dialog").open, true);
  const counts = () => [...ui.document.querySelectorAll(".mission-snapshot-counts span")]
    .map((item) => item.textContent.replace(/\s+/g, " ").trim());
  assert.deepEqual(counts(), ["1 need attention", "1 can wait", "1 already enough"]);
  ui.nav("shopping");
  const paper = [...ui.document.querySelectorAll(".plan-card")]
    .find((card) => card.querySelector("h2").textContent === "Toilet paper");
  assert.ok(paper);
  assert.match(paper.textContent, /Enough for now/);
  assert.match(paper.textContent, /Current stock covers the planning period and safety stock/);
  assert.match(paper.textContent, /No purchase selected/);
  assert.equal(
    paper.querySelector("[data-complete-task]"),
    null,
  );
  ui.nav("dashboard");
  ui.get('.shopping-path [data-go="shop-setup"]').click();
  ui.fill("shoppingDate", addDays(todayISO(), 20), "#missionForm");
  ui.fill("budget", "10.50", "#missionForm");
  ui.submit("#missionForm");
  await ui.settled();
  ui.nav("dashboard");
  ui.get('[data-workspace="home"] [data-workspace-tab="manual"]').click();
  ui.get(".workspace-context > button").click();
  assert.deepEqual(counts(), ["2 need attention", "0 can wait", "1 already enough"]);
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.nextShoppingDate, addDays(todayISO(), 20));
  assert.equal(after.prefs.budget, 1050);
  assert.equal(after.mission.stage, "checking");
  ui.get('.shopping-path [data-go="shop-setup"]').click();
  ui.get('[data-mission-action="prepare"]').click();
  await ui.settled();
  assert.ok((await rawState(ui.factory)).mission.plan.some((item) => item.categoryId === "bags"));
});

test("quick stock actions distinguish approximate stock from a measured recount and record an actual purchase once", async (t) => {
  const ui = await householdUI(t, "inventory");
  const before = await rawState(ui.factory);
  assert.equal(ui.document.querySelectorAll(".inventory-table").length, 1);
  assert.equal(ui.document.querySelectorAll(".quick-stock-grid, .quick-stock-card").length, 0);
  const rows = [...ui.document.querySelectorAll(".inventory-table [data-stock-row]")];
  assert.equal(rows.length, before.categories.length);
  for (const row of rows) {
    const buttons = [...row.querySelectorAll("button")];
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].textContent.trim(), "Update");
    assert.equal(buttons[0].dataset.quickStock, row.dataset.stockRow);
    assert.equal(buttons[0].dataset.quickKind, "recount");
  }
  ui.get('[data-stock-row="soap"] [data-quick-stock]').click();
  assert.equal(ui.get("#quickStockDialog").open, true);
  assert.equal(ui.get('#quickStockForm [name="action"]').value, "recount");
  assert.deepEqual(
    [...ui.get('#quickStockForm [name="action"]').options].map((option) => option.value),
    ["bought", "low", "recount"],
  );
  assert.match(ui.get("#quickStockSummary").textContent, /Hand wash/);
  assert.match(ui.get("#quickStockSummary").textContent, /10\s+ml/);
  assert.equal(ui.get("#quickStockDialog .quick-stock-advanced").open, false);
  assert.equal(ui.get('#quickStockDialog [data-quick-edit]').dataset.edit, "soap");
  ui.get('#quickStockDialog .dialog-close').click();
  assert.deepEqual(await rawState(ui.factory), before);
  ui.quick("soap", "low");
  ui.fill("packSize", 100, "#quickStockForm");
  ui.fill("remaining", 0.1, "#quickStockForm");
  ui.submit("#quickStockForm");
  await ui.settled();
  let after = await rawState(ui.factory);
  assert.equal(after.categories[0].stock, 10);
  assert.equal(after.categories[0].stockMethod, "estimated");
  assert.deepEqual(after.categories[0].observations, []);
  ui.quick("soap", "recount");
  ui.fill("quantity", 7, "#quickStockForm");
  ui.submit("#quickStockForm");
  await ui.settled();
  after = await rawState(ui.factory);
  assert.equal(after.categories[0].stock, 7);
  assert.equal(after.categories[0].stockMethod, "measured");
  ui.quick("soap", "purchase");
  ui.fill("packSize", 100, "#quickStockForm");
  ui.fill("count", 1, "#quickStockForm");
  ui.fill("cost", "1.00", "#quickStockForm");
  ui.submit("#quickStockForm");
  await ui.settled();
  after = await rawState(ui.factory);
  assert.equal(after.categories[0].stock, 107);
  assert.equal(after.prefs.budget, 1900);
  assert.equal(
    after.ledger.filter((event) => event.kind === "purchase").length,
    1,
  );
  assert.deepEqual(after.categories[0].observations, []);
});

test("plan changes preview date, money and stock impact before saving, reject invalid budgets, and undo the saved selection", async (t) => {
  const ui = await householdUI(t, "shopping");
  const before = await rawState(ui.factory);
  const id = ui.get("[data-edit-task]").dataset.editTask;
  ui.get(`[data-edit-task="${id}"]`).click();
  ui.fill("productId", "local-soap", "#taskForm");
  ui.fill("count", 2, "#taskForm");
  ui.fill("date", addDays(todayISO(), 5), "#taskForm");
  assert.match(ui.get("#taskPreview").textContent, /Before|Current/);
  assert.match(
    ui.get("#taskPreview").textContent,
    /After|Proposed|Your change/,
  );
  assert.match(ui.get("#taskPreview").textContent, /gap|shortfall|supply/i);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.fill("count", 100, "#taskForm");
  assert.equal(ui.get("#taskApply").disabled, true);
  assert.match(ui.get("#taskPreview").textContent, /budget|cannot|exceed/i);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.fill("count", 2, "#taskForm");
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(ui.factory)).tasks.find((task) => task.id === id).count,
    2,
  );
  ui.get("[data-undo-plan]").click();
  await ui.settled();
  const undone = await rawState(ui.factory);
  assert.deepEqual(undone.tasks, before.tasks);
  assert.deepEqual(undone.categories, before.categories);
  assert.equal(undone.prefs.budget, before.prefs.budget);
  assert.deepEqual(undone.ledger, before.ledger);
});

test("skip, restore and postponement are reversible reviewed decisions rather than immediate writes", async (t) => {
  const ui = await householdUI(t, "shopping");
  const before = await rawState(ui.factory);
  const id = ui.get("[data-reject-task]").dataset.rejectTask;
  ui.get(`[data-reject-task="${id}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get("#taskDialog [data-close]").click();
  assert.deepEqual(await rawState(ui.factory), before);
  ui.get(`[data-reject-task="${id}"]`).click();
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(ui.factory)).tasks.find((task) => task.id === id).status,
    "cancelled",
  );
  const skipped = await rawState(ui.factory);
  ui.get(`[data-restore-task="${id}"]`).click();
  assert.deepEqual(await rawState(ui.factory), skipped);
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(ui.factory)).tasks.some((task) => task.id === id),
    false,
  );
  ui.get(`[data-postpone-task="${id}"]`).click();
  assert.equal(ui.get("#taskDialog").open, true);
  ui.submit("#taskForm");
  await ui.settled();
  assert.equal(
    (await rawState(ui.factory)).tasks.find((task) => task.id === id).status,
    "postponed",
  );
});

test("receipt rows need explicit review and manual completion for unknown items before an atomic save", async (t) => {
  const ui = await householdUI(t, "lookup");
  const before = await rawState(ui.factory);
  await parseReceipt(
    ui,
    `${todayISO()}\nHand wash 100 ml £1.00\nMystery thing £2.50\nTOTAL £3.50`,
  );
  assert.equal(
    ui.get('#receiptReviewForm [name="selected"][value="receipt-1"]').checked,
    true,
  );
  assert.equal(
    ui.get('#receiptReviewForm [name="selected"][value="receipt-2"]').checked,
    false,
  );
  ui.submit("#receiptReviewForm");
  await ui.settled();
  assert.deepEqual(await rawState(ui.factory), before);
  ui.change('#receiptReviewForm [name="selected"][value="receipt-2"]', true);
  ui.change('#receiptReviewForm [name="reviewConfirmed"]', true);
  ui.submit("#receiptReviewForm");
  await ui.settled();
  assert.deepEqual(
    await rawState(ui.factory),
    before,
    "A valid first row cannot be committed before an invalid selected row.",
  );
  ui.fill("category-receipt-2", "bags", "#receiptReviewForm");
  ui.fill("pack-receipt-2", 15, "#receiptReviewForm");
  ui.submit("#receiptReviewForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(
    after.categories.find((category) => category.id === "soap").stock,
    110,
  );
  assert.equal(
    after.categories.find((category) => category.id === "bags").stock,
    25,
  );
  assert.equal(after.prefs.budget, 1650);
  assert.equal(
    after.ledger.filter((event) => event.kind === "purchase").length,
    2,
  );
  assert.deepEqual(after.customProducts.slice(0, 2), before.customProducts);
  const remembered = after.customProducts.slice(2);
  assert.equal(remembered.length, 2);
  assert.ok(
    remembered.some(
      (product) =>
        product.name === "Mystery thing" &&
        product.pack === 15 &&
        product.price === 250,
    ),
  );
  for (const product of remembered) {
    assert.equal(product.ingredientsKnown, false);
    assert.equal(product.fragrance, "unknown");
    assert.equal(product.eco, "unknown");
    assert.deepEqual(product.ingredients, []);
  }
});

test("receipt budget failures preserve the complete previous household and drafts can be discarded", async (t) => {
  const state = household();
  state.prefs.budget = 100;
  const ui = await householdUI(t, "lookup", state);
  const before = await rawState(ui.factory);
  await parseReceipt(
    ui,
    `${todayISO()}\nHand wash 100 ml £0.75\nBin bags 15 bags £0.75\nTOTAL £1.50`,
  );
  ui.change('#receiptReviewForm [name="reviewConfirmed"]', true);
  ui.submit("#receiptReviewForm");
  await ui.settled();
  assert.deepEqual(await rawState(ui.factory), before);
  assert.ok(ui.get("#receiptReviewForm"));
  assert.match(ui.status(), /budget|allowance/i);
  ui.window.confirm = () => false;
  ui.get("#receiptDiscard").click();
  assert.ok(ui.get("#receiptReviewForm"));
  assert.deepEqual(await rawState(ui.factory), before);
  ui.window.confirm = () => true;
  ui.get("#receiptDiscard").click();
  assert.equal(ui.document.querySelector("#receiptReviewForm"), null);
  assert.deepEqual(await rawState(ui.factory), before);
});

test("the local sentence shortcut drafts an editable routine and saves only after Add scenario", async (t) => {
  const ui = await householdUI(t, "settings");
  const before = await rawState(ui.factory);
  ui.get('[data-preference-tab="routines"]').click();
  ui.get('.routine-shortcut').open = true;
  ui.fill("sentence", "全家下周出门7天", "#routineSentenceForm");
  ui.submit("#routineSentenceForm");
  assert.equal(ui.get('#preference-panel-routines').hidden, false);
  assert.equal(ui.get('#adjustmentForm [name="multiplier"]').value, "0");
  assert.ok(ui.get('#adjustmentForm [name="start"]').value > todayISO());
  assert.deepEqual(await rawState(ui.factory), before);
  ui.fill("label", "My reviewed holiday", "#adjustmentForm");
  ui.submit("#adjustmentForm");
  await ui.settled();
  const after = await rawState(ui.factory);
  assert.equal(after.prefs.adjustments.length, 1);
  assert.equal(after.prefs.adjustments[0].label, "My reviewed holiday");
  assert.equal(after.prefs.adjustments[0].multiplier, 0);
});

for (const kind of [
  "setup",
  "quick stock",
  "shopping task",
  "receipt",
  "receipt text",
  "plan preview",
]) {
  test(`a ${kind} draft keeps its entries and cannot overwrite a newer tab`, async (t) => {
    const factory = new IDBFactory();
    await rawState(factory, household());
    const editor = await mount(t, factory, "#inventory");
    const route =
      ["setup", "quick stock"].includes(kind)
        ? "inventory"
        : ["receipt", "receipt text"].includes(kind)
          ? "lookup"
          : kind === "plan preview"
            ? "shopping"
            : "shop-setup";
    const draft = await mount(t, factory, "#" + route);
    let form, selector, expected;
    if (kind === "setup") {
      draft.get("[data-setup-household]").click();
      form = "#setupForm";
      selector = '[name="budget"]';
      expected = "12.34";
      draft.fill("budget", expected, form);
    } else if (kind === "quick stock") {
      draft.quick("soap", "recount");
      form = "#quickStockForm";
      selector = '[name="quantity"]';
      expected = "42";
      draft.fill("quantity", expected, form);
    } else if (kind === "shopping task") {
      form = "#missionForm";
      selector = '[name="budget"]';
      expected = "12.34";
      draft.fill("budget", expected, form);
    } else if (kind === "receipt text") {
      draft.get('[data-open-capture="receipt"]').click();
      form = "#receiptTextForm";
      selector = '[name="receiptText"]';
      expected = "Hand wash 100 ml £1.00";
      draft.fill("receiptText", expected, form);
    } else if (kind === "receipt") {
      await parseReceipt(draft, `${todayISO()}\nHand wash 100 ml £1.00`);
      form = "#receiptReviewForm";
      selector = '[name="cost-receipt-1"]';
      expected = "1.25";
      draft.fill("cost-receipt-1", expected, form);
      draft.change('#receiptReviewForm [name="reviewConfirmed"]', true);
    } else {
      draft.get("[data-edit-task]").click();
      form = "#taskForm";
      selector = '[name="count"]';
      expected = "2";
      draft.fill("count", expected, form);
    }
    const original = draft.get(form);
    editor.edit("soap");
    editor.fill("stock", 12);
    editor.submit();
    await editor.settled();
    const committed = await rawState(factory);
    draft.focus();
    await until(
      () => /another (?:NeedWise )?tab/i.test(draft.status()),
      "newer tab warning",
    );
    assert.equal(draft.get(form), original);
    assert.equal(draft.get(`${form} ${selector}`).value, expected);
    if (kind !== "receipt text")
      assert.equal(draft.get(`${form} button[type="submit"]`).disabled, true);
    draft.submit(form);
    await draft.settled();
    assert.deepEqual(await rawState(factory), committed);
  });
}
