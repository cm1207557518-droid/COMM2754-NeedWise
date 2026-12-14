import {
  renderInventory,
  renderSetupDialog,
  renderQuickStockDialog,
  installInventory,
  updateEssential,
  addStockRecord,
} from "./inventory.js";
import { renderPreferences, installPreferences, updatePreferences } from "./preferences.js";
import { renderShop, installShop } from "./shop.js";
import { byId, renderTemplate, loadTemplates, installWorkspace, installAbout } from "./ui.js";
import { renderLookup, installProductLookup, renderCaptureDialogs, updateProduct } from "./products.js";
import {
  renderCalendar,
  installScenarios,
  syncScenarioType,
  readScenario,
  renderScenarioDialog,
  installCalendarDetails,
  buildTaskCalendar,
} from "./calendar.js";
import { renderHome, installAssistant } from "./assistant.js";
import { installTasks } from "./tasks.js";
import { addDays, todayISO, money } from "./engine.js";
import { catalogue, taskList, dueTasks, recordStock, taskPurchase, completeTask } from "./household.js";
import { startScanner, stopScanner, scanBarcodeImage } from "./capture.js";
import { initialState, load, save, StorageConflictError } from "./storage.js";

const pages = {
  dashboard: { title: "Shopping assistant", render: () => renderHome(state) },
  settings: { title: "Household preferences", render: () => renderPreferences(state) },
  inventory: { title: "Check your stock", render: () => renderInventory(state) },
  shopping: { title: "Shop", render: () => renderShop(state) },
  calendar: { title: "Refill calendar", render: () => renderCalendar(state, calendarOptions) },
  lookup: { title: "Product & receipt", render: () => renderLookup(state) },
};

function pageName(name) {
  if (name === "shop-setup") return "shopping";
  if (["assistant", "about", "lab"].includes(name)) return "dashboard";
  if (Object.hasOwn(pages, name)) return name;
}

// Keep shared dialogs outside the page templates.
function sharedDialogs() {
  return (
    renderTemplate("task-dialog") +
    renderSetupDialog(state) +
    renderQuickStockDialog() +
    renderCaptureDialogs(state, lookupId) +
    renderScenarioDialog(calendarOptions.date)
  );
}

