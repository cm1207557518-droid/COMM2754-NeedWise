export function installCalendarDetails(app) {
  let visible = false;
  let tab = "stock";
  let origin = null;
  const getDialog = () => document.getElementById("calendarDateDialog");

  function selectTab(next, focus = false) {
    const dialog = getDialog();
    if (!dialog || !["stock", "scenarios", "purchases"].includes(next)) return;
    tab = next;
    const title = document.getElementById("calendarDateTitle");
    title.textContent =
      tab === "stock"
        ? title.dataset.stockTitle
        : tab === "scenarios"
          ? "Scenarios on this date"
          : "Purchases on this date";
    dialog.querySelectorAll("[data-calendar-tab]").forEach((button) => {
      const selected = button.dataset.calendarTab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
      if (selected && focus) button.focus({ preventScroll: true });
    });
  }

  function restoreOrigin() {
    const buttons = [...document.querySelectorAll("[data-calendar-date]")];
    const sameDate = buttons.filter((button) => button.dataset.calendarDate === origin?.date);
    const target = origin?.element.isConnected
      ? origin.element
      : buttons.find(
          (button) =>
            button.dataset.calendarDate === origin?.date &&
            button.matches(".calendar-day") === origin.inGrid,
        ) || sameDate.find((button) => button.matches(".calendar-day"));
    target?.focus({ preventScroll: true });
  }

  function close(dialog = getDialog()) {
    if (!app.canInteract()) return;
    visible = false;
    dialog?.close();
    restoreOrigin();
  }

  function render() {
    if (app.getPage() !== "calendar") {
      visible = false;
      origin = null;
      return;
    }
    const dialog = getDialog();
    if (!visible || !dialog) return;
    dialog.oncancel = (event) => {
      event.preventDefault();
      close(dialog);
    };
    dialog.onclose = () => {
      // Saves replace the old dialog before its native close event is queued.
      if (!dialog.isConnected || dialog.open) return;
      visible = false;
      restoreOrigin();
    };
    selectTab(tab);
    dialog.showModal();
    dialog.querySelector("[data-close-calendar]").focus({ preventScroll: true });
  }

  function open(button) {
    if (!app.canInteract()) return;
    origin = {
      element: button,
      date: button.dataset.calendarDate,
      inGrid: button.matches(".calendar-day"),
    };
    const options = app.getOptions();
    options.date = origin.date;
    // Adjacent-month cells remain in the current grid rather than changing it.
    if (!origin.inGrid) options.month = options.date.slice(0, 7);
    tab = button.dataset.calendarTabOpen === "purchases" ? "purchases" : "stock";
    visible = true;
    app.render();
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !app.canInteract()) return;
    const button = event.target.closest("[data-calendar-tab], [data-close-calendar]");
    if (!button || button.disabled) return;
    if (button.hasAttribute("data-close-calendar")) close();
    else selectTab(button.dataset.calendarTab, true);
  });
  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element) || !app.canInteract()) return;
    const button = event.target.closest("[data-calendar-tab]");
    if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...getDialog().querySelectorAll("[data-calendar-tab]")];
    let index = tabs.indexOf(button);
    if (event.key === "Home") index = 0;
    else if (event.key === "End") index = tabs.length - 1;
    else index = (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    selectTab(tabs[index].dataset.calendarTab, true);
  });
  return { open, render };
}
