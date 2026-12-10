import {
  replaceContent,
  renderTemplate,
  setAttributes,
  replaceText,
  setValue,
} from "./dom.js?v=0.4.36";
import { renderRoutineShortcut } from "./capture-view.js?v=0.4.36";
import { todayISO } from "./engine.js?v=0.4.36";
import { preferenceOptions } from "./preference-options.js?v=0.4.36";
import { scenarioType } from "./scenarios.js?v=0.4.36";
import { renderScenarioFields } from "./scenarios-view.js?v=0.4.36";
import { renderPreferenceImpact } from "./preference-impact.js?v=0.4.36";
import { escapeHtml } from "./ui.js?v=0.4.36";
import { workspaceTabs, workspacePager } from "./workspace-view.js?v=0.4.36";

function preferenceGroup(topic, title, content) {
  return renderTemplate(
    "preferences-preference-group-preference-group",
    (root) => {
      root
        .querySelector('[data-view="preference-group"]')
        .setAttribute("aria-labelledby", "preference-group-" + topic);
      root
        .querySelector('[data-view="h2"]')
        .setAttribute("id", "preference-group-" + topic);
      root
        .querySelector('[data-view="img"]')
        .setAttribute("src", "./images/preference-" + topic + ".svg");
      replaceText(root, '[data-view="h2-2"]', title);
      replaceContent(root, '[data-view="preference-group-2"]', content);
    },
  );
}

function choiceDropdown(label, name, values, selected) {
  return renderTemplate(
    "preferences-choice-dropdown-preference-field",
    (root) => {
      root
        .querySelector('[data-view="span"]')
        .setAttribute("id", name + "Label");
      root
        .querySelector('[data-view="summary"]')
        .setAttribute("aria-labelledby", name + "Label " + name + "Prompt");
      root
        .querySelector('[data-view="span-2"]')
        .setAttribute("id", name + "Prompt");
      root
        .querySelector('[data-view="preference-options"]')
        .setAttribute("aria-labelledby", name + "Label");
      replaceText(root, '[data-view="span-3"]', label);
      replaceContent(
        root,
        '[data-view="span-4"]',
        selected.length
          ? escapeHtml(selected.join(", "))
          : "Choose from the list",
      );
      replaceContent(
        root,
        '[data-view="preference-options-2"]',
        values
          .map((value) =>
            renderTemplate(
              "preferences-choice-dropdown-preference-option",
              (root) => {
                setAttributes(root, '[data-view="input"]', {
                  name: name,
                  value: value,
                });
                setAttributes(
                  root,
                  '[data-view="input"]',
                  selected.some(
                    (item) => item.trim().toLowerCase() === value.toLowerCase(),
                  )
                    ? { checked: "" }
                    : {},
                );
                replaceText(root, '[data-view="span"]', value);
              },
            ),
          )
          .join("") || renderTemplate("preferences-choice-dropdown-muted"),
      );
    },
  );
}

