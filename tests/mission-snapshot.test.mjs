import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { addDays, money, todayISO } from "../src/engine.js";
import { initialState } from "../src/storage.js";
import {
  catalogue,
  completeTask,
  modifyTask,
  taskList,
  taskPurchase,
} from "../src/household.js";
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
import { renderShopping } from "../src/shopping-view.js";

function readyTrip() {
  const state = initialState();
  state.categories = [
    {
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
    },
  ];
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

function shoppingLocalTrip() {
  const state = readyTrip();
  const item = state.mission.plan[0];
  const product = catalogue(state).find((entry) => entry.id === item.productId);
  state.customProducts = [
    {
      ...product,
      id: "local-confirmed-hand-wash",
      name: "Local hand wash",
      pack: 100,
      price: 200,
      priceDate: todayISO(),
      priceType: "snapshot",
    },
  ];
  modifyTask(state, {
    id: item.taskId,
    productId: state.customProducts[0].id,
    count: 2,
  });
  prepareMission(state);
  startMissionShopping(state);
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
  for (const html of [
    renderMissionSetup(state),
    renderMissionShopping(state),
  ]) {
    assert.match(html, /Updated list to confirm/);
    assert.ok(
      html.includes(`${candidate[0].count} \u00d7 ${candidate[0].productName}`),
    );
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
  assert.ok(
    html.includes(money(candidate.reduce((sum, item) => sum + item.cost, 0))),
  );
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
  const monthName = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][Number(month) - 1];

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
      value: dom.window[name],
      configurable: true,
      writable: true,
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
    persist: async () => {
      saves += 1;
    },
    notify: (message, error) => messages.push({ message, error }),
  });
  dom.window.document
    .querySelector("form")
    .dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true }),
    );
  await Promise.resolve();

  assert.equal(saves, 0);
  assert.equal(messages.length, 1);
  assert.match(
    messages[0].message,
    /confirmed date and list cannot be changed/,
  );
  assert.equal(messages[0].error, true);
  assert.deepEqual(state, beforeSubmit);
});

for (const price of [300, 900]) {
  test(`shopping completion keeps confirmed price and pack after a catalogue edit to ${price}p`, (t) => {
    const state = shoppingLocalTrip();
    const item = structuredClone(state.mission.plan[0]);
    const beforeStock = state.categories[0].stock;
    const beforeBudget = state.prefs.budget;
    state.customProducts[0] = {
      ...state.customProducts[0],
      name: "Updated local hand wash",
      pack: 250,
      price,
    };
    if (price === 900)
      assert.match(
        taskList(state).find((task) => task.id === item.taskId).issue,
        /budget/,
      );
    const beforePreview = structuredClone(state);
    const purchase = taskPurchase(state, item.taskId, todayISO(), "mission");

    assert.equal(purchase.productName, item.productName);
    assert.equal(purchase.task.productId, item.productId);
    assert.equal(purchase.task.count, 2);
    assert.equal(purchase.pack, 100);
    assert.equal(purchase.unit, item.unit);
    assert.equal(purchase.quantity, 200);
    assert.equal(purchase.cost, 400);
    assert.deepEqual(state, beforePreview);
    const html = renderMissionShopping(state);
    assert.ok(html.includes(item.productName));
    assert.ok(html.includes(money(purchase.cost)));
    const dom = new JSDOM(html);
    t.after(() => dom.window.close());
    const button = dom.window.document.querySelector(
      `[data-complete-task="${item.taskId}"]`,
    );
    assert.ok(button);
    assert.equal(button.disabled, false);
    assert.equal(button.hasAttribute("data-unavailable"), false);
    assert.equal(button.dataset.purchaseSource, "mission");

    completeTask(state, item.taskId, todayISO(), button.dataset.purchaseSource);

    assert.equal(state.categories[0].stock, beforeStock + purchase.quantity);
    assert.equal(state.prefs.budget, beforeBudget - purchase.cost);
    assert.equal(state.ledger[0].quantity, purchase.quantity);
    assert.equal(state.ledger[0].cost, purchase.cost);
    assert.equal(state.ledger[0].productId, item.productId);
    assert.equal(state.ledger[0].missionId, state.mission.id);
    assert.equal(
      state.ledger[0].note,
      `Purchased 2 \u00d7 ${item.productName} (${money(purchase.cost)})`,
    );
    assert.deepEqual(state.mission.plan[0], item);
    const summary = missionSummary(state);
    assert.equal(summary.items[0].actualQuantity, purchase.quantity);
    assert.equal(summary.actualCost, purchase.cost);
    assert.equal(summary.items[0].status, "purchased");
    const afterPurchase = structuredClone(state);
    assert.throws(
      () => completeTask(state, item.taskId, todayISO(), "mission"),
      /already recorded/,
    );
    assert.deepEqual(state, afterPurchase);
  });
}