try {
  await loadTemplates();
} catch (error) {
  byId("content").textContent = "Unable to load the page. Please reload NeedWise.";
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
let lastRenderedDate = todayISO();
let dismissedReminderKey = "";
let captureSession = 0;
const calendarOptions = {
  date: lastRenderedDate,
  month: lastRenderedDate.slice(0, 7),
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
  // Tabs also check for updates when they regain focus.
}

// Show a dismissed reminder again when the date or shopping list changes.
function reminderKey(reminders) {
  return JSON.stringify([
    todayISO(),
    reminders.map((task) => [task.id, task.date, task.productId, task.count]).sort(),
  ]);
}

const draftForms = [
  "missionForm",
  "weeklyPlanForm",
  "assistantForm",
  "settingsForm",
  "adjustmentForm",
  "routineSentenceForm",
];

function fieldChanged(field) {
  if (field.type === "checkbox" || field.type === "radio") return field.checked !== field.defaultChecked;
  if (field instanceof HTMLSelectElement) {
    const original = [...field.options].find((option) => option.defaultSelected) || field.options[0];
    return field.value !== original?.value;
  }
  return field.type !== "file" && field.value !== field.defaultValue;
}

// Saving one form redraws the page. Keep unsaved edits to other forms.
function workspaceDrafts(submittedForm = "") {
  const drafts = [];
  const scanning = document.querySelector("#barcodeDialog[open], #receiptDialog[open]");
  for (const form of document.querySelectorAll("#content form[id]")) {
    if (form.closest("dialog") || form.id === submittedForm) continue;
    if (!scanning && !draftForms.includes(form.id)) continue;

    const values = [];
    for (const field of form.querySelectorAll("input[name], select[name], textarea[name]")) {
      if (!fieldChanged(field)) continue;
      const checked = field.type === "checkbox" || field.type === "radio" ? field.checked : null;
      values.push({ name: field.name, value: field.value, checked });
    }
    if (!values.length) continue;
    const notice = form.id === "adjustmentForm" && byId("routineDraft");
    drafts.push({ id: form.id, values, routineNotice: notice && !notice.hidden ? notice.textContent : "" });
  }
  return drafts;
}

function restoreWorkspaceDrafts(drafts) {
  for (const draft of drafts) {
    const form = byId(draft.id);
    if (!form) continue;
    const fields = [...form.querySelectorAll("input[name], select[name], textarea[name]")];
    for (const value of draft.values) {
      const field = fields.find(
        (field) => field.name === value.name && (value.checked === null || field.value === value.value),
      );
      if (!field) continue;
      if (value.checked === null) field.value = value.value;
      else field.checked = value.checked;
      if (field.type === "range") {
        const output = byId(field.name + "Value");
        if (output) output.textContent = field.value;
      }
    }
    form.querySelectorAll(".preference-picker").forEach(updatePreferenceSummary);
    if (draft.routineNotice && byId("routineDraft")) {
      byId("routineDraft").hidden = false;
      byId("routineDraft").textContent = draft.routineNotice;
    }
    if (draft.id === "weeklyPlanForm") tasks.updateWeeklyPreview();
    if (draft.id !== "assistantForm") formDirty = true;
  }
  preferences.updateImpact();
}

function updatePreferenceSummary(picker) {
  const selected = [...picker.querySelectorAll("input:checked")].map((input) => input.value);
  picker.querySelector("span[id$='Prompt']").textContent = selected.join(", ") || "Choose from the list";
}

function hasOpenEditor() {
  return (
    Boolean(document.querySelector("dialog[open]:not(#calendarDateDialog):not(.workspace-detail-dialog)")) ||
    formDirty ||
    workspaceDrafts().length > 0 ||
    tasks.hasDraft() ||
    assistant.hasDraft()
  );
}

function markConflict() {
  conflictPending = true;
  showError(
    "Another tab saved newer changes. Your entries are still here, but have not been saved. Load the latest data before editing again.",
  );
}

function showStatus() {
  const status = byId("status");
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
    notice.insertAdjacentHTML("beforeend", tasks.undoMarkup());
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
    notice.append(byId("reload-button").content.cloneNode(true));
  }
}

function showDialogNotices() {
  for (const dialog of document.querySelectorAll("dialog:not(#aboutDialog)")) {
    let notice = dialog.querySelector(".dialog-status, #inventorySaveStatus");
    if (!notice) {
      notice = document.createElement("div");
      notice.setAttribute("role", "status");
      const heading =
        dialog.querySelector(".assistant-conversation-head, .dialog-header") || dialog.querySelector("h2");
      heading?.after(notice);
    }
    fillNotice(notice);
    notice.classList.add("dialog-status");
  }
}

// Allow navigation and closing dialogs even when edits are locked.
function updateControls() {
  byId("content").setAttribute("aria-busy", String(savePending));
  const dataForms = "form:not(#lookupForm)";
  const editActions = `
    #receiptRead, #receiptParse, [data-use-scan], [data-query-public], [data-open-capture],
    [data-record-product], [data-edit], [data-add-item], [data-delete-item], [data-record],
    [data-quick-stock], [data-setup-household], [data-undo-plan], [data-complete-task],
    [data-edit-task], [data-postpone-task], [data-reject-task], [data-restore-task],
    [data-remove-adjustment], [data-add-scenario], [data-edit-scenario],
    [data-assistant-action], [data-assistant-prompt], [data-assistant-receipt],
    [data-mission-action], [data-mission-check-stock], [data-mission-confirm],
    [data-mission-edit], [data-mission-available], [data-mission-unavailable]
  `;
  const locked = !canSave();
  for (const button of document.querySelectorAll("button")) {
    const closesDialog = button.matches("[data-close], [data-close-capture]");
    const editsData = button.closest(dataForms) || button.matches(editActions);
    button.disabled =
      savePending || button.hasAttribute("data-unavailable") || (locked && editsData && !closesDialog);
  }

  for (const form of document.querySelectorAll(dataForms)) {
    for (const field of form.querySelectorAll("input, select, textarea")) {
      field.disabled = locked || Boolean(field.closest("[data-quick-fields][hidden]"));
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
    root.querySelector("span").textContent = text;
    if (page === "calendar") root.querySelector("[data-go]").remove();
  });
  status.insertAdjacentHTML("beforeend", banner);
}

