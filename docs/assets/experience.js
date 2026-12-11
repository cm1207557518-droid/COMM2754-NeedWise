import { renderQuickStockSummary } from "./quick-entry-view.js?v=0.4.42";
import { renderTemplate } from "./dom.js?v=0.4.42";
import { addDays, money, todayISO } from "./engine.js?v=0.4.42";
import {
  catalogue,
  deferMissionSelection,
  missionSelectionContext,
  missionSelectionNeedsConfirmation,
  recordStock,
  saveMissionSelection,
  taskList,
  taskPurchase,
} from "./household.js?v=0.4.42";
import {
  setupChoices,
  setupHousehold,
  quickStockChange,
} from "./quick-entry.js?v=0.4.42";
import { previewTaskChange, weeklyDecisions } from "./planning.js?v=0.4.42";
import { renderTaskProducts } from "./task-products-view.js?v=0.4.42";
import { modeLabels } from "./ui.js?v=0.4.42";
import {
  renderTaskComparison,
  renderWeeklyComparison,
} from "./decision-view.js?v=0.4.42";
import {
  recognizeReceipt,
  stopReceiptRecognition,
  parseReceiptText,
  parseRoutineSentence,
} from "./capture.js?v=0.4.42";
import { renderReceiptReview } from "./capture-view.js?v=0.4.42";

