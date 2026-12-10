import { isISODate } from "./engine.js?v=0.4.30";
import { readPreferenceSelections } from "./preference-options.js?v=0.4.30";
import { renderPreferenceImpact } from "./preference-impact.js?v=0.4.30";

export function installPreferences(app) {
  let active = "household";

  function render(focusTab = false) {
    const workspace = document.getElementById("preferencesWorkspace");
    if (!workspace) return;
    for (const tab of workspace.querySelectorAll("[data-preference-tab]")) {
      const selected = tab.dataset.preferenceTab === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
      if (selected && focusTab) tab.focus({ preventScroll: true });
    }
    document.getElementById("settingsForm").hidden = active === "routines";
    updateImpact();
    app.onLayout?.();
  }

  function updateImpact() {
    const form = document.getElementById("settingsForm");
    const container = document.getElementById("preferenceImpact");
    if (!form || !container || !app.getState) return;
    const state = structuredClone(app.getState());
    const data = new FormData(form);
    const priorSize = state.prefs.householdSize || 1;
    for (const key of ["householdSize", "horizon", "lead", "shoppingFrequency", "shoppingDay", "priceWeight", "needWeight", "preferenceWeight", "ecoWeight"]) {
      const value = Number(data.get(key));
      if (!Number.isFinite(value)) return;
      state.prefs[key] = value;
    }
    if (state.prefs.householdSize < 1 || state.prefs.horizon < 1 || state.prefs.horizon > 90 || state.prefs.lead < 0 || state.prefs.lead > 14 || state.prefs.shoppingFrequency < 1 || state.prefs.shoppingFrequency > 30) return;
    const date = String(data.get("nextShoppingDate"));
    if (!isISODate(date)) return;
    state.prefs.nextShoppingDate = date;
    state.prefs.budget = Math.round(Number(data.get("budget")) * 100);
    state.prefs.monthlyBudget = Math.round(Number(data.get("monthlyBudget")) * 100);
    if (![state.prefs.budget, state.prefs.monthlyBudget].every((value) => Number.isInteger(value) && value >= 0 && value <= 20000)) return;
    state.prefs.mode = String(data.get("mode"));
    state.prefs.fragranceFree = data.has("fragranceFree");
    state.prefs.ecoPackaging = data.has("ecoPackaging");
    Object.assign(state.prefs, readPreferenceSelections(state, data));
    for (const category of state.categories) {
      if (!category.observations?.length && !category.history.length)
        category.daily *= state.prefs.householdSize / priorSize;
    }
    const opened = container.querySelector("details")?.open;
    container.innerHTML = renderPreferenceImpact(state);
    if (opened) container.querySelector("details").open = true;
    app.refreshDetails?.();
  }

  function settingsChanged(event) {
    if (!(event.target instanceof Element) || !event.target.closest("#settingsForm")) return;
    const field = event.target;
    if (field.type === "range" || field.name === "ecoPackaging") {
      document.querySelector('#settingsForm [name="mode"]').value = "balanced";
      const hint = document.getElementById("weightModeHint");
      if (hint) hint.textContent = "Custom weights active. Firm filters, budget and stock coverage still come first; unknown packaging receives no bonus.";
    }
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
    const workspace = document.getElementById("preferencesWorkspace");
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
    if (!snapshot || !document.getElementById("preferencesWorkspace")) return;
    let target = snapshot.id && document.getElementById(snapshot.id);
    const form = document.getElementById(snapshot.form);
    if (!target && form) {
      target = snapshot.submit ? form.querySelector('[type="submit"]')
        : [...form.elements].find((field) => field.name === snapshot.name &&
          (snapshot.value === null || field.value === snapshot.value));
    }
    if (target) reveal(target);
    else target = document.getElementById(`preference-tab-${active}`);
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
