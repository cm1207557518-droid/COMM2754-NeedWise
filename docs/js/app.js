import { loadTemplates, renderTemplate, setText } from "./views/dom.js";
import { installExperience } from "./events/experience.js";
import { installAssistant } from "./events/assistant-ui.js";
import { installMission } from "./events/mission-ui.js";
import { installInventory } from "./events/inventory-ui.js";
import { installWorkspace } from "./events/workspace-ui.js";
import { installAbout } from "./events/about-ui.js";
import { installPreferences } from "./events/preferences-ui.js";
import { installProductLookup } from "./events/lookup-ui.js";
import { installScenarios, syncScenarioType } from "./events/scenarios-ui.js";
import { readScenario } from "./scenarios.js";
import { renderScenarioDialog } from "./views/calendar-view.js";
import { installCalendarDetails } from "./events/calendar-ui.js";
import { buildTaskCalendar } from "./calendar.js";
import { addDays, todayISO, money } from "./engine.js";
import {
  catalogue,
  taskList,
  dueTasks,
  recordStock,
  taskPurchase,
  completeTask,
} from "./household.js";
import { startScanner, stopScanner, scanBarcodeImage } from "./scanner.js";
import { initialState, load, save, StorageConflictError } from "./storage.js";
import { pageLabels, renderPage } from "./views/views.js";
import { renderCaptureDialogs } from "./views/lookup-view.js";
import { updatePreferences, updateEssential, addStockRecord, updateProduct } from "./forms.js";

