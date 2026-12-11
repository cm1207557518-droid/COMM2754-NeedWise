import {
  renderTemplate,
  replaceContent,
  setAttributes,
  setValue,
} from "./dom.js?v=0.4.42";

import { scenarioType } from "./scenarios.js?v=0.4.42";

function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function renderScenarioFields(item = {}) {
  const type = scenarioType(item);
  const multiplier =
    type === "away" ? 0 : (item.multiplier ?? (type === "visitors" ? 4 : 1));
  const start = item.start || localToday();
  return renderTemplate("scenarios-scenario-fields-input", (root) => {
    root
      .querySelector('[data-view="scenario-id"]')
      .setAttribute("value", item.id || "");
    replaceContent(
      root,
      '[data-view="select"]',
      [
        ["visitors", "Visitors"],
        ["away", "Away"],
        ["custom", "Custom"],
      ]
        .map(([value, label]) =>
          renderTemplate("scenarios-scenario-fields-option", (root) => {
            root
              .querySelector('[data-view="option"]')
              .setAttribute("value", value);
            setAttributes(
              root,
              '[data-view="option"]',
              type === value ? { selected: "" } : {},
            );
            root.querySelector('[data-view="option"]').textContent = label;
          }),
        )
        .join(""),
    );
    setValue(root, "label", item.label || "");
    setValue(root, "start", start);
    setValue(root, "end", item.end || start);
    setValue(root, "multiplier", multiplier);
    setAttributes(root, '[name="multiplier"]', {
      ...(type === "away" ? { readonly: "", "aria-readonly": "true" } : {}),
    });
  });
}
