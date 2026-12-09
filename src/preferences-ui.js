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
  }

  function reveal(element) {
    const panel = element?.closest(".preference-tabpanel");
    if (!panel) return;
    active = panel.id.replace("preference-panel-", "");
    render();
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

  return { render, reveal, validate, captureFocus, restoreFocus };
}
