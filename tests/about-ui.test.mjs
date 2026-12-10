import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initialState } from "../docs/assets/storage.js";
import { mount, rawState } from "./dom-helper.mjs";

function closeAbout(ui, native = false) {
  const dialog = ui.get("#aboutDialog");
  if (native) dialog.close();
  else dialog.querySelector("[data-about-close]").click();
  // JSDOM does not emit the browser's native close event.
  dialog.dispatchEvent(new ui.window.Event("close"));
}

test("sidebar about button opens a labelled project dialog with concise English content", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#lookup");
  const button = ui.get("#aboutNeedWise");
  const dialog = ui.get("#aboutDialog");
  assert.equal(button.querySelector("span").textContent, "About NeedWise");
  assert.equal(button.closest(".sidebar-footer").previousElementSibling, ui.get(".sidebar-nav"));
  assert.equal(button.hasAttribute("data-page"), false);
  assert.equal(button.getAttribute("aria-haspopup"), "dialog");
  assert.equal(button.getAttribute("aria-controls"), dialog.id);
  assert.equal(dialog.open, false);
  button.click();
  assert.equal(dialog.open, true);
  assert.equal(dialog.getAttribute("aria-labelledby"), "aboutTitle");
  assert.equal(dialog.getAttribute("aria-describedby"), "aboutLead");
  assert.equal(ui.get("#aboutTitle").textContent, "Know what you have. Buy what you need.");
  assert.equal(ui.get("#aboutLead").textContent, "A household refill planner, not a shop. NeedWise starts with your cupboard, your routines and your budget.");
  assert.deepEqual([...dialog.querySelectorAll(".about-principle h3")].map((item) => item.textContent), [
    "Less to remember", "A thoughtful basket", "Your choice, always",
  ]);
  assert.deepEqual([...dialog.querySelectorAll(".about-principle p")].map((item) => item.textContent), [
    "Keep stock and refill timing in one place, instead of remembering every item.",
    "Compare packs and prices within your budget. Enough stock means no need to buy.",
    "Use the assistant or plan by hand. Review suggestions and receipt drafts before saving.",
  ]);
  assert.equal(dialog.querySelector(".about-example p").textContent, "Add a guest scenario, check what is left, then review a refill list that reflects the extra use.");
  assert.equal(dialog.querySelector(".about-future p").textContent, "More proactive planning; ordering only with separate permission. This version does not place orders.");
  assert.equal(dialog.querySelector("[data-about-close]").autofocus, true);
  assert.equal(dialog.querySelector("[data-about-close]").getAttribute("aria-label"), "Close about NeedWise");
  assert.equal(dialog.querySelector("form, input, select, .dialog-status"), null);
  assert.equal(ui.window.location.hash, "#lookup");
  assert.equal(await rawState(ui.factory), undefined);
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-48", status: "not_applicable", source: "html/index.html:92",
    reason: "One fixed sidebar button is added. Static markup has no capacity or preallocation argument, and no collection is sized from user data.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-51", status: "not_applicable", source: "src/app.js:7; src/about-ui.js:3",
    reason: "A module import and one fixed dialog installer are added. The installer clones one static template without capacity, reserve or independent sizing inputs.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-52", status: "not_applicable", source: "src/app.js:220",
    reason: "The selector excludes the single informational dialog from status rendering. querySelectorAll uses actual matching DOM nodes; no capacity or independent sizing calculation changes.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-53", status: "not_applicable", source: "src/app.js:631; src/about-ui.js:3",
    reason: "The installer receives two callback functions and creates one fixed dialog. Callback booleans govern opening and menu focus, not collection capacity or preallocation.",
  }));
  console.log("UT_ALLOCATION " + JSON.stringify({
    id: "allocation-54", status: "not_applicable", source: "src/workspace-ui.js:211; src/workspace-ui.js:127",
    reason: "The returned object exposes the existing menu function. Its implementation and DOM iteration are unchanged; adding a fixed function reference introduces no collection capacity calculation.",
  }));
});

test("about dialog uses local decorative art and the report's public research references", async (t) => {
  const ui = await mount(t);
  const image = ui.get("#aboutDialog img");
  assert.equal(image.getAttribute("src"), "./images/preference-household.svg");
  assert.equal(image.getAttribute("alt"), "");
  assert.equal(image.getAttribute("width"), "280");
  assert.equal(image.getAttribute("height"), "240");
  const links = [...ui.get("#aboutDialog").querySelectorAll("a")];
  assert.deepEqual(links.map((link) => [link.textContent, link.href]), [
    ["Household mental load", "https://journals.sagepub.com/doi/10.1177/0003122419859007"],
    ["Human-centred automation", "https://dl.acm.org/doi/10.1109/3468.844354"],
  ]);
  for (const link of links) {
    assert.equal(link.target, "_blank");
    assert.equal(link.rel, "noopener noreferrer");
  }
});