// New, short planning flows live here; app.js still owns storage and navigation.
export function installExperience(app) {
  let receiptRows = [];
  let ocrController = null;
  let readingReceipt = false;
  let taskAction = "edit";
  let confirmationDraft = null;
  let lastPlanUndo = null;
  const get = (id) => document.getElementById(id);
  const forms = [
    "setupForm",
    "quickStockForm",
    "weeklyPlanForm",
    "taskForm",
    "receiptTextForm",
    "receiptReviewForm",
    "routineSentenceForm",
  ];
  const text = (data, key) => String(data.get(key) ?? "").trim();
  const number = (data, key) => Number(data.get(key));
  const checkedDate = (date) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + "T00:00:00Z")) &&
    new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date;
  const valid = (value, min, max, integer = false) =>
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    (!integer || Number.isInteger(value));

  function notifyError(cause) {
    app.notify(
      cause instanceof Error ? cause.message : "Please check your entries.",
      true,
    );
  }

  function stopReading() {
    if (readingReceipt && get("receiptStatus"))
      get("receiptStatus").textContent =
        "Reading stopped. Your draft is still here; read the photo again to continue.";
    ocrController?.abort();
    ocrController = null;
    readingReceipt = false;
    stopReceiptRecognition();
  }

  function stop() {
    stopReading();
    receiptRows = [];
    confirmationDraft = null;
  }

  function taskForAction(state, id, action = taskAction) {
    const mission = state.mission;
    const item = ["edit", "confirm", "postpone"].includes(action) && mission?.stage === "shopping"
      ? mission.plan.find((entry) => entry.taskId === id)
      : null;
    if (action === "confirm" && item && missionSelectionNeedsConfirmation(state, id))
      return state.tasks.find((task) => task.id === id);
    if (action === "postpone" && item && !mission.unavailableCategoryIds.includes(item.categoryId))
      return taskPurchase(state, id, todayISO(), "mission").task;
    return taskList(state).find((task) => task.id === id);
  }

  function taskEdit() {
    const data = new FormData(get("taskForm"));
    const id = text(data, "taskId");
    const task = taskForAction(app.getState(), id);
    if (!task)
      throw new Error("This purchase changed. Review the latest plan.");
    if (taskAction === "skip") return { id, status: "cancelled" };
    if (taskAction === "restore") return { id, restore: true };
    if (taskAction === "postpone")
      return {
        id,
        date: addDays(task.date < todayISO() ? todayISO() : task.date, 1),
        status: "postponed",
      };
    return {
      id,
      productId: text(data, "productId"),
      count: number(data, "count"),
      date: text(data, "date"),
      status: "planned",
    };
  }

  function previewEdit(state, edit) {
    const mission = state.mission;
    const missionItem = mission?.stage === "shopping"
      ? mission.plan.find((item) => item.taskId === edit.id)
      : null;
    if (taskAction === "postpone" && missionItem &&
        !mission.unavailableCategoryIds.includes(missionItem.categoryId))
      return previewTaskChange(state, edit, todayISO(), "mission");
    if (taskAction === "confirm")
      return previewTaskChange(state, edit, todayISO(), "confirmation");
    const source = taskAction === "edit" && missionItem && !mission.unavailableCategoryIds.includes(missionItem.categoryId)
      ? "mission" : "task";
    return previewTaskChange(state, edit, todayISO(), source);
  }

  function updateTaskPreview() {
    const form = get("taskForm");
    if (!form || !get("taskDialog")?.open) return;
    confirmationDraft = null;
    get("taskApply").setAttribute("data-unavailable", "");
    try {
      const edit = taskEdit();
      const state = app.getState();
      const task = taskForAction(state, edit.id);
      const unit = state.categories.find(
        (item) => item.id === task?.categoryId,
      )?.unit;
      const preview = previewEdit(state, edit);
      const panel = get("taskPreview");
      panel.innerHTML = renderTaskComparison(preview, unit);
      if (preview.confirmation) {
        const terms = document.createElement("p");
        const selection = preview.nextState.tasks.find((item) => item.id === edit.id).missionSelection;
        terms.textContent = `Review ${preview.after.count} pack(s) of ${selection.productName}, ${selection.pack} ${selection.unit} per pack (${selection.quantity} ${selection.unit} total), at ${money(selection.cost)}. Apply confirms only this item and puts it on the active list. No purchase is recorded.`;
        panel.prepend(terms);
        const totalLabel = panel.querySelector('[data-view="tbody"] tr:nth-child(2)')?.querySelector("th, td");
        if (totalLabel) totalLabel.textContent = "Whole plan (estimate)";
        if (preview.estimatedReservations) {
          const estimate = document.createElement("p");
          estimate.textContent = "Whole-plan totals include current-plan estimates for other items awaiting confirmation. Those items stay unconfirmed and cannot be recorded yet.";
          panel.prepend(estimate);
        }
        confirmationDraft = { preview, edit: structuredClone(edit), action: taskAction, revision: state.revision,
          missionId: state.mission.id, date: todayISO() };
      }
      const missionPostponement = taskAction === "postpone" && state.mission?.stage === "shopping" &&
        state.mission.plan.some((item) => item.taskId === edit.id &&
          !state.mission.unavailableCategoryIds.includes(item.categoryId));
      if (missionPostponement) {
        panel.querySelector('[data-view="tbody"] tr:nth-child(2)')?.remove();
        const dates = document.createElement("p");
        dates.textContent = `Only this confirmed purchase is compared. Date: ${preview.before.date} to ${preview.after.date}. Other selections are unchanged.`;
        panel.prepend(dates);
      }
      if (get("taskProducts") && ["edit", "confirm"].includes(taskAction)) {
        get("taskProducts").innerHTML = renderTaskProducts(
          state,
          task,
          edit.productId,
        );
        app.onLayout?.();
      }
      get("taskApply").toggleAttribute("data-unavailable", !preview.valid);
      app.updateStatus();
    } catch (cause) {
      notifyError(cause);
    }
  }

  function openTask(id, action = "edit", proposed = null) {
    const state = app.getState();
    if (action === "confirm" && !missionSelectionNeedsConfirmation(state, id))
      throw new Error("This selection changed. Review the current shopping list again.");
    const task = taskForAction(state, id, action);
    if (!task) return;
    taskAction = action;
    confirmationDraft = null;
    const needsConfirmation = action === "confirm";
    app.setFormValues("taskForm", {
      taskId: id,
      taskAction: action,
      productId: proposed?.productId ?? task.productId,
      count: proposed?.count ?? task.count,
      date: proposed?.date ?? (needsConfirmation && task.date < todayISO() ? todayISO() : task.date),
    });
    get("taskEditFields").hidden = !["edit", "confirm"].includes(action);
    get("taskEditFields").disabled = !["edit", "confirm"].includes(action);
    get("taskTitle").textContent = {
      edit: "Compare & change",
      confirm: "Review & confirm",
      skip: "See what skipping changes",
      postpone: "Try buying one day later",
      restore: "Restore the suggested purchase",
    }[action];
    if (needsConfirmation) get("taskTitle").textContent =
      state.mission.unavailableCategoryIds.includes(task.categoryId) ? "Review & put back" : "Review & confirm";
    get("taskForm").elements.namedItem("date").min = todayISO();
    app.openDialog("taskDialog");
    updateTaskPreview();
    app.reveal?.(get("taskProducts")?.querySelector('[aria-pressed="true"]'));
    const opener = [...document.querySelectorAll("[data-mission-edit], [data-edit-task]")].find(
      (button) => (button.dataset.missionEdit ?? button.dataset.editTask) === id,
    );
    get("taskDialog").onclose = () => {
      confirmationDraft = null;
      if (opener?.isConnected) {
        app.reveal?.(opener);
        opener.focus({ preventScroll: true });
      }
    };
  }

  function quickFields() {
    const form = get("quickStockForm");
    if (!form) return;
    const action = form.elements.namedItem("action").value;
    form.querySelectorAll("[data-quick-fields]").forEach((element) => {
      const kind = element.dataset.quickFields;
      element.hidden =
        kind === "bought"
          ? action !== "bought"
          : kind === "estimate"
            ? action === "bought"
            : action !== "recount";
      element.querySelectorAll("input,select").forEach((input) => {
        input.disabled = element.hidden;
        input.required = !element.hidden && input.hasAttribute("data-required");
      });
    });
  }

  function openQuick(id, kind = "recount") {
    const state = app.getState();
    const category = state.categories.find((item) => item.id === id);
    if (!category) return;
    const pack =
      category.packSize ||
      setupChoices(state).find((item) => item.id === id)?.packSize ||
      1;
    get("quickStockForm").reset();
    app.setFormValues("quickStockForm", {
      categoryId: id,
      action: kind === "purchase" ? "bought" : kind,
      packSize: pack,
      count: 1,
      cost: "",
      date: todayISO(),
      remaining: kind === "low" ? 0.1 : 0.5,
      quantity: "",
    });
    get("quickStockUnits").textContent =
      `Amounts are in ${category.unit}. Last recorded: ${category.stock} ${category.unit} on ${category.stockDate || todayISO()}.`;
    get("quickStockTitle").textContent = "Update stock";
    get("quickStockSummary").innerHTML = renderQuickStockSummary(
      category,
      state.prefs,
    );
    const dialog = get("quickStockDialog");
    dialog.querySelector("[data-quick-edit]").dataset.edit = id;
    dialog.querySelector("[data-quick-record]").dataset.record = id;
    dialog.querySelector("[data-quick-delete]").dataset.deleteItem = id;
    dialog.querySelector(".quick-stock-advanced").open = false;
    quickFields();
    app.openDialog("quickStockDialog");
  }

  function updateWeeklyPreview() {
    const form = get("weeklyPlanForm");
    if (!form || !form.checkValidity()) return;
    const data = new FormData(form);
    const next = structuredClone(app.getState());
    next.prefs.nextShoppingDate = text(data, "nextShoppingDate");
    next.prefs.budget = Math.round(number(data, "budget") * 100);
    if (data.has("mode")) next.prefs.mode = text(data, "mode");
    let target = get("weeklyPreview");
    if (!target) {
      target = document.createElement("div");
      target.id = "weeklyPreview";
      form.after(target);
    }
    target.innerHTML = renderWeeklyComparison(
      weeklyDecisions(app.getState()),
      weeklyDecisions(next),
    );
  }

  function prepareReceipt(value) {
    const state = app.getState();
    receiptRows = parseReceiptText(
      value,
      catalogue(state),
      state.categories,
      todayISO(),
    );
    if (!receiptRows.length)
      throw new Error(
        "No purchase lines were found. Include an item name and its price, or edit the text manually.",
      );
    get("receiptReview").innerHTML = renderReceiptReview(receiptRows, state);
    get("receiptStatus").textContent =
      `${receiptRows.length} possible purchase line(s). Review the selected rows before saving.`;
    app.markDirty();
    app.updateStatus();
  }

  async function readReceipt() {
    const file = get("receiptImage")?.files?.[0];
    if (!file) {
      app.notify(
        "Choose a receipt photo first, or paste receipt text below.",
        true,
      );
      return;
    }
    ocrController?.abort();
    ocrController = new AbortController();
    const controller = ocrController;
    readingReceipt = true;
    const status = get("receiptStatus");
    app.markDirty();
    try {
      const value = await recognizeReceipt(
        file,
        (update) => {
          if (status.isConnected && !controller.signal.aborted)
            status.textContent = update;
        },
        controller.signal,
      );
      if (controller.signal.aborted || !status.isConnected) return;
      get("receiptText").value = value;
      readingReceipt = false;
      prepareReceipt(value);
    } catch (cause) {
      if (status.isConnected && !controller.signal.aborted)
        status.textContent = controller.signal.aborted
          ? "Reading cancelled. You can paste or edit the text manually."
          : cause.message || "Photo could not be read. Paste the text instead.";
    } finally {
      if (ocrController === controller) {
        ocrController = null;
        readingReceipt = false;
      }
    }
  }

  async function savePlan(preview, edit = null) {
    if (!preview.valid) throw new Error(preview.issue);
    const mission = app.getState().mission;
    const missionItem =
      edit && mission?.stage === "shopping"
        ? mission.plan.find((item) => item.taskId === edit.id)
        : null;
    if (missionItem) {
      if (preview.confirmation) {
        if (!missionSelectionNeedsConfirmation(app.getState(), edit.id) ||
            preview.nextState.mission.id !== mission.id)
          throw new Error("This selection changed. Review the current shopping list again.");
        const purchase = taskPurchase(preview.nextState, edit.id, todayISO(), "mission");
        const { reservedCost, budget } = missionSelectionContext(app.getState(), edit.id, todayISO(), "confirmation");
        if (purchase.cost + reservedCost > budget)
          throw new Error("This confirmed selection would exceed the remaining shopping budget.");
      } else if (edit.status === "postponed" && edit.productId === undefined && edit.count === undefined) {
        // A date-only save validates only this frozen purchase.
        if (!mission.unavailableCategoryIds.includes(missionItem.categoryId))
          taskPurchase(preview.nextState, edit.id, todayISO(), "mission");
      } else if (mission.unavailableCategoryIds.includes(missionItem.categoryId))
        deferMissionSelection(preview.nextState, edit.id, mission.id);
      else saveMissionSelection(preview.nextState, edit.id, mission.id);
    }
    const previousTasks = structuredClone(app.getState().tasks);
    const saved = await app.persist(
      preview.nextState,
      "Shopping plan saved. The comparison is now part of your plan.",
    );
    if (saved) {
      lastPlanUndo = {
        tasks: previousTasks,
        revision: app.getState().revision,
        missionId: preview.confirmation ? mission.id : null,
        unavailableCategoryIds: preview.confirmation ? [...mission.unavailableCategoryIds] : null,
      };
      app.notify(
        "Shopping plan saved. You can undo this change before making another save.",
      );
      const opener = [...document.querySelectorAll("[data-mission-edit], [data-edit-task]")].find(
        (button) => (button.dataset.missionEdit ?? button.dataset.editTask) === edit?.id,
      );
      if (opener) {
        app.reveal?.(opener);
        opener.focus({ preventScroll: true });
      }
    }
  }

  async function submit(form) {
    const id = form.getAttribute("id");
    const data = new FormData(form);
    if (id === "receiptTextForm") {
      prepareReceipt(text(data, "receiptText"));
      return;
    }
    if (id === "routineSentenceForm") {
      const routine = parseRoutineSentence(text(data, "sentence"), todayISO());
      app.setFormValues("adjustmentForm", routine);
      app.markDirty();
      get("routineDraft").hidden = false;
      get("routineDraft").textContent =
        `${routine.label}: ${routine.start}–${routine.end}, ×${routine.multiplier}. Review the fields below, then choose Add scenario. ${routine.reason}`;
      app.notify(
        "Routine draft prepared. Review the dates and multiplier, then add the scenario to save it.",
      );
      return;
    }
    if (id === "setupForm") {
      const items = data
        .getAll("itemIds")
        .map(String)
        .map((itemId) => ({
          id: itemId,
          packSize: number(data, "pack-" + itemId),
          remaining:
            text(data, "remaining-" + itemId) === "keep"
              ? "keep"
              : number(data, "remaining-" + itemId),
          ...(text(data, "daily-" + itemId) !== ""
            ? { daily: number(data, "daily-" + itemId) }
            : {}),
        }));
      const input = {
        householdSize: number(data, "householdSize"),
        budget: Math.round(number(data, "budget") * 100),
        monthlyBudget: Math.round(number(data, "monthlyBudget") * 100),
        nextShoppingDate: text(data, "nextShoppingDate"),
        items,
        replace: data.has("replace"),
      };
      const next = setupHousehold(app.getState(), input);
      if (
        input.replace &&
        !confirm(
          `Use these ${items.length} essentials as your cupboard? Unselected essentials and their local products will be removed; stock history is retained.`,
        )
      )
        return;
      await app.persist(
        next,
        "Your household is ready. Your weekly refill list has been updated.",
      );
      return;
    }
    if (id === "quickStockForm") {
      const action = text(data, "action");
      const input = {
        categoryId: text(data, "categoryId"),
        action,
        note: text(data, "note"),
        packSize: number(data, "packSize"),
        date: text(data, "date"),
        ...(action === "bought"
          ? {
              count: number(data, "count"),
              ...(text(data, "cost") !== ""
                ? { cost: Math.round(number(data, "cost") * 100) }
                : {}),
            }
          : {
              remaining: number(data, "remaining"),
              ...(action === "recount" && text(data, "quantity") !== ""
                ? { quantity: number(data, "quantity") }
                : {}),
            }),
      };
      const next = quickStockChange(app.getState(), input);
      await app.persist(next, "Stock updated.");
      return;
    }
    if (id === "weeklyPlanForm") {
      if (app.getState().mission?.stage === "shopping")
        throw new Error(
          "This shop has already started. Its confirmed date and list cannot be changed here. Finish this shop before planning another date or budget.",
        );
      const date = text(data, "nextShoppingDate");
      const budget = Math.round(number(data, "budget") * 100);
      const mode = data.has("mode")
        ? text(data, "mode")
        : app.getState().prefs.mode;
      if (
        !checkedDate(date) ||
        date < todayISO() ||
        date > addDays(todayISO(), 90) ||
        !valid(budget, 0, 20000, true) ||
        !Object.hasOwn(modeLabels, mode)
      )
        throw new Error(
          "Choose a shopping date in the next 90 days and a budget from £0 to £200.",
        );
      const next = structuredClone(app.getState());
      next.prefs.nextShoppingDate = date;
      next.prefs.budget = budget;
      next.prefs.mode = mode;
      await app.persist(
        next,
        "Shop updated. Review the recalculated list before shopping.",
        false,
        "weeklyPlanForm",
      );
      return;
    }
    if (id === "taskForm") {
      const edit = taskEdit();
      const state = app.getState();
      let preview;
      if (taskAction === "confirm") {
        const draft = confirmationDraft;
        if (!missionSelectionNeedsConfirmation(state, edit.id) || !draft || draft.action !== taskAction ||
            draft.revision !== state.revision || draft.missionId !== state.mission?.id ||
            state.mission?.stage !== "shopping" || draft.date !== todayISO() ||
            JSON.stringify(draft.edit) !== JSON.stringify(edit)) {
          confirmationDraft = null;
          throw new Error("This comparison changed. Review the product, quantity and price again before applying.");
        }
        preview = draft.preview;
      } else preview = previewEdit(state, edit);
      await savePlan(
        preview,
        ["edit", "confirm", "postpone"].includes(taskAction) ? edit : null,
      );
      return;
    }
    if (id === "receiptReviewForm") {
      if (!data.has("reviewConfirmed"))
        throw new Error(
          "Confirm that you checked the selected items, units, dates and GBP totals.",
        );
      const ids = new Set(data.getAll("selected").map(String));
      const selected = receiptRows.filter((row) => ids.has(row.id));
      if (!selected.length)
        throw new Error("Select at least one purchase line to record.");
      const next = structuredClone(app.getState());
      // All lines are checked on a clone; one bad row cannot partially save a receipt.
      for (const row of selected) {
        const categoryId = text(data, "category-" + row.id);
        const name = text(data, "name-" + row.id);
        const pack = number(data, "pack-" + row.id);
        const count = number(data, "count-" + row.id);
        const cost = Math.round(number(data, "cost-" + row.id) * 100);
        const date = text(data, "date-" + row.id);
        if (
          !name ||
          !next.categories.some((item) => item.id === categoryId) ||
          text(data, "pack-" + row.id) === "" ||
          !valid(pack, 0.01, 100000) ||
          !valid(count, 1, 100, true) ||
          text(data, "cost-" + row.id) === "" ||
          !valid(cost, 0, 20000, true) ||
          !checkedDate(date) ||
          date > todayISO()
        )
          throw new Error(
            `Review the essential, pack, count, date and GBP total for “${name || row.name}”.`,
          );
        let productId;
        const known = catalogue(next).find(
          (product) =>
            product.id === row.productId &&
            product.category === categoryId &&
            product.pack === pack,
        );
        if (known) productId = known.id;
        if (
          data.has("rememberProducts") &&
          cost > 0 &&
          cost % count === 0 &&
          (!known || known.price !== cost / count)
        ) {
          const existing = catalogue(next).find(
            (product) =>
              product.category === categoryId &&
              product.name.toLowerCase() === name.toLowerCase() &&
              product.pack === pack &&
              product.price === cost / count,
          );
          if (existing) productId = existing.id;
          else {
            productId =
              "receipt-" +
              Date.now().toString(36) +
              "-" +
              Math.random().toString(36).slice(2, 7);
            next.customProducts.push({
              id: productId,
              category: categoryId,
              name,
              pack,
              price: cost / count,
              fragrance: known?.fragrance || "unknown",
              barcode: productId.toUpperCase(),
              ingredients: known?.ingredients || [],
              ingredientsKnown: known?.ingredientsKnown || false,
              brand: known?.brand || "",
              eco: known?.eco || "unknown",
              discount: 0,
              source: "User-reviewed receipt",
              priceDate: date,
              priceType: "snapshot",
            });
          }
        }
        recordStock(next, {
          categoryId,
          kind: "purchase",
          quantity: pack * count,
          cost,
          date,
          ...(productId ? { productId } : {}),
          note: `Receipt: ${count} × ${name}`,
        });
        next.categories.find((item) => item.id === categoryId).packSize = pack;
      }
      await app.persist(
        next,
        `${selected.length} reviewed purchase line(s) saved together. Stock and budgets updated.`,
      );
    }
  }

  document.addEventListener("submit", (event) => {
    if (
      !(event.target instanceof HTMLFormElement) ||
      !forms.includes(event.target.getAttribute("id"))
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    if (
      !["receiptReviewForm", "setupForm"].includes(event.target.id) &&
      !event.target.reportValidity()
    )
      return;
    void submit(event.target).catch(notifyError);
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const isOurAction =
      button.hasAttribute("data-setup-household") ||
      button.hasAttribute("data-quick-stock") ||
      button.hasAttribute("data-calendar-item") ||
      button.hasAttribute("data-task-product") ||
      [
        "editTask",
        "rejectTask",
        "postponeTask",
        "restoreTask",
        "undoPlan",
      ].some((key) => key in button.dataset) ||
      ["receiptRead", "receiptCancel", "receiptDiscard"].includes(button.id);
    if (!isOurAction) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (button.dataset.taskProduct) {
        get("taskForm").elements.namedItem("productId").value =
          button.dataset.taskProduct;
        app.markDirty();
        updateTaskPreview();
        const selected = [
          ...get("taskProducts").querySelectorAll("[data-task-product]"),
        ].find(
          (item) => item.dataset.taskProduct === button.dataset.taskProduct,
        );
        app.reveal?.(selected);
        selected?.focus({ preventScroll: true });
        return;
      }
      if (button.hasAttribute("data-setup-household")) {
        app.openDialog("setupDialog");
        return;
      }
      if (button.dataset.quickStock) {
        openQuick(
          button.dataset.quickStock,
          button.dataset.quickKind || "recount",
        );
        return;
      }
      if (button.dataset.calendarItem) {
        app.showCalendar(
          button.dataset.calendarItem,
          button.dataset.calendarDate || todayISO(),
        );
        return;
      }
      for (const [key, action] of [
        ["editTask", "edit"],
        ["rejectTask", "skip"],
        ["postponeTask", "postpone"],
        ["restoreTask", "restore"],
      ])
        if (button.dataset[key]) {
          openTask(button.dataset[key], key === "editTask" && button.dataset.confirmMissionTask === "true" ? "confirm" : action);
          return;
        }
      if (button.hasAttribute("data-undo-plan")) {
        const state = app.getState();
        if (!lastPlanUndo || state.revision !== lastPlanUndo.revision)
          throw new Error(
            "Another save has happened. Review the current plan before editing again.",
          );
        const next = structuredClone(state);
        next.tasks = structuredClone(lastPlanUndo.tasks);
        if (lastPlanUndo.missionId === next.mission?.id && lastPlanUndo.unavailableCategoryIds)
          next.mission.unavailableCategoryIds = [...lastPlanUndo.unavailableCategoryIds];
        lastPlanUndo = null;
        void app.persist(
          next,
          "Last plan edit undone. The previous shopping choices are restored.",
        );
        return;
      }
      if (button.id === "receiptRead") {
        void readReceipt();
        return;
      }
      if (button.id === "receiptCancel") {
        ocrController?.abort();
        stopReceiptRecognition();
        readingReceipt = false;
        get("receiptStatus").textContent =
          "Reading cancelled. You can paste or edit the receipt text.";
        return;
      }
      if (button.id === "receiptDiscard") {
        if (
          !confirm("Discard this receipt draft? Nothing has been recorded yet.")
        )
          return;
        receiptRows = [];
        get("receiptReview").innerHTML = "";
        get("receiptStatus").textContent =
          "Draft discarded. No purchase records were changed.";
      }
    } catch (cause) {
      notifyError(cause);
    }
  });

  function inputChanged(event) {
    const target = event.target;
    if (
      !(
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      )
    )
      return;
    if (target.closest("#taskForm")) updateTaskPreview();
    if (target.closest("#weeklyPlanForm")) updateWeeklyPreview();
    if (target.closest("#quickStockForm") && target.name === "action") {
      get("quickStockForm").elements.namedItem("quantity").value = "";
      quickFields();
    }
  }
  document.addEventListener("input", inputChanged);
  document.addEventListener("change", inputChanged);

  return {
    openTask,
    openQuick,
    stopReading,
    updateWeeklyPreview,
    stop,
    hasDraft: () => readingReceipt || receiptRows.length > 0,
    saved: () => {
      lastPlanUndo = null;
      confirmationDraft = null;
    },
    undoMarkup: () =>
      lastPlanUndo && lastPlanUndo.revision === app.getState().revision
        ? renderTemplate("experience-install-experience-secondary")
        : "",
  };
}
