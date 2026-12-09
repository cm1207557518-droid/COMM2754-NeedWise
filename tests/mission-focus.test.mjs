import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBDatabase, IDBFactory } from "fake-indexeddb";
import { todayISO } from "../src/engine.js";
import { confirmMissionCheck, missionChecks, startMission } from "../src/mission.js";
import { initialState } from "../src/storage.js";
import { mount, rawState } from "./dom-helper.mjs";

function checkingShop() {
  const state = initialState();
  state.setupCompleted = true;
  state.prefs.nextShoppingDate = todayISO();
  startMission(state);
  return state;
}

function blurDisabledButtons(window) {
  const prototype = window.HTMLButtonElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "disabled");
  Object.defineProperty(prototype, "disabled", {
    ...descriptor,
    set(value) {
      // JSDOM ignores blur() once the button is disabled.
      if (value && window.document.activeElement === this) this.blur();
      descriptor.set.call(this, value);
    },
  });
}

test("accepting a keyboard-focused stock check restores focus to the selected tab", async (t) => {
  const factory = new IDBFactory();
  const state = checkingShop();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  const button = ui.get('#missionPanel-checks [data-mission-confirm]');
  const categoryId = button.dataset.missionConfirm;
  button.focus();
  assert.equal(ui.document.activeElement, button);
  button.click();
  assert.equal(ui.document.activeElement, ui.document.body);
  await ui.settled();
  assert.equal(
    ui.document.querySelector(`[data-mission-confirm="${categoryId}"]`),
    null,
  );
  assert.equal(ui.document.activeElement, ui.get("#missionTab-checks"));
  assert.equal(ui.get("#missionPanel-checks").hidden, false);
});

test("building a list moves keyboard focus to its newly selected review tab", async (t) => {
  const factory = new IDBFactory();
  const state = checkingShop();
  for (const item of missionChecks(state)) confirmMissionCheck(state, item.categoryId);
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  const button = ui.get('#missionPanel-checks [data-mission-action="prepare"]');
  button.focus();
  button.click();
  assert.equal(ui.document.activeElement, ui.document.body);
  await ui.settled();
  assert.equal((await rawState(factory)).mission.stage, "ready");
  assert.equal(ui.document.activeElement, ui.get("#missionTab-review"));
  assert.equal(ui.get("#missionPanel-checks").hidden, true);
  assert.equal(ui.get("#missionPanel-review").hidden, false);
});

test("saving an unchanged date form restores its stable submit control", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, checkingShop());
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  ui.get("#missionTab-date").click();
  const button = ui.get('#weeklyPlanForm button[type="submit"]');
  button.focus();
  button.click();
  assert.equal(ui.document.activeElement, ui.document.body);
  await ui.settled();
  const restored = ui.get('#weeklyPlanForm button[type="submit"]');
  assert.notEqual(restored, button);
  assert.equal(ui.document.activeElement, restored);
  assert.equal(ui.get("#missionPanel-date").hidden, false);
});

test("a failed stock-check save returns focus only to a visible available control", async (t) => {
  const factory = new IDBFactory();
  const state = checkingShop();
  await rawState(factory, state);
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  const transaction = IDBDatabase.prototype.transaction;
  t.mock.method(IDBDatabase.prototype, "transaction", function (...args) {
    const result = transaction.apply(this, args);
    if (args[1] === "readwrite") queueMicrotask(() => result.abort());
    return result;
  });
  const button = ui.get('#missionPanel-checks [data-mission-confirm]');
  button.focus();
  button.click();
  assert.equal(ui.document.activeElement, ui.document.body);
  await ui.settled();
  assert.match(ui.status(), /Save failed/);
  assert.equal(ui.document.activeElement, button);
  assert.equal(button.disabled, false);
  assert.equal(ui.get("#missionPanel-checks").hidden, false);
  assert.deepEqual(await rawState(factory), state);
});

test("saving a planning stock dialog restores its opener identity or selected tab", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, checkingShop());
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  const opener = ui.get('#missionPanel-checks [data-mission-check-stock]');
  const categoryId = opener.dataset.missionCheckStock;
  opener.focus();
  opener.click();
  const dialog = ui.get("#quickStockDialog");
  assert.equal(dialog.open, true);
  ui.fill("quantity", "2", "#quickStockForm");
  const submit = ui.get('#quickStockForm button[type="submit"]');
  submit.focus();
  assert.equal(submit.closest(".mission-setup-page"), null);
  submit.click();
  await ui.settled();
  assert.equal(opener.isConnected, false);
  assert.equal(ui.get("#quickStockDialog").open, false);
  const newOpener = ui.document.querySelector(
    `#missionPanel-checks [data-mission-check-stock="${categoryId}"]`,
  );
  const selected = ui.get('.mission-progress [aria-selected="true"]');
  assert.equal(ui.document.activeElement, newOpener || selected);
  assert.equal(ui.document.activeElement.closest("[hidden]"), null);
});

test("a failed planning stock-dialog save keeps keyboard focus inside its open modal", async (t) => {
  const factory = new IDBFactory();
  await rawState(factory, checkingShop());
  const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
  const opener = ui.get('#missionPanel-checks [data-mission-check-stock]');
  opener.focus();
  opener.click();
  ui.fill("quantity", "2", "#quickStockForm");
  const transaction = IDBDatabase.prototype.transaction;
  t.mock.method(IDBDatabase.prototype, "transaction", function (...args) {
    const result = transaction.apply(this, args);
    if (args[1] === "readwrite") queueMicrotask(() => result.abort());
    return result;
  });
  const submit = ui.get('#quickStockForm button[type="submit"]');
  submit.focus();
  submit.click();
  await ui.settled();
  assert.match(ui.status(), /Save failed/);
  assert.equal(ui.get("#quickStockDialog").open, true);
  assert.equal(ui.document.activeElement, submit);
  assert.equal(submit.disabled, false);
  assert.equal(ui.document.activeElement.closest("#quickStockDialog"), ui.get("#quickStockDialog"));
});

for (const close of ["button", "native", "cancel"]) {
  test(`closing a planning stock dialog by ${close} discards its opener before a generic reopen`, async (t) => {
    const factory = new IDBFactory();
    await rawState(factory, checkingShop());
    const ui = await mount(t, factory, "#shop-setup", blurDisabledButtons);
    const opener = ui.get('#missionPanel-checks [data-mission-check-stock]');
    opener.focus();
    opener.click();
    const categoryId = opener.dataset.missionCheckStock;
    if (close === "button") {
      ui.get("#quickStockDialog [data-close]").click();
    } else {
      const dialog = ui.get("#quickStockDialog");
      if (close === "cancel") {
        const event = new ui.window.Event("cancel", { cancelable: true });
        dialog.dispatchEvent(event);
        assert.equal(event.defaultPrevented, false);
      }
      dialog.close();
      dialog.dispatchEvent(new ui.window.Event("close"));
    }
    assert.equal(ui.get("#quickStockDialog").open, false);
    const generic = ui.document.createElement("button");
    generic.dataset.quickStock = categoryId;
    ui.get("#content").append(generic);
    generic.focus();
    generic.click();
    assert.equal(ui.get("#quickStockDialog").open, true);
    ui.fill("quantity", "2", "#quickStockForm");
    const submit = ui.get('#quickStockForm button[type="submit"]');
    submit.focus();
    submit.click();
    await ui.settled();
    assert.equal(ui.document.activeElement.closest(".mission-setup-page"), null);
  });
}