// 先准备页面模板，再绑定按钮、读取本地记录并显示当前页面。
try {
  await loadTemplates();
} catch (error) {
  getElement("content").textContent = "Unable to load the page. Please reload NeedWise.";
  throw error;
}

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
    if (
      !captureOpen &&
      ![
        "missionForm",
        "weeklyPlanForm",
        "assistantForm",
        "settingsForm",
        "adjustmentForm",
        "routineSentenceForm",
      ].includes(form.id)
    )
      return [];
    const fields = [...form.querySelectorAll("input[name], select[name], textarea[name]")].filter(
      (field) => field.type !== "file",
    );
    const changed = fields.filter((field) => {
      if (["checkbox", "radio"].includes(field.type)) return field.checked !== field.defaultChecked;
      if (field instanceof HTMLSelectElement) {
        const original =
          [...field.options].find((option) => option.defaultSelected) || field.options[0];
        return field.value !== original?.value;
      }
      return field.value !== field.defaultValue;
    });
    if (!changed.length) return [];
    return [
      {
        id: form.id,
        routineNotice:
          form.id === "adjustmentForm" && !getElement("routineDraft")?.hidden
            ? getElement("routineDraft")?.textContent
            : "",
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
    const fields = [
      ...getElement(draft.id).querySelectorAll("input[name], select[name], textarea[name]"),
    ];
    for (const value of draft.values) {
      const field = fields.find(
        (field) =>
          field.name === value.name && (value.checked === null || field.value === value.value),
      );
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
    Boolean(
      document.querySelector("dialog[open]:not(#calendarDateDialog):not(.workspace-detail-dialog)"),
    ) ||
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
  const status = getElement("status");
  status.replaceChildren();
  if (startupWarning) {
    const warning = document.createElement("div");
    warning.className = "status error";
    warning.textContent = startupWarning;
    status.append(warning);
  }
  if (message) {
    const notice = document.createElement("div");
    fillNotice(notice);
    notice.insertAdjacentHTML("beforeend", experience.undoMarkup());
    status.append(notice);
  }
  showDialogNotices();
  updateControls();
  showReminders(status);
}

function fillNotice(notice) {
  notice.className = error ? "status error" : "status";
  notice.hidden = !message;
  const label = document.createElement("span");
  label.textContent = message;
  notice.replaceChildren(label);
  if (conflictPending) {
    notice.append(getElement("reload-button").content.cloneNode(true));
  }
}

function showDialogNotices() {
  for (const dialog of document.querySelectorAll("dialog:not(#aboutDialog)")) {
    let notice = dialog.querySelector(".dialog-status, #inventorySaveStatus");
    if (!notice) {
      notice = document.createElement("div");
      notice.setAttribute("role", "status");
      const heading =
        dialog.querySelector(".assistant-conversation-head, .dialog-header") ||
        dialog.querySelector("h2");
      heading?.after(notice);
    }
    fillNotice(notice);
    notice.classList.add("dialog-status");
  }
}

// 数据冲突时仍然允许浏览页面、关闭弹窗和加载最新记录。
function updateControls() {
  getElement("content").setAttribute("aria-busy", String(savePending));
  const dataForms = "form:not(#lookupForm)";
  const editActions = [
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
    "openCapture",
    "assistantAction",
    "assistantPrompt",
    "assistantReceipt",
    "missionAction",
    "missionCheckStock",
    "missionConfirm",
    "missionEdit",
    "missionAvailable",
    "missionUnavailable",
  ];
  for (const button of document.querySelectorAll("button")) {
    const closesDialog = button.matches("[data-close], [data-close-capture]");
    const editsData =
      button.closest(dataForms) ||
      button.matches("#receiptRead, #receiptParse") ||
      editActions.some((key) => key in button.dataset);
    button.disabled =
      savePending ||
      button.hasAttribute("data-unavailable") ||
      (!canSave() && editsData && !closesDialog);
  }

  for (const form of document.querySelectorAll(dataForms)) {
    for (const field of form.querySelectorAll("input, select, textarea")) {
      field.disabled = !canSave() || Boolean(field.closest("[data-quick-fields][hidden]"));
    }
  }
}

function showReminders(status) {
  if (!storageReady || page === "dashboard") return;
  const reminders = dueTasks(state);
  const count = reminders.length;
  if (!count || reminderKey(reminders) === dismissedReminderKey) return;

  const suffix = count === 1 ? "" : "s";
  const text =
    page === "inventory"
      ? `${count} refill${suffix} due`
      : `${count} purchase${suffix} due. Check actual stock before buying.`;
  const banner = renderTemplate("due-reminder", (root) => {
    setText(root, "span", text);
    if (page === "calendar") root.querySelector("[data-go]").remove();
  });
  status.insertAdjacentHTML("beforeend", banner);
}

function render(animatePage = false) {
  if (page === "shop-setup") {
    page = "shopping";
    history.replaceState(null, "", "#shopping");
  }
  if (["assistant", "about", "lab"].includes(page)) page = "dashboard";
  if (!Object.hasOwn(pageLabels, page)) page = "dashboard";
  getElement("crumb").textContent = pageLabels[page];
  const content = getElement("content");
  stopScanner();
  productLookup?.stop();
  captureSession++;
  experience?.stop();
  content.innerHTML =
    renderPage(page, state, lookupId, calendarOptions) +
    renderCaptureDialogs(state, lookupId) +
    (page === "calendar" ? "" : renderScenarioDialog(calendarOptions.date));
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
  if (nextPage === "shop-setup") nextPage = "shopping";
  if (nextPage === "assistant") nextPage = "dashboard";
  if (savePending) return;
  if (hasOpenEditor() && !confirm("Leave this page and discard unsaved form entries?")) return;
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

// 记录开始编辑时的版本。其他标签页已保存时，先保留当前输入。
async function persist(next, successMessage, submittedForm = "") {
  if (!canSave()) return false;
  const expectedRevision = state.revision ?? 0;
  const drafts = workspaceDrafts(submittedForm);
  const planningFocus = mission.captureFocus();
  const preferenceFocus = preferences.captureFocus();
  savePending = true;
  notify("Saving changes…");

  try {
    state = await save(next, expectedRevision);
  } catch (cause) {
    savePending = false;
    if (cause instanceof StorageConflictError) {
      markConflict();
    } else {
      showError(
        "Save failed. Your previous saved data is unchanged. Please try again; your form entries are still here.",
      );
    }
    mission.restoreFocus(planningFocus);
    preferences.restoreFocus(preferenceFocus);
    return false;
  }

  savePending = false;
  message = successMessage;
  experience.saved();
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    dialog.close();
  }
  render();
  restoreWorkspaceDrafts(drafts);
  mission.restoreFocus(planningFocus);
  preferences.restoreFocus(preferenceFocus);
  try {
    updateChannel?.postMessage({ revision: state.revision });
  } catch {
    // 即使没发出通知，其余标签页在切回来时也会检查版本。
  }
  return true;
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
    message = "Newer saved data could not be loaded. Reload this page before making more changes.";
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
    !confirm("Load the latest saved data? Your unsaved form entries will be replaced.")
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
  const exported = buildTaskCalendar(taskList(state), catalogue(state), state.categories);
  error = false;
  if (!exported.content) {
    message =
      "There are no planned purchases to export. Review your stock, budget and preferences.";
    showStatus();
    return;
  }
  download("needwise-shopping-plan.ics", exported.content, "text/calendar;charset=utf-8");
  message = `Calendar prepared with ${exported.eventCount} reminders. Import the file into your calendar; reminders have not been scheduled by this website.`;
  showStatus();
}

function showLookup(id) {
  lookupId = id.trim();
  productLookup.showLookup(lookupId);
}

function notify(text, isError = false) {
  message = text;
  error = isError;
  showStatus();
}

function showError(text) {
  notify(text, true);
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
    } else formDirty = false;
  };
  if (capture)
    dialog.onclose = () => {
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
  getElement("dialogTitle").textContent = category ? "Update " + category.name : "Add an essential";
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

function getState() {
  return state;
}

function canSave() {
  return storageReady && !savePending && !conflictPending;
}

function canNavigate() {
  return !savePending;
}

function markDirty() {
  formDirty = true;
}

// 各个页面共用保存、提示和弹窗操作。
workspace = installWorkspace({
  getPage: () => page,
  canNavigate,
  onLayout: () => inventory?.render(false),
});
installAbout({
  canOpen: canNavigate,
  menu: (open, focus) => workspace.menu(open, focus),
});
experience = installExperience({
  getState,
  reveal: (element) => workspace?.reveal(element),
  onLayout: () => workspace?.paginate(),
  canSave,
  persist,
  openDialog,
  setFormValues,
  markDirty,
  updateStatus: showStatus,
  notify,
  showCalendar: (categoryId, date) => {
    calendarOptions.categoryId = categoryId;
    calendarOptions.date = date;
    calendarOptions.month = date.slice(0, 7);
    go("calendar");
  },
});
assistant = installAssistant({
  showTask: () => mission.showTask(),
  getState,
  canSave,
  persist,
  go,
  openReceipt: () => openCapture("receipt"),
  openDialog,
  openTask: (id) => experience.openTask(id),
  setFormValues,
  markDirty,
  notify,
});
// A mission uses the same committed save path as stock and receipt edits.
mission = installMission({
  getState,
  reveal: (element) => workspace?.reveal(element),
  onLayout: () => workspace?.paginate(),
  canSave,
  persist,
  go,
  openDialog,
  openQuickStock: (id) => experience.openQuick(id, "recount"),
  openTask: (id) => experience.openTask(id),
  openReceipt: () => openCapture("receipt"),
  notify,
});
inventory = installInventory({ canNavigate });
preferences = installPreferences({
  canNavigate,
  getState,
  reveal: (element) => workspace?.reveal(element),
  refreshDetails: () => workspace?.details(),
  onLayout: () => workspace?.paginate(),
});
calendarDetails = installCalendarDetails({
  getPage: () => page,
  getOptions: () => calendarOptions,
  canInteract: canNavigate,
  render,
});
productLookup = installProductLookup({
  getState,
  canQuery: canSave,
  markDirty,
  notify: showError,
  closeScanner: () => closeCapture(getElement("barcodeDialog")),
  openTask: (id, action, proposed) => experience.openTask(id, action, proposed),
});
installScenarios({
  getState,
  getDate: () => calendarOptions.date,
  canSave,
  persist,
  openDialog,
});

function stopCapture(id) {
  if (id === "barcodeDialog") {
    productLookup?.stop();
    captureSession++;
    stopScanner();
    const video = getElement("scannerVideo");
    if (video) video.hidden = true;
    const status = getElement("scannerStatus");
    if (status)
      status.textContent = "Ready to scan. Start the camera, choose a photo or enter a code.";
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
  (kind === "receipt"
    ? getElement("receiptImage")
    : document.querySelector("#lookupForm input")
  )?.focus();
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

// 只有提交成功才替换页面上的数据。计算和输入检查放在 forms.js。
document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const forms = [
    "lookupForm",
    "inventoryForm",
    "recordForm",
    "adjustmentForm",
    "productForm",
    "settingsForm",
  ];
  if (!forms.includes(form.id)) return;
  event.preventDefault();
  if (savePending) return;

  const valid = form.id === "settingsForm" ? preferences.validate(form) : form.reportValidity();
  if (!valid) return;
  const data = new FormData(form);
  if (form.id === "lookupForm") {
    captureSession++;
    stopScanner();
    getElement("scannerVideo").hidden = true;
    showLookup(String(data.get("barcode") || ""));
    return;
  }
  if (!canSave()) return;

  const next = structuredClone(state);
  let successMessage;
  let product;
  try {
    switch (form.id) {
      case "inventoryForm":
        updateEssential(next, data);
        successMessage = "Inventory saved.";
        break;
      case "recordForm":
        addStockRecord(next, data);
        successMessage = "Stock event saved. Inventory and forecast updated.";
        break;
      case "adjustmentForm": {
        const scenario = readScenario(Object.fromEntries(data));
        scenario.id = "routine-" + crypto.randomUUID();
        next.prefs.adjustments ??= [];
        next.prefs.adjustments.push(scenario);
        successMessage = "Routine change saved. Forecasts and calendar recalculated.";
        break;
      }
      case "productForm":
        product = updateProduct(next, data);
        successMessage =
          "Local product saved. Checked local prices now drive this essential's suggestions.";
        break;
      case "settingsForm":
        if (!updatePreferences(next, data)) {
          throw new Error("Please check the budget and planning days.");
        }
        successMessage = "Preferences saved. All recommendations recalculated.";
        break;
    }
  } catch (cause) {
    showError(cause instanceof Error ? cause.message : "Please check your entries.");
    return;
  }

  const saved = await persist(next, successMessage, form.id);
  if (saved && product) {
    openCapture("barcode");
    showLookup(product.barcode);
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
  if (button.closest("#quickStockDialog") && (button.dataset.edit || button.dataset.record)) {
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
        if (
          ownSession === captureSession &&
          getElement("barcodeDialog").open &&
          video.isConnected
        ) {
          showLookup(text);
          scannerStatus.textContent = "Barcode recognised. Review the local product details.";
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
    const category = state.categories.find((item) => item.id === button.dataset.record);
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
    const product = catalogue(state).find((item) => item.id === button.dataset.recordProduct);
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
  if (!button.matches("[data-complete-task], [data-delete-item], [data-remove-adjustment]")) {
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
      void persist(next, "Purchase recorded. Inventory and remaining planning budget updated.");
      return;
    }
    if (button.dataset.deleteItem) {
      const category = next.categories.find((item) => item.id === button.dataset.deleteItem);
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
    showError(cause instanceof Error ? cause.message : "This change could not be made.");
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
  if (event.target.closest("form:not(#lookupForm):not(#assistantForm)")) formDirty = true;
  if (event.target instanceof HTMLInputElement && event.target.type === "range") {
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
  if (event.target.id === "barcodeImage") {
    const file = event.target.files?.[0];
    if (!file) return;
    const ownSession = ++captureSession;
    const status = getElement("scannerStatus");
    stopScanner();
    status.textContent = "Reading barcode image locally…";
    void scanBarcodeImage(file)
      .then((text) => {
        if (
          ownSession === captureSession &&
          getElement("barcodeDialog").open &&
          status.isConnected
        ) {
          showLookup(text);
          status.textContent = "Barcode read from image. Review the product details.";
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
  if (document.visibilityState !== "hidden" && !savePending) void refreshVisiblePage();
}, 60000);
window.addEventListener("hashchange", () => {
  if (savePending) {
    history.replaceState(null, "", `#${page}`);
    return;
  }
  const target = location.hash.slice(1);
  if (Object.hasOwn(pageLabels, target) && target !== page) {
    if (hasOpenEditor() && !confirm("Leave this page and discard unsaved form entries?")) {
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
    "Saved data could not be loaded. Demo data is shown for review only. Reload to retry.";
}
page = location.hash.slice(1) || "dashboard";
render();