test("ordinary manual task purchases still use the current catalogue", () => {
  const state = shoppingLocalTrip();
  const id = state.mission.plan[0].taskId;
  state.mission = null;
  state.customProducts[0] = {
    ...state.customProducts[0],
    name: "Updated local hand wash",
    pack: 250,
    price: 300,
  };
  const beforeStock = state.categories[0].stock;
  const beforeBudget = state.prefs.budget;
  const purchase = taskPurchase(state, id);

  assert.equal(purchase.productName, state.customProducts[0].name);
  assert.equal(purchase.pack, 250);
  assert.equal(purchase.quantity, 500);
  assert.equal(purchase.cost, 600);
  completeTask(state, id);
  assert.equal(state.categories[0].stock, beforeStock + 500);
  assert.equal(state.prefs.budget, beforeBudget - 600);
  assert.equal(state.ledger[0].quantity, 500);
  assert.equal(state.ledger[0].cost, 600);
  assert.equal(state.ledger[0].missionId, undefined);
});

test("confirmed shopping purchases still enforce the actual remaining budget", () => {
  const state = shoppingLocalTrip();
  const id = state.mission.plan[0].taskId;
  state.customProducts[0] = {
    ...state.customProducts[0],
    price: 900,
    pack: 250,
  };
  state.prefs.budget = 399;
  const beforePurchase = structuredClone(state);

  assert.equal(taskPurchase(state, id, todayISO(), "mission").cost, 400);
  assert.throws(
    () => completeTask(state, id, todayISO(), "mission"),
    /purchase cost must fit/,
  );
  assert.deepEqual(state, beforePurchase);
});

test("a confirmed shopping item stays recordable when its live task disappears", (t) => {
  const state = shoppingLocalTrip();
  const item = state.mission.plan[0];
  state.tasks = [];
  state.customProducts[0] = { ...state.customProducts[0], price: 2000 };
  assert.equal(
    taskList(state).find((task) => task.id === item.taskId),
    undefined,
  );
  const beforeRender = structuredClone(state);
  const dom = new JSDOM(renderMissionShopping(state));
  t.after(() => dom.window.close());
  const button = dom.window.document.querySelector(
    `[data-complete-task="${item.taskId}"]`,
  );

  assert.ok(button);
  assert.equal(button.disabled, false);
  assert.equal(button.hasAttribute("data-unavailable"), false);
  assert.equal(button.dataset.purchaseSource, "mission");
  assert.deepEqual(state, beforeRender);
});