export function renderPreferences(state) {
  const prefs = state.prefs;
  const options = preferenceOptions(state);
  const tabs = [
    ["household", "Household"],
    ["products", "Products"],
    ["routines", "Scenarios"],
  ];
  const household = preferenceGroup(
    "household",
    "Household & budget",
    renderTemplate("preferences-preferences-formgrid-3", (root) => {
      setValue(root, "monthlyBudget", (prefs.monthlyBudget ?? 3500) / 100);
      setValue(root, "budget", prefs.budget / 100);
      setValue(root, "householdSize", prefs.householdSize || 1);
    }),
  );
  const shopping = preferenceGroup(
    "shopping",
    "Shopping rhythm",
    renderTemplate("preferences-preferences-formgrid-2", (root) => {
      setAttributes(
        root,
        '[data-view="option"]',
        prefs.shoppingDay === -1 || prefs.shoppingDay === undefined
          ? { selected: "" }
          : {},
      );
      setValue(root, "nextShoppingDate", prefs.nextShoppingDate || todayISO());
      setAttributes(root, '[name="nextShoppingDate"]', { min: todayISO() });
      setValue(root, "shoppingFrequency", prefs.shoppingFrequency || 7);
      setValue(root, "lead", prefs.lead);
      replaceContent(
        root,
        '[data-view="select"]',
        [
          "Sunday",
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ]
          .map((day, index) =>
            renderTemplate("preferences-preferences-option", (root) => {
              root
                .querySelector('[data-view="option"]')
                .setAttribute("value", index);
              setAttributes(
                root,
                '[data-view="option"]',
                prefs.shoppingDay === index ? { selected: "" } : {},
              );
              root.querySelector('[data-view="option"]').textContent = day;
            }),
          )
          .join(""),
      );
      setValue(root, "horizon", prefs.horizon);
    }),
  );
  const products = preferenceGroup(
    "products",
    "Brands & ingredients",
    renderTemplate("preferences-preferences-formgrid", (root) => {
      setAttributes(
        root,
        '[data-view="fragrance-free"]',
        prefs.fragranceFree ? { checked: "" } : {},
      );
      setAttributes(
        root,
        '[data-view="eco-packaging"]',
        prefs.ecoPackaging ? { checked: "" } : {},
      );
      replaceContent(
        root,
        '[data-view="formgrid"]',
        choiceDropdown(
          "Preferred brands",
          "preferredBrands",
          options.preferredBrands,
          prefs.preferredBrands || [],
        ),
      );
      replaceContent(
        root,
        '[data-view="formgrid-2"]',
        choiceDropdown(
          "Excluded brands",
          "excludedBrands",
          options.excludedBrands,
          prefs.excludedBrands || [],
        ),
      );
      replaceContent(
        root,
        '[data-view="formgrid-3"]',
        choiceDropdown(
          "Excluded ingredients",
          "excludedIngredients",
          options.excludedIngredients,
          prefs.excludedIngredients || [],
        ),
      );
    }),
  );
  const routineForm = renderTemplate(
    "preferences-preferences-notice",
    (root) => {
      replaceContent(
        root,
        '[data-view="render-scenario-fields"]',
        renderScenarioFields({
          start: todayISO(),
          end: todayISO(),
          scenarioType: "custom",
          multiplier: 1,
        }),
      );
      replaceContent(
        root,
        '[data-view="render-routine-shortcut"]',
        renderRoutineShortcut(),
      );
    },
  );
  const routineHistory = renderTemplate(
    "preferences-preferences-routine-history",
    (root) => {
      setAttributes(
        root,
        '[data-view="routine-history"]',
        (prefs.adjustments || []).length ? {} : { hidden: "" },
      );
      replaceContent(
        root,
        '[data-view="scenario-list"]',
        (prefs.adjustments || [])
          .map((item) =>
            renderTemplate("preferences-preferences-line", (root) => {
              root
                .querySelector('[data-view="secondary"]')
                .setAttribute("data-edit-scenario", item.id);
              root
                .querySelector('[data-view="secondary-2"]')
                .setAttribute("data-remove-adjustment", item.id);
              replaceText(root, '[data-view="label"]', item.label);
              replaceText(root, '[data-view="start"]', item.start);
              replaceText(root, '[data-view="end"]', item.end);
              replaceText(root, '[data-view="small"]', scenarioType(item));
              replaceText(root, '[data-view="multiplier"]', item.multiplier);
            }),
          )
          .join(""),
      );
      replaceContent(
        root,
        '[data-view="workspace-pager"]',
        workspacePager("routines", "Scenario pagination"),
      );
      replaceContent(
        root,
        '[data-view="content"]',
        (prefs.adjustments || []).length
          ? ""
          : renderTemplate("preferences-preferences-muted"),
      );
    },
  );
  const routines = preferenceGroup(
    "routines",
    "Travel & visitors",
    workspaceTabs("routines", [
      { id: "create", label: "Add scenario", content: routineForm },
      { id: "saved", label: "Saved scenarios", content: routineHistory },
    ]),
  );
  return renderTemplate("preferences-preferences-panel", (root) => {
    replaceContent(
      root,
      '[data-view="preference-tabs"]',
      tabs
        .map(([id, label], index) =>
          renderTemplate(
            "preferences-preferences-preference-tab-dynamic",
            (root) => {
              setAttributes(root, '[data-view="button"]', {
                id: "preference-tab-" + id,
                "data-preference-tab": id,
                "aria-controls": "preference-panel-" + id,
                "aria-selected": index === 0,
                tabindex: index === 0 ? 0 : -1,
              });
              replaceText(root, '[data-view="button-2"]', label);
            },
          ),
        )
        .join(""),
    );
    replaceContent(root, '[data-view="preference-groups"]', household);
    replaceContent(root, '[data-view="preference-groups-2"]', shopping);
    replaceContent(
      root,
      '[data-view="workspace-pager"]',
      workspacePager(
        "household-settings",
        "Household and shopping settings pagination",
      ),
    );
    replaceContent(root, '[data-view="preference-groups-3"]', products);
    replaceContent(
      root,
      '[data-view="render-preference-impact"]',
      renderPreferenceImpact(state),
    );
    replaceContent(root, '[data-view="preference-tabpanel"]', routines);
  });
}
