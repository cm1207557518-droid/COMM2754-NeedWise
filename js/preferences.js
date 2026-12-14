import { catalogue, availableBudget, nextShoppingDate, recommendationCatalogue } from "./household.js";
import { validNumber, isISODate, money, productCheck, todayISO } from "./engine.js";
import {
  byId,
  formText,
  renderTemplate,
  replaceText,
  modeLabels,
  replaceContent,
  setAttributes,
  setValue,
  workspaceTabs,
  workspacePager,
  view,
  optionMarkup,
} from "./ui.js";
import { scenarioType, renderScenarioFields } from "./calendar.js";

// Keep saved choices when a product is later removed from the catalogue.
function choiceValues(values, saved) {
  const choices = new Map();
  for (const value of [...saved, ...values]) {
    if (typeof value !== "string" || !value.trim()) continue;
    const label = value.trim();
    const key = label.toLowerCase();
    if (!choices.has(key)) choices.set(key, label);
  }
  return [...choices.values()].sort((a, b) => a.localeCompare(b));
}

function preferenceOptions(state) {
  const products = catalogue(state);
  const brands = products.map((product) => product.brand);
  const ingredients = products.flatMap((product) => product.ingredients);
  return {
    preferredBrands: choiceValues(brands, state.prefs.preferredBrands ?? []),
    excludedBrands: choiceValues(brands, state.prefs.excludedBrands ?? []),
    excludedIngredients: choiceValues(ingredients, state.prefs.excludedIngredients ?? []),
  };
}

function readPreferenceSelections(state, data) {
  const options = preferenceOptions(state);
  const selections = {};
  for (const name of Object.keys(options)) {
    const values = data.getAll(name);
    if (values.some((value) => !options[name].includes(value))) {
      throw new Error("Please choose brands and ingredients from the lists.");
    }
    selections[name] = [...new Set(values)];
  }
  return selections;
}

// 预览和保存使用同一套设置，避免两边算出不同的预算和用量。
export function updatePreferences(state, data) {
  const budget = Math.round(Number(data.get("budget")) * 100);
  const monthlyBudget = Math.round(Number(data.get("monthlyBudget")) * 100);
  const householdSize = Number(data.get("householdSize"));
  const horizon = Number(data.get("horizon"));
  const lead = Number(data.get("lead"));
  const shoppingDay = Number(data.get("shoppingDay"));
  const shoppingFrequency = Number(data.get("shoppingFrequency"));
  const nextShoppingDate = formText(data, "nextShoppingDate");

  if (
    !validNumber(budget, 0, 20000, true) ||
    !validNumber(monthlyBudget, 0, 20000, true) ||
    !validNumber(householdSize, 1, 20, true) ||
    !validNumber(horizon, 1, 90, true) ||
    !validNumber(lead, 0, 14, true) ||
    !validNumber(shoppingDay, -1, 6, true) ||
    !validNumber(shoppingFrequency, 1, 30, true) ||
    !isISODate(nextShoppingDate)
  ) {
    return false;
  }

  // 有实际用量记录时，以记录为准，不再按人数成倍调整。
  const sizeChange = householdSize / (state.prefs.householdSize || 1);
  state.prefs = {
    ...state.prefs,
    budget,
    monthlyBudget,
    householdSize,
    horizon,
    lead,
    shoppingDay,
    shoppingFrequency,
    nextShoppingDate,
    fragranceFree: data.has("fragranceFree"),
    ecoPackaging: data.has("ecoPackaging"),
    ...readPreferenceSelections(state, data),
  };
  for (const item of state.categories) {
    if (!item.observations?.length && !item.history.length) {
      item.daily *= sizeChange;
    }
  }
  return true;
}

