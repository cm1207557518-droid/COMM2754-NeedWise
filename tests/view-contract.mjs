import { JSDOM } from "jsdom";
import { initialState } from "../src/storage.js";
import { renderPage } from "../src/views.js";
import {
  startMission,
  missionChecks,
  confirmMissionCheck,
  prepareMission,
  startMissionShopping,
  setMissionUnavailable,
  finishMission,
} from "../src/mission.js";

export function withFixedDate(action) {
  const OriginalDate = globalThis.Date;
  globalThis.Date = class extends OriginalDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-10T12:00:00Z"]));
    }
    static now() {
      return new OriginalDate("2026-12-10T12:00:00Z").getTime();
    }
  };
  try {
    return action();
  } finally {
    globalThis.Date = OriginalDate;
  }
}

export function viewCases() {
  const state = initialState();
  state.prefs.nextShoppingDate = "2026-12-13";
  state.categories.forEach((category) => {
    category.stockDate = "2026-12-10";
  });
  const cases = [];
  const calendar = {
    date: "2026-12-10",
    month: "2026-12",
    categoryId: state.categories[0].id,
    view: "week",
    includePlan: true,
  };
  function add(name, page, data = state) {
    cases.push({ name, html: renderPage(page, data, "", calendar) });
  }
  for (const page of [
    "dashboard",
    "settings",
    "inventory",
    "lookup",
    "calendar",
    "shopping",
  ])
    add(page, page);
  const empty = structuredClone(state);
  empty.categories = [];
  for (const page of ["inventory", "lookup", "calendar"])
    add(`${page}-empty`, page, empty);
  startMission(state);
  add("shop-checking", "shopping");
  for (const check of missionChecks(state))
    confirmMissionCheck(state, check.categoryId);
  add("shop-checked", "shopping");
  prepareMission(state);
  add("shop-ready", "shopping");
  startMissionShopping(state);
  add("shop-shopping", "shopping");
  for (const item of state.mission.plan)
    setMissionUnavailable(state, item.categoryId);
  add("shop-unavailable", "shopping");
  finishMission(state);
  add("shop-completed", "shopping");
  return cases;
}

// Compare the entire DOM contract, not incidental HTML whitespace or quoting.
// Text, element order, attributes and live form defaults are all preserved.
export function domContract(html) {
  const dom = new JSDOM(`<body>${html}</body>`);
  function read(node) {
    if (node.nodeType === 3) {
      const text = node.textContent.replace(/\s+/g, " ").trim();
      return text || null;
    }
    if (node.nodeType !== 1) return null;
    const attributes = [...node.attributes]
      .filter(
        ({ name }) =>
          !["value", "checked", "selected"].includes(name) &&
          !name.startsWith("data-view"),
      )
      .map(({ name, value }) => [
        name,
        [
          "hidden",
          "disabled",
          "required",
          "readonly",
          "novalidate",
          "autofocus",
          "muted",
          "playsinline",
        ].includes(name)
          ? ""
          : value,
      ])
      .sort(([a], [b]) => a.localeCompare(b));
    const result = {
      tag: node.localName,
      attributes,
      children: [...node.childNodes].map(read).filter(Boolean),
    };
    if (["input", "select", "textarea"].includes(node.localName))
      result.value = node.value;
    if (node.localName === "input" && ["checkbox", "radio"].includes(node.type))
      result.checked = node.checked;
    return result;
  }
  const result = [...dom.window.document.body.children].map(read);
  dom.window.close();
  return result;
}
