import { installExperience } from "./experience.js?v=0.4.29";
import { installAssistant } from "./assistant-ui.js?v=0.4.29";
import { installMission } from "./mission-ui.js?v=0.4.29";
import { installInventory } from "./inventory-ui.js?v=0.4.29";
import { installWorkspace } from "./workspace-ui.js?v=0.4.29";
import { installPreferences } from "./preferences-ui.js?v=0.4.29";
import { installProductLookup } from "./lookup-ui.js?v=0.4.29";
import { installScenarios, syncScenarioType } from "./scenarios-ui.js?v=0.4.29";
import { readScenario } from "./scenarios.js?v=0.4.29";
import { renderScenarioDialog } from "./calendar-view.js?v=0.4.29";
import { installCalendarDetails } from "./calendar-ui.js?v=0.4.29";
import { buildTaskCalendar } from "./calendar.js?v=0.4.29";
import { addDays, todayISO, money, totals } from "./engine.js?v=0.4.29";
import {
  catalogue,
  currentPlan,
  taskList,
  dueTasks,
  recordStock,
  taskPurchase,
  completeTask,
} from "./household.js?v=0.4.29";
import { startScanner, stopScanner, scanBarcodeImage } from "./scanner.js?v=0.4.29";
import { sameBarcode } from "./lookup-view.js?v=0.4.29";
import { initialState, load, save, StorageConflictError } from "./storage.js?v=0.4.29";
import { pageLabels, renderPage, renderPageNavigation } from "./views.js?v=0.4.29";
import { renderCaptureDialogs } from "./lookup-view.js?v=0.4.29";
import { readPreferenceSelections } from "./preference-options.js?v=0.4.29";
let state = initialState();
let page = "dashboard";
let message = "";
let error = false;
let lookupId = null;
let savePending = false;
let storageReady = false;
let startupWarning = "";
let conflictPending = false;
let formDirty = false;
let refreshPending = false;
let experience = null;
let assistant = null;
let mission = null;
let inventory = null;
let preferences = null;
let productLookup = null;
let calendarDetails = null;
let workspace = null;
let lastRenderedDate = todayISO();
let dismissedReminderKey = "";
let captureSession = 0;
const calendarOptions = {
  date: todayISO(),
  month: todayISO().slice(0, 7),
  categoryId: "",
  view: "month",
  includePlan: true,
};
let updateChannel = null;
try {
  if (typeof BroadcastChannel === "function") {
    updateChannel = new BroadcastChannel("needwise-updates");
  }
} catch {
  // Returning to the page still checks for updates if messaging is unavailable.
}
function getElement(id) {
  return document.getElementById(id);
}
function escapeStatus(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}
// Dismissing a reminder changes this session's display, never a purchase record.
function reminderKey(reminders) {
  return JSON.stringify([
    todayISO(),
    reminders.map((task) => [task.id, task.date, task.productId, task.count]).sort(),
  ]);
}
// Saving one workspace form must keep unfinished entries in the other panel.
function workspaceDrafts(submittedForm = "") {
  const captureOpen = document.querySelector("#barcodeDialog[open], #receiptDialog[open]");
  return [...document.querySelectorAll("#content form[id]")].flatMap((form) => {
    if (form.closest("dialog") || form.id === submittedForm) return [];
    if (!captureOpen && !["missionForm", "weeklyPlanForm", "assistantForm", "settingsForm", "adjustmentForm", "routineSentenceForm"].includes(form.id)) return [];
    const fields = [...form.querySelectorAll("input[name], select[name], textarea[name]")]
      .filter((field) => field.type !== "file");
    const changed = fields.filter((field) => {
      if (["checkbox", "radio"].includes(field.type))
        return field.checked !== field.defaultChecked;
      if (field instanceof HTMLSelectElement) {
        const original = [...field.options].find((option) => option.defaultSelected) || field.options[0];
        return field.value !== original?.value;
      }
      return field.value !== field.defaultValue;
    });
    if (!changed.length) return [];
    return [
      {
        id: form.id,
        routineNotice: form.id === "adjustmentForm" && !getElement("routineDraft")?.hidden
          ? getElement("routineDraft")?.textContent : "",
        values: changed.map((field) => ({
          name: field.name,
          value: field.value,
          checked: ["checkbox", "radio"].includes(field.type) ? field.checked : null,
        })),
      },
    ];
  });
}
function restoreWorkspaceDrafts(drafts) {
  for (const draft of drafts) {
    if (!getElement(draft.id)) continue;
    const fields = [...getElement(draft.id).querySelectorAll("input[name], select[name], textarea[name]")];
    for (const value of draft.values) {
      const field = fields.find((field) => field.name === value.name &&
        (value.checked === null || field.value === value.value));
      if (!field) continue;
      if (value.checked === null) field.value = value.value;
      else field.checked = value.checked;
      if (field.type === "range") {
        const output = getElement(field.name + "Value");
        if (output) output.textContent = field.value;
      }
    }
    getElement(draft.id).querySelectorAll(".preference-picker").forEach(updatePreferenceSummary);
    if (draft.routineNotice && getElement("routineDraft")) {
      getElement("routineDraft").hidden = false;
      getElement("routineDraft").textContent = draft.routineNotice;
    }
    if (draft.id === "weeklyPlanForm") experience.updateWeeklyPreview();
    if (draft.id !== "assistantForm") formDirty = true;
  }
  preferences?.updateImpact();
}
function updatePreferenceSummary(picker) {
  const selected = [...picker.querySelectorAll("input:checked")].map((input) => input.value);
  picker.querySelector("span[id$='Prompt']").textContent =
    selected.join(", ") || "Choose from the list";
}
function hasOpenEditor() {
  return (
    Boolean(document.querySelector("dialog[open]:not(#calendarDateDialog):not(.workspace-detail-dialog)")) ||
    formDirty ||
    workspaceDrafts().length > 0 ||
    Boolean(experience?.hasDraft()) ||
    Boolean(assistant?.hasDraft())
  );
}
function markConflict() {
  conflictPending = true;
  error = true;
  message =
    "Another tab saved newer changes. Your entries are still here, but have not been saved. Load the latest data before editing again.";
  showStatus();
}
function showStatus() {
  const reloadButton = conflictPending
    ? '<button class="secondary" type="button" data-reload-latest>Load latest data</button>'
    : "";
  const statusMessage = message
    ? `<div class="status ${error ? "error" : ""}"><span>${escapeStatus(message)}</span>${reloadButton}${experience?.undoMarkup() || ""}</div>`
    : "";
  getElement("status").innerHTML =
    (startupWarning
      ? `<div class="status error">${escapeStatus(startupWarning)}</div>`
      : "") + statusMessage;
  document.querySelectorAll("dialog").forEach((dialog) => {
    let dialogStatus = dialog.querySelector(
      ".dialog-status, #inventorySaveStatus",
    );
    if (!dialogStatus) {
      dialogStatus = document.createElement("div");
      dialogStatus.className = "dialog-status";
      dialogStatus.setAttribute("role", "status");
      const heading =
        dialog.querySelector(".assistant-conversation-head, .dialog-header") ||
        dialog.querySelector("h2");
      heading?.after(dialogStatus);
    }
    dialogStatus.innerHTML = `<span>${escapeStatus(message)}</span>${reloadButton}`;
    dialogStatus.hidden = !message;
    dialogStatus.className = `dialog-status status ${error ? "error" : ""}`;
  });
  getElement("content").setAttribute("aria-busy", String(savePending));
  const dataForms =
    "#inventoryForm, #settingsForm, #recordForm, #taskForm, #productForm, #adjustmentForm, #scenarioForm, #setupForm, #quickStockForm, #receiptReviewForm, #receiptTextForm, #routineSentenceForm, #assistantForm, #assistantBudgetForm, #assistantSetupForm, #missionForm, #weeklyPlanForm";
  document.querySelectorAll("button").forEach((button) => {
    const closesDialog = button.hasAttribute("data-close") || button.hasAttribute("data-close-capture");
    const changesData =
      Boolean(button.closest(dataForms)) ||
      [
        "recordProduct",
        "edit",
        "buy",
        "addItem",
        "deleteItem",
        "record",
        "completeTask",
        "editTask",
        "postponeTask",
        "rejectTask",
        "restoreTask",
        "removeAdjustment",
        "addScenario",
        "editScenario",
        "useScan",
        "queryPublic",
        "quickStock",
        "setupHousehold",
        "undoPlan",
        "assistantAction",
        "assistantPrompt",
        "assistantReceipt",
        "missionAction",
        "missionCheckStock",
        "missionConfirm",
        "missionEdit",
        "missionAvailable",
        "missionUnavailable",
        "openCapture",
      ].some((key) => key in button.dataset) ||
      [
        "planMode",
        "receiptRead",
        "receiptParse",
      ].includes(button.id);
    button.disabled =
      button.hasAttribute("data-unavailable") ||
      savePending ||
      (changesData && !closesDialog && (!storageReady || conflictPending));
  });
  document
    .querySelectorAll(
      `${dataForms
        .split(", ")
        .map(
          (selector) =>
            selector +
            " input, " +
            selector +
            " select, " +
            selector +
            " textarea",
        )
        .join(", ")}, #planMode`,
    )
    .forEach((input) => {
      input.disabled =
        savePending ||
        !storageReady ||
        conflictPending ||
        Boolean(input.closest("[data-quick-fields][hidden]"));
    });
  const reminders = dueTasks(state);
  if (
    reminders.length &&
    storageReady &&
    page !== "dashboard" &&
    reminderKey(reminders) !== dismissedReminderKey
  ) {
    getElement("status").insertAdjacentHTML(
      "beforeend",
      `<div class="due-banner"><span>${page === "inventory" ? `${reminders.length} refill${reminders.length === 1 ? "" : "s"} due` : `${reminders.length} purchase${reminders.length === 1 ? "" : "s"} due. Check actual stock before buying.`}</span><div class="due-actions">${page === "calendar" ? "" : '<button class="text-button" type="button" data-go="calendar">View calendar</button>'}<button class="dismiss-reminders" type="button" data-dismiss-reminders aria-label="Dismiss purchase reminders" title="Dismiss purchase reminders">×</button></div></div>`,
    );
  }
}
function render(animatePage = false) {
  if (["assistant", "about", "lab"].includes(page)) page = "dashboard";
  if (!Object.hasOwn(pageLabels, page)) page = "dashboard";
  getElement("crumb").textContent = pageLabels[page];
  getElement("pageNavigation").innerHTML = renderPageNavigation(page, state);
  const content = getElement("content");
  stopScanner();
  productLookup?.stop();
  captureSession++;
  experience?.stop();
  content.innerHTML = renderPage(page, state, lookupId, calendarOptions) + renderCaptureDialogs(state, lookupId) + (page === "calendar" ? "" : renderScenarioDialog(calendarOptions.date));
  assistant?.render();
  mission?.render();
  preferences?.render();
  lastRenderedDate = todayISO();
  formDirty = false;
  document.querySelectorAll("button[data-page]").forEach((button) => {
    const active = button.dataset.page === page;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  showStatus();
  inventory?.render();
  calendarDetails?.render();
  workspace?.render();
  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animatePage && typeof content.animate === "function" && !reduceMotion) {
    content.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 180, easing: "ease-out" },
    );
  }
}
function go(nextPage) {
  if (nextPage === "assistant") nextPage = "dashboard";
  if (savePending) return;
  if (
    hasOpenEditor() &&
    !confirm("Leave this page and discard unsaved form entries?")
  )
    return;
  if (!conflictPending) {
    message = "";
    error = false;
  }
  page = nextPage;
  location.hash = nextPage;
  render(true);
  getElement("main").focus();
  window.scrollTo(0, 0);
}
// Wait for a committed transaction before showing a successful save.
async function persist(
  next,
  successMessage,
  explicitReset = false,
  submittedForm = "",
) {
  if (savePending || conflictPending || (!storageReady && !explicitReset))
    return false;
  const expectedRevision = state.revision ?? 0;
  const replaceInvalidData = explicitReset && !storageReady;
  const drafts = explicitReset ? [] : workspaceDrafts(submittedForm);
  const planningFocus = mission?.captureFocus();
  const preferenceFocus = preferences?.captureFocus();
  savePending = true;
  message = "Saving changes…";
  error = false;
  showStatus();
  try {
    state = await save(next, expectedRevision, { replaceInvalidData });
    storageReady = true;
    startupWarning = "";
    savePending = false;
    message = successMessage;
    experience?.saved();
    document
      .querySelectorAll("dialog[open]")
      .forEach((dialog) => dialog.close());
    render();
    restoreWorkspaceDrafts(drafts);
    mission?.restoreFocus(planningFocus);
    preferences?.restoreFocus(preferenceFocus);
    try {
      updateChannel?.postMessage({ revision: state.revision });
    } catch {
      // The save has committed; a missing notification must not report failure.
    }
    return true;
  } catch (saveError) {
    savePending = false;
    if (saveError instanceof StorageConflictError) {
      markConflict();
      mission?.restoreFocus(planningFocus);
      preferences?.restoreFocus(preferenceFocus);
      return false;
    }
    message =
      "Save failed. Your previous saved data is unchanged. Please try again; your form entries are still here.";
    error = true;
    showStatus();
    mission?.restoreFocus(planningFocus);
    preferences?.restoreFocus(preferenceFocus);
    return false;
  }
}
// Refresh a quiet page immediately; keep an open form's unsaved entries.
async function refreshFromOtherTab() {
  if (!storageReady || savePending || refreshPending || conflictPending) return;
  refreshPending = true;
  try {
    const latest = await load();
    if ((latest.revision ?? 0) === (state.revision ?? 0)) return;
    if (hasOpenEditor()) {
      markConflict();
      return;
    }
    state = latest;
    message = "Updated with changes saved in another tab.";
    error = false;
    render();
  } catch {
    message =
      "Newer saved data could not be loaded. Reload this page before making more changes.";
    storageReady = false;
    error = true;
    showStatus();
  } finally {
    refreshPending = false;
  }
}
async function reloadLatestData() {
  if (savePending) return;
  if (
    hasOpenEditor() &&
    !confirm(
      "Load the latest saved data? Your unsaved form entries will be replaced.",
    )
  )
    return;
  savePending = true;
  message = "Loading the latest data…";
  showStatus();
  try {
    state = await load();
    savePending = false;
    storageReady = true;
    conflictPending = false;
    startupWarning = "";
    message = "Latest saved data loaded. You can continue editing.";
    error = false;
    render();
  } catch {
    savePending = false;
    error = true;
    message =
      "The latest data could not be loaded. Your saved data and form entries have not been changed. Please try again.";
    showStatus();
  }
}
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function calendar() {
  const exported = buildTaskCalendar(
    taskList(state),
    catalogue(state),
    state.categories,
  );
  error = false;
  if (!exported.content) {
    message =
      "There are no planned purchases to export. Review your stock, budget and preferences.";
    showStatus();
    return;
  }
  download(
    "needwise-shopping-plan.ics",
    exported.content,
    "text/calendar;charset=utf-8",
  );
  message = `Calendar prepared with ${exported.eventCount} reminders. Import the file into your calendar; reminders have not been scheduled by this website.`;
  showStatus();
}
function showLookup(id) {
  lookupId = id.trim();
  productLookup.showLookup(lookupId);
}
function showError(text) {
  message = text;
  error = true;
  showStatus();
}
function openDialog(id) {
  if (!conflictPending) {
    message = "";
    error = false;
  }
  const dialog = getElement(id);
  const capture = ["barcodeDialog", "receiptDialog"].includes(id);
  dialog.oncancel = (event) => {
    if (savePending) event.preventDefault();
    else if (capture) {
      event.preventDefault();
      closeCapture(dialog);
    }
    else formDirty = false;
  };
  if (capture) dialog.onclose = () => {
    if (!dialog.open) stopCapture(id);
  };
  showStatus();
  dialog.showModal();
}
function setFormValues(formId, values) {
  const form = getElement(formId);
  if (!form) return;
  preferences?.reveal(form);
  for (const [name, value] of Object.entries(values)) {
    const field = form.elements.namedItem(name);
    if (field) field.value = String(value ?? "");
  }
  syncScenarioType(form);
}
function editEssential(id) {
  if (page !== "inventory") go("inventory");
  if (page !== "inventory") return;
  const category = state.categories.find((item) => item.id === id);
  const form = getElement("inventoryForm");
  form.reset();
  getElement("dialogTitle").textContent = category
    ? "Update " + category.name
    : "Add an essential";
  getElement("inventoryUnits").textContent = category
    ? `Stock is measured in ${category.unit}; usage is ${category.unit} per day.`
    : "Choose one consistent unit for stock, usage and product packs.";
  setFormValues("inventoryForm", {
    categoryId: category?.id || "",
    itemName: category?.name || "",
    unit: category?.unit || "ml",
    stock: category?.stock || 0,
    daily: category?.daily || 0,
    priority: category?.priority || 2,
    safetyStock: category?.safetyStock || 0,
    stockDate: category?.stockDate || todayISO(),
    purchaseDate: category?.purchaseDate || "",
    observation: "",
  });
  const unit = form.elements.namedItem("unit");
  unit.readOnly = Boolean(category);
  openDialog("inventoryDialog");
}
function validNumber(value, minimum, maximum, integer = false) {
  return (
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum &&
    (!integer || Number.isInteger(value))
  );
}
function listInput(data, name) {
  return [
    ...new Set(
      String(data.get(name) || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}
workspace = installWorkspace({
  getPage: () => page,
  canNavigate: () => !savePending,
  onLayout: () => inventory?.render(false),
});
experience = installExperience({
  getState: () => state,
  canSave: () => storageReady && !savePending && !conflictPending,
  persist,
  openDialog,
  setFormValues,
  markDirty: () => {
    formDirty = true;
  },
  updateStatus: showStatus,
  notify: (text, isError = false) => {
    message = text;
    error = isError;
    showStatus();
  },
  showCalendar: (categoryId, date) => {
    calendarOptions.categoryId = categoryId;
    calendarOptions.date = date;
    calendarOptions.month = date.slice(0, 7);
    go("calendar");
  },
});
assistant = installAssistant({
  showTask: () => mission.showTask(),
  getState: () => state,
  canSave: () => storageReady && !savePending && !conflictPending,
  persist,
  go,
  openReceipt: () => openCapture("receipt"),
  openDialog,
  openTask: (id) => experience.openTask(id),
  setFormValues,
  markDirty: () => {
    formDirty = true;
  },
  notify: (text, isError = false) => {
    message = text;
    error = isError;
    showStatus();
  },
});
// A mission uses the same committed save path as stock and receipt edits.
mission = installMission({
  getState: () => state,
  reveal: (element) => workspace?.reveal(element),
  onLayout: () => workspace?.paginate(),
  canSave: () => storageReady && !savePending && !conflictPending,
  persist,
  go,
  openDialog,
  openQuickStock: (id) => experience.openQuick(id, "recount"),
  openTask: (id) => experience.openTask(id),
  openReceipt: () => openCapture("receipt"),
  notify: (text, isError = false) => {
    message = text;
    error = isError;
    showStatus();
  },
});
inventory = installInventory({ canNavigate: () => !savePending });
preferences = installPreferences({
  canNavigate: () => !savePending, getState: () => state,
  reveal: (element) => workspace?.reveal(element),
  refreshDetails: () => workspace?.details(),
  onLayout: () => workspace?.paginate(),
});
calendarDetails = installCalendarDetails({
  getPage: () => page, getOptions: () => calendarOptions,
  canInteract: () => !savePending, render,
});
productLookup = installProductLookup({
  getState: () => state,
  canQuery: () => storageReady && !savePending && !conflictPending,
  markDirty: () => { formDirty = true; },
  notify: showError,
  closeScanner: () => closeCapture(getElement("barcodeDialog")),
  openTask: (id, action, proposed) => experience.openTask(id, action, proposed),
});
installScenarios({
  getState: () => state, getDate: () => calendarOptions.date,
  canSave: () => storageReady && !savePending && !conflictPending,
  persist, openDialog,
});

function stopCapture(id) {
  if (id === "barcodeDialog") {
    productLookup?.stop();
    captureSession++;
    stopScanner();
    const video = getElement("scannerVideo");
    if (video) video.hidden = true;
    const status = getElement("scannerStatus");
    if (status) status.textContent = "Ready to scan. Start the camera, choose a photo or enter a code.";
  } else experience.stopReading();
}
function closeCapture(dialog) {
  if (savePending || !dialog) return;
  stopCapture(dialog.id);
  dialog.close();
}
function openCapture(kind) {
  if (savePending || !["barcode", "receipt"].includes(kind)) return;
  const dialog = getElement(kind === "receipt" ? "receiptDialog" : "barcodeDialog");
  if (!dialog.open) openDialog(dialog.id);
  (kind === "receipt" ? getElement("receiptImage") : document.querySelector('#lookupForm input'))?.focus();
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-open-capture], [data-close-capture]");
  if (!button || button.disabled) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (button.hasAttribute("data-close-capture")) closeCapture(button.closest("dialog"));
  else openCapture(button.dataset.openCapture);
});

document.addEventListener("submit", (event) => {
  if (!(event.target instanceof HTMLFormElement)) return;
  const form = event.target;
  const id = form.getAttribute("id");
  if (
    ![
      "inventoryForm",
      "settingsForm",
      "lookupForm",
      "recordForm",
      "taskForm",
      "productForm",
      "adjustmentForm",
    ].includes(id || "")
  )
    return;
  event.preventDefault();
  if (savePending || !(id === "settingsForm" ? preferences.validate(form) : form.reportValidity())) return;
  const data = new FormData(form);
  const number = (key) => Number(data.get(key));
  const text = (key) => String(data.get(key) || "").trim();
  if (id === "lookupForm") {
    captureSession++;
    stopScanner();
    getElement("scannerVideo").hidden = true;
    showLookup(text("barcode"));
    return;
  }
  if (!storageReady || conflictPending) return;
  const next = structuredClone(state);
  try {
    if (id === "inventoryForm") {
      if (
        !text("itemName") ||
        !text("unit") ||
        !validNumber(number("stock"), 0, 100000) ||
        !validNumber(number("daily"), 0, 1000) ||
        !validNumber(number("safetyStock"), 0, 100000) ||
        !validNumber(number("priority"), 1, 3, true)
      )
        throw new Error("Please enter valid stock, usage and safety values.");
      let category = next.categories.find(
        (item) => item.id === text("categoryId"),
      );
      const isNew = !text("categoryId");
      if (!isNew && !category)
        throw new Error(
          "This essential was removed. Reload the latest inventory.",
        );
      if (isNew) {
        category = {
          id:
            "item-" +
            Date.now().toString(36) +
            "-" +
            Math.random().toString(36).slice(2, 7),
          name: text("itemName"),
          unit: text("unit"),
          stock: number("stock"),
          daily: number("daily"),
          priority: number("priority"),
          history: [],
          observations: [],
          safetyStock: number("safetyStock"),
        };
        next.categories.push(category);
      }
      if (!category) return;
      category.name = text("itemName");
      category.daily = number("daily");
      category.priority = number("priority");
      category.safetyStock = number("safetyStock");
      recordStock(next, {
        categoryId: category.id,
        stockMethod: "measured",
        kind: isNew ? "create" : "correction",
        quantity: number("stock"),
        date: text("stockDate"),
        note: isNew ? "Created " + category.name : "Updated " + category.name,
      });
      if (text("purchaseDate")) {
        if (text("purchaseDate") > todayISO())
          throw new Error("A purchase date cannot be in the future.");
        category.purchaseDate = text("purchaseDate");
      } else delete category.purchaseDate;
      if (text("observation") !== "") {
        if (!validNumber(number("observation"), 0, 1000))
          throw new Error("Daily usage must be between 0 and 1,000.");
        category.history = [...category.history, number("observation")].slice(
          -30,
        );
        category.observations = [
          ...(category.observations || []),
          { date: text("stockDate"), amount: number("observation"), days: 1 },
        ];
      }
      void persist(next, "Inventory saved.");
      return;
    }
    if (id === "recordForm") {
      recordStock(next, {
        categoryId: text("categoryId"),
        kind: text("kind"),
        ...(text("kind") === "correction" ? { stockMethod: "measured" } : {}),
        quantity: number("quantity"),
        date: text("date"),
        days: number("days"),
        ...(text("productId") ? { productId: text("productId") } : {}),
        ...(text("kind") === "purchase" && text("cost") !== ""
          ? { cost: Math.round(number("cost") * 100) }
          : {}),
        note: text("note"),
      });
      void persist(next, "Stock event saved. Inventory and forecast updated.");
      return;
    }
    if (id === "adjustmentForm") {
      const scenario = readScenario(Object.fromEntries(data));
      next.prefs.adjustments = [
        ...(next.prefs.adjustments || []),
        {
          ...scenario,
          id: "routine-" + crypto.randomUUID(),
        },
      ];
      void persist(
        next,
        "Routine change saved. Forecasts and calendar recalculated.",
        false,
        "adjustmentForm",
      );
      return;
    }
    if (id === "productForm") {
      if (!data.has("detailsConfirmed")) throw new Error("Check the essential, unit, pack amount, GBP price and label before saving.");
      if (
        !next.categories.some((category) => category.id === text("category")) ||
        !validNumber(number("pack"), 0.01, 100000) ||
        !validNumber(number("price"), 0.01, 200)
      )
        throw new Error("Check the essential, pack amount and price.");
      if (
        catalogue(next).some((product) =>
          product.id !== text("productId") && sameBarcode(product.barcode, text("barcode")),
        )
      )
        throw new Error(
          "This barcode already has a local product. Look it up to review its details.",
        );
      const existing = next.customProducts.find((item) => item.id === text("productId"));
      if (text("productId") && !existing) throw new Error("This local product changed. Look it up again before editing.");
      const product = {
        id: existing?.id || "local-" + crypto.randomUUID(),
        category: text("category"),
        name: text("productName"),
        pack: number("pack"),
        price: Math.round(number("price") * 100),
        fragrance: text("fragrance"),
        barcode: text("barcode"),
        ingredients: listInput(data, "ingredients"),
        ingredientsKnown: data.has("ingredientsKnown"),
        brand: text("brand"),
        eco: text("eco"),
        discount: 0,
        source: text("source"),
        priceDate: todayISO(),
        priceType: "snapshot",
      };
      if (existing) next.customProducts[next.customProducts.indexOf(existing)] = product;
      else next.customProducts.push(product);
      lookupId = product.barcode;
      void persist(
        next,
        "Local product saved. Checked local prices now drive this essential's suggestions.",
      ).then((saved) => {
        if (!saved) return;
        openCapture("barcode");
        showLookup(product.barcode);
      });
      return;
    }
    const budget = Math.round(number("budget") * 100);
    const monthlyBudget = Math.round(number("monthlyBudget") * 100);
    const weights = [
      "priceWeight",
      "needWeight",
      "preferenceWeight",
      "ecoWeight",
    ].map(number);
    if (
      !validNumber(monthlyBudget, 0, 20000, true) ||
      !validNumber(budget, 0, 20000, true) ||
      !validNumber(number("horizon"), 1, 90, true) ||
      !validNumber(number("lead"), 0, 14, true) ||
      !validNumber(number("householdSize"), 1, 20, true) ||
      !validNumber(number("shoppingFrequency"), 1, 30, true) ||
      !validNumber(number("shoppingDay"), -1, 6, true) ||
      weights.some((value) => !validNumber(value, 0, 100, true))
    )
      throw new Error(
        "Please check the budget, planning days and recommendation weights.",
      );
    const householdChange =
      number("householdSize") / (next.prefs.householdSize || 1);
    for (const category of next.categories)
      if (!category.observations?.length && !category.history.length)
        category.daily *= householdChange;
    next.prefs = {
      ...next.prefs,
      budget,
      monthlyBudget,
      horizon: number("horizon"),
      lead: number("lead"),
      householdSize: number("householdSize"),
      shoppingFrequency: number("shoppingFrequency"),
      shoppingDay: number("shoppingDay"),
      nextShoppingDate: text("nextShoppingDate"),
      mode: text("mode"),
      priceWeight: weights[0],
      needWeight: weights[1],
      preferenceWeight: weights[2],
      ecoWeight: weights[3],
      fragranceFree: data.has("fragranceFree"),
      ecoPackaging: data.has("ecoPackaging"),
      ...readPreferenceSelections(state, data),
    };
    void persist(next, "Preferences saved. All recommendations recalculated.", false, "settingsForm");
  } catch (cause) {
    showError(
      cause instanceof Error ? cause.message : "Please check your entries.",
    );
  }
});
document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("button");
  if (savePending) {
    if (button || event.target.closest('a[href^="#"]')) event.preventDefault();
    return;
  }
  if (!button || button.disabled) return;
  if (button.hasAttribute("data-dismiss-reminders")) {
    dismissedReminderKey = reminderKey(dueTasks(state));
    showStatus();
    return;
  }
  if (button.hasAttribute("data-reload-latest")) {
    void reloadLatestData();
    return;
  }
  if (button.dataset.page || button.dataset.go) {
    go(button.dataset.page || button.dataset.go);
    return;
  }
  if (button.hasAttribute("data-close")) {
    button.closest("dialog")?.close();
    formDirty = false;
    return;
  }
  if (button.closest("#quickStockDialog") &&
      (button.dataset.edit || button.dataset.record)) {
    getElement("quickStockDialog").close();
  }
  if (button.dataset.lookup) {
    openCapture("barcode");
    showLookup(button.dataset.lookup);
    return;
  }
  if (button.id === "calendarExport") {
    calendar();
    return;
  }
  if (button.id === "startScanner") {
    const ownSession = ++captureSession;
    const video = getElement("scannerVideo");
    video.hidden = false;
    const scannerStatus = getElement("scannerStatus");
    scannerStatus.textContent = "Preparing camera…";
    void startScanner(
      video,
      (text) => {
        if (ownSession === captureSession && getElement("barcodeDialog").open && video.isConnected) {
          showLookup(text);
          scannerStatus.textContent =
            "Barcode recognised. Review the local product details.";
          video.hidden = true;
        }
      },
      (text) => {
        if (ownSession === captureSession && scannerStatus.isConnected)
          scannerStatus.textContent = text;
      },
    ).catch((cause) => {
      if (ownSession !== captureSession || !scannerStatus.isConnected) return;
      scannerStatus.textContent =
        cause instanceof Error
          ? cause.message
          : "Camera unavailable. Upload an image or type the code.";
      video.hidden = true;
    });
    return;
  }
  if (button.id === "stopScanner") {
    captureSession++;
    stopScanner();
    getElement("scannerVideo").hidden = true;
    getElement("scannerStatus").textContent =
      "Camera stopped. You can upload an image or type the code.";
    return;
  }
  if (button.hasAttribute("data-calendar-date")) {
    calendarDetails.open(button);
    return;
  }
  if (button.hasAttribute("data-calendar-view")) {
    calendarOptions.view = button.dataset.calendarView;
    render();
    return;
  }
  if (button.hasAttribute("data-calendar-today")) {
    calendarOptions.date = todayISO();
    calendarOptions.month = todayISO().slice(0, 7);
    render();
    return;
  }
  if (button.dataset.calendarStep) {
    const step = Number(button.dataset.calendarStep);
    if (calendarOptions.view === "month") {
      const date = new Date(calendarOptions.month + "-01T12:00:00");
      date.setMonth(date.getMonth() + step);
      calendarOptions.month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      calendarOptions.date = calendarOptions.month + "-01";
    } else {
      calendarOptions.date = addDays(
        calendarOptions.date,
        step * (calendarOptions.view === "week" ? 7 : 1),
      );
      calendarOptions.month = calendarOptions.date.slice(0, 7);
    }
    render();
    return;
  }
  if (!storageReady || conflictPending) return;
  if (button.dataset.edit || button.hasAttribute("data-add-item")) {
    editEssential(button.dataset.edit);
    return;
  }
  if (button.dataset.record) {
    const category = state.categories.find(
      (item) => item.id === button.dataset.record,
    );
    if (!category) return;
    getElement("recordTitle").textContent = "Record " + category.name;
    getElement("recordForm").reset();
    setFormValues("recordForm", {
      categoryId: category.id,
      date: todayISO(),
      days: 1,
    });
    openDialog("recordDialog");
    return;
  }
  if (button.dataset.recordProduct) {
    const product = catalogue(state).find(
      (item) => item.id === button.dataset.recordProduct,
    );
    if (!product) return;
    closeCapture(getElement("barcodeDialog"));
    if (page !== "inventory") go("inventory");
    if (page !== "inventory") return;
    getElement("recordForm").reset();
    getElement("recordTitle").textContent = "Record " + product.name;
    setFormValues("recordForm", {
      categoryId: product.category,
      productId: product.id,
      kind: "purchase",
      quantity: product.pack,
      cost: product.price / 100,
      date: todayISO(),
      days: 1,
      note: "Purchased " + product.name,
    });
    openDialog("recordDialog");
    return;
  }
  const next = structuredClone(state);
  try {
    if (button.dataset.completeTask) {
      const date = todayISO();
      const source = button.dataset.purchaseSource ?? "task";
      const purchase = taskPurchase(next, button.dataset.completeTask, date, source);
      const { task } = purchase;
      if (
        !confirm(
          `Record ${task.count} × ${purchase.productName} for ${money(purchase.cost)} (${purchase.pack} ${purchase.unit} per pack; ${purchase.quantity} ${purchase.unit} total) as purchased? This adds to the last recorded stock; check the actual amount first.`,
        )
      )
        return;
      completeTask(next, task.id, date, source);
      void persist(
        next,
        "Purchase recorded. Inventory and remaining planning budget updated.",
      );
      return;
    }
    if (button.dataset.deleteItem) {
      const category = next.categories.find(
        (item) => item.id === button.dataset.deleteItem,
      );
      if (
        !category ||
        !confirm(
          `Delete ${category.name} and its local products and active tasks? Stock history remains available.`,
        )
      )
        return;
      recordStock(next, {
        categoryId: category.id,
        kind: "delete",
        quantity: category.stock,
      });
      void persist(next, "Essential deleted. Its stock history is retained.");
      return;
    }
    if (button.dataset.removeAdjustment) {
      next.prefs.adjustments = (next.prefs.adjustments || []).filter(
        (item) => item.id !== button.dataset.removeAdjustment,
      );
      void persist(next, "Routine change removed. Forecasts recalculated.");
      return;
    }
  } catch (cause) {
    showError(
      cause instanceof Error ? cause.message : "This change could not be made.",
    );
  }
});
document.addEventListener("input", (event) => {
  if (
    !(
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLTextAreaElement
    )
  )
    return;
  if (event.target.closest("form:not(#lookupForm):not(#assistantForm)"))
    formDirty = true;
  if (
    event.target instanceof HTMLInputElement &&
    event.target.type === "range"
  ) {
    const output = document.getElementById(event.target.name + "Value");
    if (output) output.textContent = event.target.value;
  }
});
document.addEventListener("change", (event) => {
  if (
    !(
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLTextAreaElement
    )
  )
    return;
  const picker = event.target.closest(".preference-picker");
  if (picker) updatePreferenceSummary(picker);
  if (event.target.id === "calendarCategory") {
    calendarOptions.categoryId = event.target.value;
    render();
    return;
  }
  if (event.target.id === "includePlanned") {
    calendarOptions.includePlan = event.target.checked;
    render();
    return;
  }
  if (event.target.id === "planMode" && storageReady && !conflictPending) {
    const next = structuredClone(state);
    next.prefs.mode = event.target.value;
    const before = totals(currentPlan(state));
    const after = totals(currentPlan(next));
    void persist(
      next,
      `Plan priority updated and recommendations recalculated. Planned spend ${money(before.cost)} → ${money(after.cost)}; demand covered ${Math.round(before.coverage * 100)}% → ${Math.round(after.coverage * 100)}%.`,
    );
    return;
  }
  if (event.target.classList.contains("candidate-sort")) {
    const sort = event.target.value;
    const list = event.target
      .closest(".reason-details")
      ?.querySelector(".candidate-list");
    if (list)
      Array.from(list.querySelectorAll(".candidate-row"))
        .sort((a, b) =>
          sort === "price"
            ? Number(a.dataset.price) - Number(b.dataset.price)
            : sort === "unit"
              ? Number(a.dataset.unit) - Number(b.dataset.unit)
              : sort === "excess"
                ? Number(a.dataset.excess) - Number(b.dataset.excess)
                : Number(b.dataset.score) - Number(a.dataset.score),
        )
        .forEach((row) => list.append(row));
    return;
  }
  if (event.target.id === "barcodeImage") {
    const file = event.target.files?.[0];
    if (!file) return;
    const ownSession = ++captureSession;
    const status = getElement("scannerStatus");
    stopScanner();
    status.textContent = "Reading barcode image locally…";
    void scanBarcodeImage(file)
      .then((text) => {
        if (ownSession === captureSession && getElement("barcodeDialog").open && status.isConnected) {
          showLookup(text);
          status.textContent =
            "Barcode read from image. Review the product details.";
        }
      })
      .catch((cause) => {
        if (ownSession === captureSession && status.isConnected)
          status.textContent =
            cause instanceof Error
              ? cause.message
              : "No barcode recognised. Try another image or type the code.";
      });
  }
});
async function refreshVisiblePage() {
  await refreshFromOtherTab();
  if (!savePending && !hasOpenEditor() && lastRenderedDate !== todayISO()) {
    calendarOptions.date = todayISO();
    calendarOptions.month = todayISO().slice(0, 7);
    render();
  } else showStatus();
}
if (updateChannel)
  updateChannel.onmessage = () => {
    void refreshFromOtherTab();
  };
window.addEventListener("focus", () => {
  void refreshVisiblePage();
});
window.addEventListener("pagehide", () => {
  stopScanner();
  experience?.stop();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refreshVisiblePage();
  else stopScanner();
});
setInterval(() => {
  if (document.visibilityState !== "hidden" && !savePending)
    void refreshVisiblePage();
}, 60000);
window.addEventListener("hashchange", () => {
  if (savePending) {
    history.replaceState(null, "", `#${page}`);
    return;
  }
  const target = location.hash.slice(1);
  if (Object.hasOwn(pageLabels, target) && target !== page) {
    if (
      hasOpenEditor() &&
      !confirm("Leave this page and discard unsaved form entries?")
    ) {
      history.replaceState(null, "", `#${page}`);
      return;
    }
    page = target;
    if (!conflictPending) {
      message = "";
      error = false;
    }
    render(true);
  }
});
try {
  state = await load();
  storageReady = true;
} catch {
  startupWarning =
    "Saved data could not be loaded. Demo data is shown for review only. Reload to retry; use Reset demo data only if you intend to replace your saved data.";
}
page = location.hash.slice(1) || "dashboard";
render();