function render(animatePage = false) {
  byId("crumb").textContent = pages[page].title;

  const content = byId("content");
  stopScanner();
  productLookup.stop();
  captureSession++;
  tasks.stop();
  content.innerHTML = pages[page].render() + sharedDialogs();

  assistant.render();
  shop.render();
  preferences.render();
  lastRenderedDate = todayISO();
  formDirty = false;
  document.querySelectorAll("button[data-page]").forEach((button) => {
    const active = button.dataset.page === page;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  showStatus();
  inventory.render();
  calendarDetails.render();
  workspace.render();
  const reduceMotion =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

function go(nextPage, fromHistory = false) {
  if (savePending || (hasOpenEditor() && !confirm("Leave this page and discard unsaved form entries?"))) {
    if (fromHistory) history.replaceState(null, "", `#${page}`);
    return;
  }
  if (!conflictPending) {
    message = "";
    error = false;
  }
  page = pageName(nextPage) || "dashboard";
  if (!fromHistory) location.hash = page;
  else if (page !== location.hash.slice(1)) history.replaceState(null, "", "#" + page);

  render(true);
  if (!fromHistory) {
    byId("main").focus();
    window.scrollTo(0, 0);
  }
}

// Only save if another tab hasn't changed the same record.
async function persist(next, successMessage, submittedForm = "") {
  if (!canSave()) return false;
  const expectedRevision = state.revision ?? 0;
  const drafts = workspaceDrafts(submittedForm);
  const planningFocus = shop.captureFocus();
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
    shop.restoreFocus(planningFocus);
    preferences.restoreFocus(preferenceFocus);
    return false;
  }

  savePending = false;
  message = successMessage;
  tasks.saved();
  for (const dialog of document.querySelectorAll("dialog[open]")) {
    dialog.close();
  }
  render();
  restoreWorkspaceDrafts(drafts);
  shop.restoreFocus(planningFocus);
  preferences.restoreFocus(preferenceFocus);
  try {
    updateChannel?.postMessage({ revision: state.revision });
  } catch {
    // Tabs can still pick up this change on focus.
  }
  return true;
}

// Keep unsaved edits until the user chooses to reload.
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
    storageReady = false;
    showError("Newer saved data could not be loaded. Reload this page before making more changes.");
  } finally {
    refreshPending = false;
  }
}

async function reloadLatestData() {
  if (savePending) return;
  if (hasOpenEditor() && !confirm("Load the latest saved data? Your unsaved form entries will be replaced."))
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
    showError(
      "The latest data could not be loaded. Your saved data and form entries have not been changed. Please try again.",
    );
  }
}

function exportCalendar() {
  const { content, eventCount } = buildTaskCalendar(taskList(state), catalogue(state), state.categories);
  if (!content) {
    notify("There are no planned purchases to export. Review your stock, budget and preferences.");
    return;
  }
  const file = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "needwise-shopping-plan.ics";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  notify(
    `Calendar prepared with ${eventCount} reminders. Import the file into your calendar; reminders have not been scheduled by this website.`,
  );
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
  const dialog = byId(id);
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
  const form = byId(formId);
  if (!form) return;
  preferences.reveal(form);
  for (const [name, value] of Object.entries(values)) {
    const field = form.elements.namedItem(name);
    if (field) field.value = String(value ?? "");
  }
  syncScenarioType(form);
}

function openInventory() {
  if (page !== "inventory") go("inventory");
  // The user may have chosen to stay on an unfinished form.
  return page === "inventory";
}