test("one about dialog is reused on every page without writing household records", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory);
  const dialog = ui.get("#aboutDialog");
  const button = ui.get("#aboutNeedWise");
  for (const page of ["settings", "inventory", "shopping", "calendar", "lookup", "dashboard"]) {
    ui.get(`[data-page="${page}"]`).click();
    button.click();
    assert.equal(dialog.open, true);
    assert.equal(ui.get("#aboutDialog"), dialog);
    assert.equal(ui.document.querySelectorAll("#aboutDialog").length, 1);
    closeAbout(ui);
    assert.equal(dialog.open, false);
    assert.equal(ui.document.activeElement, button);
    assert.equal(ui.window.location.hash, `#${page}`);
  }
  assert.deepEqual(await rawState(factory), before);
});

test("closing the project introduction keeps unsaved preferences and discard protection", async (t) => {
  const factory = new IDBFactory();
  const before = initialState();
  await rawState(factory, before);
  const ui = await mount(t, factory, "#settings");
  ui.fill("budget", "12.50", "#settingsForm");
  ui.get("#aboutNeedWise").click();
  closeAbout(ui);
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "12.50");
  assert.deepEqual(await rawState(factory), before);
  let prompts = 0;
  ui.window.confirm = () => { prompts++; return false; };
  ui.get('[data-page="inventory"]').click();
  assert.equal(prompts, 1);
  assert.equal(ui.window.location.hash, "#settings");
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "12.50");
  ui.window.confirm = () => true;
  ui.submit("#settingsForm");
  await ui.settled();
  assert.equal((await rawState(factory)).prefs.budget, 1250);
});

test("mobile about dialog releases the menu and restores its visible opener on close", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#lookup", (window) => { window.innerWidth = 390; });
  ui.get("#workspaceMenu").click();
  assert.equal(ui.get("#main").inert, true);
  ui.get("#aboutNeedWise").click();
  assert.equal(ui.get("#aboutDialog").open, true);
  assert.equal(ui.document.body.classList.contains("mobile-nav-open"), false);
  assert.equal(ui.get("#main").inert, false);
  closeAbout(ui);
  assert.equal(ui.get("#aboutDialog").open, false);
  assert.equal(ui.document.body.classList.contains("mobile-nav-open"), true);
  assert.equal(ui.get("#workspaceMenu").getAttribute("aria-expanded"), "true");
  assert.equal(ui.get("#main").inert, true);
  assert.equal(ui.document.activeElement, ui.get("#aboutNeedWise"));
  assert.equal(await rawState(ui.factory), undefined);
});

test("native about close restores focus without resetting a background form draft", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  ui.fill("budget", "11.25", "#settingsForm");
  ui.get("#aboutNeedWise").click();
  closeAbout(ui, true);
  assert.equal(ui.document.activeElement, ui.get("#aboutNeedWise"));
  assert.equal(ui.get('#settingsForm [name="budget"]').value, "11.25");
  assert.equal(await rawState(ui.factory), undefined);
});

for (const [startWidth, endWidth] of [[1024, 390], [390, 1024]]) {
  test(`about close keeps its opener visible after resizing from ${startWidth} to ${endWidth}`, async (t) => {
    const ui = await mount(t, new IDBFactory(), "#lookup", (window) => { window.innerWidth = startWidth; });
    if (startWidth <= 850) ui.get("#workspaceMenu").click();
    ui.get("#aboutNeedWise").click();
    ui.window.innerWidth = endWidth;
    ui.window.dispatchEvent(new ui.window.Event("resize"));
    closeAbout(ui);
    assert.equal(ui.document.activeElement, ui.get("#aboutNeedWise"));
    assert.equal(ui.document.body.classList.contains("mobile-nav-open"), endWidth <= 850);
    assert.equal(ui.get("#main").inert, endWidth <= 850);
  });
}

test("about dialog does not open over an active business editor", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#inventory");
  const categoryId = ui.get("[data-stock-row]").dataset.stockRow;
  ui.edit(categoryId);
  assert.equal(ui.get("#inventoryDialog").open, true);
  ui.get("#aboutNeedWise").click();
  assert.equal(ui.get("#aboutDialog").open, false);
  assert.equal(ui.get("#inventoryDialog").open, true);
  assert.equal(await rawState(ui.factory), undefined);
});

test("about opening waits until an in-progress preference save is complete", async (t) => {
  const ui = await mount(t, new IDBFactory(), "#settings");
  ui.fill("budget", "12.50", "#settingsForm");
  ui.submit("#settingsForm");
  assert.equal(ui.get("#content").getAttribute("aria-busy"), "true");
  ui.get("#aboutNeedWise").click();
  assert.equal(ui.get("#aboutDialog").open, false);
  await ui.settled();
  ui.get("#aboutNeedWise").click();
  assert.equal(ui.get("#aboutDialog").open, true);
  assert.equal((await rawState(ui.factory)).prefs.budget, 1250);
});
