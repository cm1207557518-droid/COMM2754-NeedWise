import "./template-document.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { renderTemplate, setValue, replaceText } from "../src/dom.js";
import { field } from "../src/ui.js";
import { renderScenarioFields } from "../src/scenarios-view.js";
import { domContract, viewCases, withFixedDate } from "./view-contract.mjs";

const baseline = JSON.parse(readFileSync(new URL("./fixtures/view-baseline.json", import.meta.url), "utf8"));
const current = withFixedDate(viewCases);

function unchangedSettings(html) {
  const dom = new JSDOM(html);
  const impact = dom.window.document.querySelector("#preferenceImpact");
  assert.ok(impact);
  // Only this preview is intentionally redesigned; keep the rest of the baseline.
  impact.replaceChildren();
  const result = domContract(dom.window.document.body.innerHTML);
  dom.window.close();
  return result;
}

for (const expected of baseline) {
  test(`native templates preserve the complete ${expected.name} DOM contract`, () => {
    const actual = current.find((item) => item.name === expected.name);
    const contract = expected.name === "settings" ? unchangedSettings : domContract;
    assert.deepEqual(contract(actual.html), contract(expected.html));
    const dom = new JSDOM(actual.html);
    assert.equal(dom.window.document.querySelectorAll("template, [data-view]").length, 0);
    dom.window.close();
  });
}

test("template cloning keeps the source and later default values intact", () => {
  const source = document.getElementById("task-dialog");
  const before = source.innerHTML;
  const first = new JSDOM(renderTemplate("task-dialog", (root) => setValue(root, "taskId", "first-task")));
  const second = new JSDOM(renderTemplate("task-dialog"));
  assert.equal(first.window.document.querySelector('[name="taskId"]').value, "first-task");
  assert.equal(second.window.document.querySelector('[name="taskId"]').value, "");
  assert.equal(source.innerHTML, before);
  first.window.close();
  second.window.close();
});

test("field labels and values retain special characters without creating markup", () => {
  const value = '<img src=x onerror="bad()"> & "quoted"';
  const html = field("Name & <label>", "productName", value, { type: "text", required: "" });
  const dom = new JSDOM(html);
  const input = dom.window.document.querySelector("input");
  assert.equal(input.value, value);
  assert.equal(input.required, true);
  assert.equal(dom.window.document.querySelector("label").textContent, "Name & <label>");
  assert.equal(dom.window.document.querySelectorAll("img, script").length, 0);
  dom.window.close();
});

test("text insertion treats product and scenario names as text, not HTML", () => {
  const value = '<b>Not a tag</b> & "still text"';
  const html = renderTemplate("mission-result-table-warning-text", (root) => replaceText(root, '[data-view="warning-text"]', value));
  const dom = new JSDOM(html);
  assert.equal(dom.window.document.querySelector("small").textContent, value);
  assert.equal(dom.window.document.querySelectorAll("b").length, 0);
  dom.window.close();
});

test("scenario form defaults serialize selected types and the read-only away multiplier", () => {
  const dom = new JSDOM(renderScenarioFields({ scenarioType: "away", label: "Travel & rest", start: "2026-12-10", end: "2026-12-12", multiplier: 4 }));
  assert.equal(dom.window.document.querySelector('[name="scenarioType"]').value, "away");
  assert.equal(dom.window.document.querySelector('[name="label"]').value, "Travel & rest");
  assert.equal(dom.window.document.querySelector('[name="multiplier"]').value, "0");
  assert.equal(dom.window.document.querySelector('[name="multiplier"]').readOnly, true);
  dom.window.close();
});

test("a missing HTML template fails explicitly instead of silently rendering an empty page", () => {
  assert.throws(() => renderTemplate("no-such-template"), { message: "Missing HTML template: no-such-template" });
});