function editEssential(id) {
  if (!openInventory()) return;
  const category = state.categories.find((item) => item.id === id);
  const form = byId("inventoryForm");
  form.reset();
  byId("dialogTitle").textContent = category ? "Update " + category.name : "Add an essential";
  byId("inventoryUnits").textContent = category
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

function canSave() {
  return storageReady && !savePending && !conflictPending;
}

// Read the latest state on each action because saving replaces it.
const canNavigate = () => !savePending;
const workspace = installWorkspace({
  getPage: () => page,
  canNavigate,
  onLayout: () => inventory.render(false),
});
installAbout({ canOpen: canNavigate, menu: workspace.menu });

const app = {
  getState: () => state,
  canNavigate,
  canSave,
  persist,
  go,
  notify,
  openDialog,
  setFormValues,
  markDirty() {
    formDirty = true;
  },
  reveal: workspace.reveal,
  onLayout: workspace.paginate,
  openReceipt: () => openCapture("receipt"),
};
const tasks = installTasks({ ...app, updateStatus: showStatus });
const assistant = installAssistant({
  ...app,
  showTask: () => shop.showTask(),
  openTask: tasks.openTask,
});
const shop = installShop({
  ...app,
  openTask: tasks.openTask,
  openQuickStock: (id) => tasks.openQuick(id, "recount"),
});
const inventory = installInventory({ canNavigate });
const preferences = installPreferences({ ...app, refreshDetails: workspace.details });
const calendarDetails = installCalendarDetails({
  getPage: () => page,
  getOptions: () => calendarOptions,
  canInteract: canNavigate,
  render,
});
const productLookup = installProductLookup({
  ...app,
  canQuery: canSave,
  notify: showError,
  closeScanner: () => closeCapture(byId("barcodeDialog")),
  openTask: tasks.openTask,
});
installScenarios({ ...app, getDate: () => calendarOptions.date });

function stopCapture(id) {
  if (id === "barcodeDialog") {
    productLookup.stop();
    captureSession++;
    stopScanner();
    const video = byId("scannerVideo");
    if (video) video.hidden = true;
    const status = byId("scannerStatus");
    if (status) status.textContent = "Ready to scan. Start the camera, choose a photo or enter a code.";
  } else tasks.stopReading();
}

function closeCapture(dialog) {
  if (savePending || !dialog) return;
  stopCapture(dialog.id);
  dialog.close();
}

function openCapture(kind) {
  if (savePending || !["barcode", "receipt"].includes(kind)) return;
  const dialog = byId(kind === "receipt" ? "receiptDialog" : "barcodeDialog");
  if (!dialog.open) openDialog(dialog.id);
  (kind === "receipt" ? byId("receiptImage") : document.querySelector("#lookupForm input"))?.focus();
}

// Ignore a result if the user has closed the scanner or started another scan.
async function readBarcode(file) {
  const ownSession = ++captureSession;
  const video = byId("scannerVideo");
  const status = byId("scannerStatus");
  const dialog = byId("barcodeDialog");
  const active = () => ownSession === captureSession && dialog.isConnected && dialog.open;

  function showResult(text) {
    if (!active()) return;
    showLookup(text);
    video.hidden = true;
    status.textContent = file
      ? "Barcode read from image. Review the product details."
      : "Barcode recognised. Review the local product details.";
  }

  video.hidden = Boolean(file);
  try {
    if (file) {
      status.textContent = "Reading barcode image locally…";
      showResult(await scanBarcodeImage(file));
    } else {
      status.textContent = "Preparing camera…";
      await startScanner(video, showResult, (text) => {
        if (active()) status.textContent = text;
      });
    }
  } catch (cause) {
    if (!active()) return;
    video.hidden = true;
    status.textContent = cause instanceof Error ? cause.message : "Try another image or type the code.";
  }
}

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
    byId("scannerVideo").hidden = true;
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
        successMessage = "Local product saved. Checked local prices now drive this essential's suggestions.";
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

function changeCalendar(button) {
  const calendar = calendarOptions;
  if (button.dataset.calendarView) {
    calendar.view = button.dataset.calendarView;
  } else if (button.hasAttribute("data-calendar-today")) {
    calendar.date = todayISO();
  } else {
    const step = Number(button.dataset.calendarStep);
    if (calendar.view === "month") {
      const date = new Date(calendar.month + "-01T12:00:00");
      date.setMonth(date.getMonth() + step);
      const month = String(date.getMonth() + 1).padStart(2, "0");
      calendar.date = `${date.getFullYear()}-${month}-01`;
    } else {
      const days = calendar.view === "week" ? 7 : 1;
      calendar.date = addDays(calendar.date, step * days);
    }
  }
  if (!button.dataset.calendarView) calendar.month = calendar.date.slice(0, 7);
  render();
}

function openStockRecord(categoryId, productId) {
  const item = productId
    ? catalogue(state).find((product) => product.id === productId)
    : state.categories.find((category) => category.id === categoryId);
  if (!item) return;

  const values = { categoryId: item.id, date: todayISO(), days: 1 };
  if (productId) {
    closeCapture(byId("barcodeDialog"));
    if (!openInventory()) return;
    values.categoryId = item.category;
    values.productId = productId;
    values.kind = "purchase";
    values.quantity = item.pack;
    values.cost = item.price / 100;
    values.note = "Purchased " + item.name;
  }
  byId("recordTitle").textContent = "Record " + item.name;
  byId("recordForm").reset();
  setFormValues("recordForm", values);
  openDialog("recordDialog");
}

function saveStockChange(button) {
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
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("button");
  if (savePending) {
    if (button || event.target.closest('a[href^="#"]')) event.preventDefault();
    return;
  }
  if (!button || button.disabled) return;
  if (button.matches("[data-open-capture], [data-close-capture]")) {
    event.preventDefault();
    if (button.hasAttribute("data-close-capture")) closeCapture(button.closest("dialog"));
    else openCapture(button.dataset.openCapture);
    return;
  }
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
    byId("quickStockDialog").close();
  }
  if (button.dataset.lookup) {
    openCapture("barcode");
    showLookup(button.dataset.lookup);
    return;
  }
  if (button.id === "calendarExport") {
    exportCalendar();
    return;
  }
  if (button.id === "startScanner") {
    void readBarcode();
    return;
  }
  if (button.id === "stopScanner") {
    captureSession++;
    stopScanner();
    byId("scannerVideo").hidden = true;
    byId("scannerStatus").textContent = "Camera stopped. You can upload an image or type the code.";
    return;
  }
  if (button.hasAttribute("data-calendar-date")) {
    calendarDetails.open(button);
    return;
  }
  if (button.matches("[data-calendar-view], [data-calendar-today], [data-calendar-step]")) {
    changeCalendar(button);
    return;
  }
  if (!storageReady || conflictPending) return;
  if (button.dataset.edit || button.hasAttribute("data-add-item")) {
    editEssential(button.dataset.edit);
    return;
  }
  if (button.dataset.record || button.dataset.recordProduct) {
    openStockRecord(button.dataset.record, button.dataset.recordProduct);
    return;
  }
  if (button.matches("[data-complete-task], [data-delete-item], [data-remove-adjustment]")) {
    saveStockChange(button);
  }
});