test("ordinary suggestions during shopping record their current product and quantity", (t) => {
  const state = shoppingLocalTrip();
  const item = structuredClone(state.mission.plan[0]);
  const currentProduct = {
    ...state.customProducts[0],
    id: "local-current-hand-wash",
    name: "Current local refill",
    pack: 250,
    price: 300,
  };
  state.customProducts.push(currentProduct);
  modifyTask(state, {
    id: item.taskId,
    productId: currentProduct.id,
    count: 3,
  });
  const beforePurchase = structuredClone(state);
  const dom = new JSDOM(renderShopping(state));
  t.after(() => dom.window.close());
  const missionButton = dom.window.document.querySelector(
    `[data-complete-task="${item.taskId}"][data-purchase-source="mission"]`,
  );
  const taskButton = dom.window.document.querySelector(
    `.mission-other-suggestions [data-complete-task="${item.taskId}"]`,
  );

  assert.ok(missionButton);
  assert.equal(taskButton, null);
  assert.equal(missionButton.disabled, false);
  const frozen = taskPurchase(
    state,
    item.taskId,
    todayISO(),
    missionButton.dataset.purchaseSource,
  );
  assert.equal(frozen.task.productId, item.productId);
  assert.equal(frozen.task.count, 2);
  assert.equal(frozen.pack, 100);
  assert.equal(frozen.cost, 400);
  const purchase = taskPurchase(state, item.taskId);
  assert.deepEqual(
    taskPurchase(state, item.taskId, todayISO(), "task"),
    purchase,
  );
  assert.equal(purchase.productName, currentProduct.name);
  assert.equal(purchase.task.productId, currentProduct.id);
  assert.equal(purchase.task.count, 3);
  assert.equal(purchase.pack, 250);
  assert.equal(purchase.quantity, 750);
  assert.equal(purchase.cost, 900);
  assert.deepEqual(state, beforePurchase);

  completeTask(state, item.taskId);

  assert.equal(
    state.categories[0].stock,
    beforePurchase.categories[0].stock + 750,
  );
  assert.equal(state.prefs.budget, beforePurchase.prefs.budget - 900);
  assert.equal(state.ledger[0].productId, currentProduct.id);
  assert.equal(state.ledger[0].quantity, 750);
  assert.equal(state.ledger[0].cost, 900);
  assert.equal(state.ledger[0].missionId, state.mission.id);
  assert.equal(
    state.ledger[0].note,
    `Purchased 3 \u00d7 ${currentProduct.name} (${money(900)})`,
  );
  assert.deepEqual(state.mission.plan[0], item);
  assert.equal(
    state.tasks.find(
      (task) => task.id === item.taskId && task.status === "completed",
    ).productId,
    currentProduct.id,
  );
  assert.equal(missionSummary(state).items[0].status, "purchased");
  const afterPurchase = structuredClone(state);
  assert.throws(() => completeTask(state, item.taskId), /already recorded/);
  assert.throws(
    () => completeTask(state, item.taskId, todayISO(), "mission"),
    /already recorded/,
  );
  assert.deepEqual(state, afterPurchase);
});

test("ordinary shopping suggestions cannot fall back to a cheaper frozen purchase", () => {
  const state = shoppingLocalTrip();
  const id = state.mission.plan[0].taskId;
  state.customProducts[0] = {
    ...state.customProducts[0],
    price: 900,
    pack: 250,
  };
  const beforePurchase = structuredClone(state);

  assert.equal(taskPurchase(state, id, todayISO(), "mission").cost, 400);
  assert.throws(() => taskPurchase(state, id), /budget/);
  assert.throws(() => completeTask(state, id), /budget/);
  assert.deepEqual(state, beforePurchase);
});

for (const invalidSource of [
  "ready",
  "completed",
  "missing mission",
  "missing item",
]) {
  test(`a mission purchase rejects ${invalidSource} without using the current task`, () => {
    const state = shoppingLocalTrip();
    const id = state.mission.plan[0].taskId;
    if (invalidSource === "missing mission") state.mission = null;
    else if (invalidSource === "missing item") state.mission.plan = [];
    else state.mission.stage = invalidSource;
    const beforePurchase = structuredClone(state);

    assert.equal(taskPurchase(state, id).cost, 400);
    assert.throws(
      () => taskPurchase(state, id, todayISO(), "mission"),
      /confirmed shopping item is no longer active/,
    );
    assert.throws(
      () => completeTask(state, id, todayISO(), "mission"),
      /confirmed shopping item is no longer active/,
    );
    assert.deepEqual(state, beforePurchase);
  });
}

test("a not-bought mission item must be restored before its frozen purchase", (t) => {
  const state = shoppingLocalTrip();
  const item = state.mission.plan[0];
  state.mission.unavailableCategoryIds.push(item.categoryId);
  const beforePurchase = structuredClone(state);
  const dom = new JSDOM(renderMissionShopping(state));
  t.after(() => dom.window.close());

  assert.equal(
    dom.window.document.querySelector(`[data-complete-task="${item.taskId}"]`),
    null,
  );
  assert.equal(taskPurchase(state, item.taskId).cost, 400);
  assert.throws(
    () => taskPurchase(state, item.taskId, todayISO(), "mission"),
    /back on your list/,
  );
  assert.throws(
    () => completeTask(state, item.taskId, todayISO(), "mission"),
    /back on your list/,
  );
  assert.deepEqual(state, beforePurchase);
  state.mission.unavailableCategoryIds = [];
  assert.equal(
    taskPurchase(state, item.taskId, todayISO(), "mission").cost,
    400,
  );
});
import "./template-document.mjs";