function renderPreferenceImpact(state) {
  const prefs = state.prefs;
  const products = recommendationCatalogue(state);
  const matching = products.filter((product) => productCheck(product, prefs).status === "Match").length;
  const budget = money(availableBudget(state));
  const visit = new Date(`${nextShoppingDate(state)}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return renderTemplate("preference-impact", (root) => {
    replaceText(root, "mode", modeLabels[prefs.mode] || "Minimal waste");
    replaceText(root, "summary-budget", budget);
    replaceText(root, "summary-matching", matching);
    replaceText(root, "budget", budget);
    replaceText(root, "visit", visit);
    replaceText(root, "matching", matching);
  });
}

// 家庭、预算和商品偏好
function preferenceGroup(topic, title, content) {
  return renderTemplate("preferences-group", (root) => {
    view(root, "preference-group").setAttribute("aria-labelledby", "preference-group-" + topic);
    view(root, "heading").setAttribute("id", "preference-group-" + topic);
    view(root, "illustration").setAttribute("src", "./images/preference-" + topic + ".svg");
    replaceText(root, "title", title);
    replaceContent(root, "fields", content);
  });
}

function choiceDropdown(label, name, values, selected) {
  const selectedNames = new Set(selected.map((item) => item.trim().toLowerCase()));
  return renderTemplate("preferences-picker", (root) => {
    view(root, "label-container").setAttribute("id", name + "Label");
    view(root, "picker").setAttribute("aria-labelledby", name + "Label " + name + "Prompt");
    view(root, "selected-container").setAttribute("id", name + "Prompt");
    view(root, "preference-options").setAttribute("aria-labelledby", name + "Label");
    replaceText(root, "label", label);
    replaceText(root, "selected-names", selected.length ? selected.join(", ") : "Choose from the list");
    replaceContent(
      root,
      "checkboxes",
      values
        .map((value) =>
          renderTemplate("preferences-option", (root) => {
            const input = view(root, "checkbox");
            input.name = name;
            input.value = value;
            input.toggleAttribute("checked", selectedNames.has(value.toLowerCase()));

            replaceText(root, "option-label", value);
          }),
        )
        .join("") || renderTemplate("preferences-no-options"),
    );
  });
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
    renderTemplate("preferences-household", (root) => {
      setValue(root, "monthlyBudget", (prefs.monthlyBudget ?? 3500) / 100);
      setValue(root, "budget", prefs.budget / 100);
      setValue(root, "householdSize", prefs.householdSize || 1);
    }),
  );
  const shopping = preferenceGroup(
    "shopping",
    "Shopping rhythm",
    renderTemplate("preferences-schedule", (root) => {
      view(root, "any-day").toggleAttribute(
        "selected",
        prefs.shoppingDay === -1 || prefs.shoppingDay === undefined,
      );
      setValue(root, "nextShoppingDate", prefs.nextShoppingDate || todayISO());
      root.querySelector('[name="nextShoppingDate"]').setAttribute("min", todayISO());
      setValue(root, "shoppingFrequency", prefs.shoppingFrequency || 7);
      setValue(root, "lead", prefs.lead);
      replaceContent(
        root,
        "weekdays",
        ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
          .map((day, index) => optionMarkup(index, day, prefs.shoppingDay === index))
          .join(""),
      );
      setValue(root, "horizon", prefs.horizon);
    }),
  );
  const products = preferenceGroup(
    "products",
    "Brands & ingredients",
    renderTemplate("preferences-product-filters", (root) => {
      view(root, "fragrance-free").toggleAttribute("checked", prefs.fragranceFree);
      view(root, "eco-packaging").toggleAttribute("checked", prefs.ecoPackaging);
      replaceContent(
        root,
        "preferred-brands",
        choiceDropdown(
          "Preferred brands",
          "preferredBrands",
          options.preferredBrands,
          prefs.preferredBrands || [],
        ),
      );
      replaceContent(
        root,
        "excluded-brands",
        choiceDropdown(
          "Excluded brands",
          "excludedBrands",
          options.excludedBrands,
          prefs.excludedBrands || [],
        ),
      );
      replaceContent(
        root,
        "excluded-ingredients",
        choiceDropdown(
          "Excluded ingredients",
          "excludedIngredients",
          options.excludedIngredients,
          prefs.excludedIngredients || [],
        ),
      );
    }),
  );
  const routineForm = renderTemplate("preferences-scenario-form", (root) => {
    replaceContent(
      root,
      "render-scenario-fields",
      renderScenarioFields({
        start: todayISO(),
        end: todayISO(),
        scenarioType: "custom",
        multiplier: 1,
      }),
    );
    replaceContent(root, "render-routine-shortcut", renderTemplate("routine-shortcut"));
  });
  const routineHistory = renderTemplate("preferences-scenario-history", (root) => {
    setAttributes(view(root, "routine-history"), (prefs.adjustments || []).length ? {} : { hidden: "" });
    replaceContent(
      root,
      "scenario-list",
      (prefs.adjustments || [])
        .map((item) =>
          renderTemplate("preferences-scenario-row", (root) => {
            view(root, "edit-scenario").setAttribute("data-edit-scenario", item.id);
            view(root, "remove-scenario").setAttribute("data-remove-adjustment", item.id);
            replaceText(root, "label", item.label);
            replaceText(root, "start", item.start);
            replaceText(root, "end", item.end);
            replaceText(root, "scenario-type", scenarioType(item));
            replaceText(root, "multiplier", item.multiplier);
          }),
        )
        .join(""),
    );
    replaceContent(root, "workspace-pager", workspacePager("routines", "Scenario pagination"));
    replaceContent(
      root,
      "content",
      (prefs.adjustments || []).length ? "" : renderTemplate("preferences-no-scenarios"),
    );
  });
  const routines = preferenceGroup(
    "routines",
    "Travel & visitors",
    workspaceTabs("routines", [
      { id: "create", label: "Add scenario", content: routineForm },
      { id: "saved", label: "Saved scenarios", content: routineHistory },
    ]),
  );
  return renderTemplate("preferences-panel", (root) => {
    replaceContent(
      root,
      "preference-tabs",
      tabs
        .map(([id, label], index) =>
          renderTemplate("preferences-tab", (root) => {
            setAttributes(view(root, "tab-button"), {
              id: "preference-tab-" + id,
              "data-preference-tab": id,
              "aria-controls": "preference-panel-" + id,
              "aria-selected": index === 0,
              tabindex: index === 0 ? 0 : -1,
            });
            replaceText(root, "tab-label", label);
          }),
        )
        .join(""),
    );
    replaceContent(root, "household-settings", household);
    replaceContent(root, "shopping-settings", shopping);
    replaceContent(
      root,
      "workspace-pager",
      workspacePager("household-settings", "Household and shopping settings pagination"),
    );
    replaceContent(root, "product-settings", products);
    replaceContent(root, "impact-preview", renderPreferenceImpact(state));
    replaceContent(root, "routine-settings", routines);
  });
}

// 修改偏好时预览对购物清单的影响
export function installPreferences(app) {
  let active = "household";

  function render(focusTab = false) {
    const workspace = byId("preferencesWorkspace");
    if (!workspace) return;
    for (const tab of workspace.querySelectorAll("[data-preference-tab]")) {
      const selected = tab.dataset.preferenceTab === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = !selected;
      if (selected && focusTab) tab.focus({ preventScroll: true });
    }
    byId("settingsForm").hidden = active === "routines";
    updateImpact();
    app.onLayout?.();
  }

  function updateImpact() {
    const form = byId("settingsForm");
    const container = byId("preferenceImpact");
    if (!form || !container || !app.getState) return;
    const state = structuredClone(app.getState());
    if (!updatePreferences(state, new FormData(form))) return;
    const opened = container.querySelector("details")?.open;
    container.innerHTML = renderPreferenceImpact(state);
    if (opened) container.querySelector("details").open = true;
    app.refreshDetails?.();
  }

  function settingsChanged(event) {
    if (!(event.target instanceof Element) || !event.target.closest("#settingsForm")) return;
    updateImpact();
  }

  document.addEventListener("input", settingsChanged);
  document.addEventListener("change", settingsChanged);

  function reveal(element) {
    const panel = element?.closest(".preference-tabpanel");
    if (!panel) return;
    active = panel.id.replace("preference-panel-", "");
    render();
    app.reveal?.(element);
  }

  function validate(form) {
    // Hidden panels keep their fields in FormData; reveal errors before focus.
    const invalid = [...form.elements].find((field) => field.willValidate && !field.validity.valid);
    if (!invalid) return true;
    reveal(invalid);
    invalid.focus();
    invalid.reportValidity();
    return false;
  }

  function captureFocus() {
    const workspace = byId("preferencesWorkspace");
    const element = document.activeElement;
    if (!workspace?.contains(element)) return null;
    return {
      form: element.form?.id,
      name: element.name,
      value: ["checkbox", "radio"].includes(element.type) ? element.value : null,
      id: element.id,
      submit: element.type === "submit",
    };
  }

  function restoreFocus(snapshot) {
    if (!snapshot || !byId("preferencesWorkspace")) return;
    let target = snapshot.id && byId(snapshot.id);
    const form = byId(snapshot.form);
    if (!target && form) {
      target = snapshot.submit
        ? form.querySelector('[type="submit"]')
        : [...form.elements].find(
            (field) =>
              field.name === snapshot.name && (snapshot.value === null || field.value === snapshot.value),
          );
    }
    if (target) reveal(target);
    else target = byId(`preference-tab-${active}`);
    target?.focus({ preventScroll: true });
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest("[data-preference-tab]");
    if (!tab || tab.disabled || !app.canNavigate()) return;
    event.preventDefault();
    active = tab.dataset.preferenceTab;
    render();
  });

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element) || !app.canNavigate()) return;
    const tab = event.target.closest("[data-preference-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [...tab.parentElement.querySelectorAll("[data-preference-tab]")];
    let index = tabs.indexOf(tab);
    if (event.key === "Home") index = 0;
    else if (event.key === "End") index = tabs.length - 1;
    else index = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    active = tabs[index].dataset.preferenceTab;
    render(true);
  });

  return { render, reveal, validate, captureFocus, restoreFocus, updateImpact };
}