document.addEventListener("input", ({ target }) => {
  if (!(target instanceof Element) || !target.matches("input, select, textarea")) return;
  if (target.closest("form:not(#lookupForm):not(#assistantForm)")) formDirty = true;
  if (target.type === "range") {
    const output = byId(target.name + "Value");
    if (output) output.textContent = target.value;
  }
});

document.addEventListener("change", ({ target }) => {
  if (!(target instanceof Element) || !target.matches("input, select, textarea")) return;
  const picker = target.closest(".preference-picker");
  if (picker) updatePreferenceSummary(picker);
  if (target.id === "calendarCategory") {
    calendarOptions.categoryId = target.value;
    render();
  } else if (target.id === "includePlanned") {
    calendarOptions.includePlan = target.checked;
    render();
  } else if (target.id === "barcodeImage" && target.files[0]) {
    void readBarcode(target.files[0]);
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
if (updateChannel) updateChannel.onmessage = refreshFromOtherTab;
window.addEventListener("focus", refreshVisiblePage);
window.addEventListener("pagehide", () => {
  stopScanner();
  tasks.stop();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refreshVisiblePage();
  else stopScanner();
});
setInterval(() => {
  if (document.visibilityState !== "hidden" && !savePending) void refreshVisiblePage();
}, 60000);
window.addEventListener("hashchange", () => {
  const target = pageName(location.hash.slice(1));
  if (savePending || (target && target !== page)) go(target, true);
});

try {
  state = await load();
  storageReady = true;
} catch {
  startupWarning = "Saved data could not be loaded. Demo data is shown for review only. Reload to retry.";
}
page = pageName(location.hash.slice(1)) || "dashboard";
if (location.hash === "#shop-setup") history.replaceState(null, "", "#shopping");
render();
