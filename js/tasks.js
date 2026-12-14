import {
  byId,
  replaceContent,
  renderTemplate,
  replaceText,
  setAttributes,
  workspacePager,
  formatNumber,
  unitPrice,
  view,
  setText,
  setContent,
  modeLabels,
  formText,
} from "./ui.js";
import { todayISO, candidateDetails, money, addDays, isISODate, validNumber } from "./engine.js";
import {
  taskList,
  taskPurchase,
  availableBudget,
  catalogue,
  currentPlan,
  deferMissionSelection,
  missionSelectionContext,
  missionSelectionNeedsConfirmation,
  recordStock,
  saveMissionSelection,
} from "./household.js";
import { renderQuickStockSummary, setupChoices, setupHousehold, quickStockChange } from "./inventory.js";
import { previewTaskChange, weeklyDecisions } from "./planning.js";
import {
  recognizeReceipt,
  stopReceiptRecognition,
  parseReceiptText,
  parseRoutineSentence,
  renderReceiptReview,
} from "./capture.js";

// 补货、推迟和跳过。每个按钮都带有对应的任务或用品编号。
function taskButton(template, action, id) {
  return renderTemplate(template, (root) => {
    root.querySelector("button").dataset[action] = id;
  });
}

export function taskPlanActions(task, { edit = true, skip = true, restore = true } = {}) {
  if (task.status === "completed") return "";
  const restoreButton = () => taskButton("task-restore", "restoreTask", task.id);
  if (task.status === "cancelled") return restoreButton();
  return renderTemplate("task-plan-actions", (root) => {
    root.querySelector("[data-postpone-task]").dataset.postponeTask = task.id;
    replaceContent(root, "edit", edit ? taskButton("task-edit", "editTask", task.id) : "");
    replaceContent(root, "skip", skip ? taskButton("task-skip", "rejectTask", task.id) : "");
    const canRestore = restore && (task.manual || task.issue);
    replaceContent(root, "restore", canRestore ? restoreButton() : "");
  });
}

export function taskActions(task, state) {
  if (task.status === "completed") return renderTemplate("task-purchased");
  const mission = state.mission;
  const inPlan =
    mission && mission.stage !== "completed" && mission.plan?.some((item) => item.taskId === task.id);
  const source = inPlan ? "mission" : "task";
  const shopping = inPlan && mission.stage === "shopping";
  const unavailable = shopping && mission.unavailableCategoryIds.includes(task.categoryId);
  if (task.status === "cancelled" && !unavailable) return taskPlanActions(task);

  const purchase = unavailable
    ? taskButton("shop-restore-item", "missionAvailable", task.categoryId)
    : renderTemplate("task-purchase", (root) => {
        const button = root.querySelector("button");
        button.dataset.completeTask = task.id;
        button.dataset.purchaseSource = source;
        try {
          taskPurchase(state, task.id, todayISO(), source);
        } catch {
          button.disabled = true;
          button.dataset.unavailable = "";
        }
      });

  return renderTemplate("task-actions", (root) => {
    replaceContent(root, "purchase", purchase);
    replaceContent(
      root,
      "plan",
      unavailable ? "" : taskPlanActions(task, { skip: !shopping, restore: !shopping }),
    );
    replaceContent(
      root,
      "skip",
      shopping && !unavailable
        ? taskButton("task-mission-skip", "missionUnavailable", task.categoryId)
        : "",
    );
    replaceContent(root, "shop", taskButton("task-open-shop", "taskId", task.id));
  });
}

export function renderSkippedTasks(state) {
  const tasks = taskList(state).filter(
    (task) =>
      task.status === "cancelled" &&
      !(state.mission?.stage === "shopping" && state.mission.plan.some((item) => item.taskId === task.id)),
  );
  if (!tasks.length) return "";
  return renderTemplate("task-skipped-list", (root) => {
    replaceContent(
      root,
      "items",
      tasks
        .map((task) =>
          renderTemplate("task-skipped-item", (root) => {
            replaceText(
              root,
              "name",
              state.categories.find((item) => item.id === task.categoryId)?.name || task.categoryId,
            );
            replaceText(root, "date", task.date);
            replaceContent(root, "actions", taskPlanActions(task));
          }),
        )
        .join(""),
    );
    replaceContent(root, "pager", workspacePager("skipped-purchases", "Skipped purchases pagination"));
  });
}

// 替换商品和对比价格
function renderTaskProducts(state, task, selectedId) {
  const plan = currentPlan(state);
  const line = plan.find((item) => item.forecast.category.id === task.categoryId);
  if (!line) return renderTemplate("product-warning");
  const category = line.forecast.category;
  const candidates = candidateDetails(line.forecast, catalogue(state), {
    ...state.prefs,
    budget: availableBudget(state),
  });
  return renderTemplate("product-options", (root) => {
    view(root, "task-products").setAttribute("aria-label", "Compare products for " + category.name);
    replaceText(root, "name", category.name);
    replaceContent(
      root,
      "task-product-list",
      candidates
        .map(({ product, check }) => {
          const eligible = check.status === "Match" && product.pack > 0 && product.price > 0;
          const selected = product.id === selectedId;
          const reason = check.reasons.join(" ") || "Matches your product preferences.";
          return renderTemplate("product-option", (root) => {
            view(root, "product-card").setAttribute(
              "class",
              "task-product-card " + (selected ? "selected" : ""),
            );
            view(root, "match-badge").setAttribute("class", "pill " + (eligible ? "" : "warn"));
            setAttributes(view(root, "choose-button"), {
              class: selected ? "secondary" : "primary",
              "data-task-product": product.id,
              "aria-pressed": selected,
            });
            setAttributes(view(root, "choose-button"), eligible ? {} : { disabled: "", "data-unavailable": "" });
            replaceText(root, "name", product.name);
            replaceText(root, "match-label", eligible ? (selected ? "Selected" : "Matches") : check.status);
            replaceText(root, "price", money(product.price));
            replaceText(root, "pack-size", formatNumber(product.pack));
            replaceText(root, "unit", category.unit);
            replaceText(root, "unit-price", unitPrice(product, category.unit));
            replaceText(
              root,
              "price-source",
              product.priceType === "demo"
                ? " · Demo price"
                : product.priceType === "snapshot"
                  ? " · Saved price"
                  : " · Unverified price",
            );
            replaceText(root, "match-reason", reason);
            replaceText(root, "choose-label", selected ? "Selected" : "Choose this product");
          });
        })
        .join("") || renderTemplate("no-products"),
    );
    replaceContent(
      root,
      "workspace-pager",
      workspacePager("task-products", "Product comparison pagination"),
    );
  });
}

function comparisonRow(label, before, after) {
  return renderTemplate("comparison-row", (row) => {
    setText(row, "th", label);
    setText(row, ".before", before);
    setText(row, ".after", after);
  });
}

function renderTaskComparison(preview, unit = "units") {
  if (!preview) return "";
  const { before, after } = preview;

  let rows = comparisonRow("This purchase", money(before.cost), money(after.cost));
  // 只改一件商品的日期时，不能把它的单价当成整张清单的总价。
  if (!preview.singlePurchase) {
    const label = preview.estimatedReservations ? "Whole plan (estimate)" : "Whole plan";
    rows += comparisonRow(label, money(before.totalCost), money(after.totalCost));
  }
  rows += comparisonRow(
    "Extra stock",
    formatNumber(before.extra) + " " + unit,
    formatNumber(after.extra) + " " + unit,
  );
  rows += comparisonRow("Possible shortage (days)", before.daysSupplyGap, after.daysSupplyGap);

  return renderTemplate("task-comparison", (root) => {
    setContent(root, "tbody", rows);
    const warning = root.querySelector(".notice");
    if (preview.issue) warning.textContent = preview.issue;
    else warning.remove();
  });
}

function renderWeeklyComparison(before, after) {
  return renderTemplate("weekly-comparison", (root) => {
    setText(root, ".old-cost", money(before.summary.thisShopCost));
    setText(root, ".new-cost", money(after.summary.thisShopCost));
    setText(root, ".old-count", before.urgent.length);
    setText(root, ".new-count", after.urgent.length);
  });
}

// 处理库存、采买和小票弹窗中的操作
export function installTasks(app) {
  let receiptRows = [];
  let ocrController = null;
  let taskAction = "edit";
  let confirmationDraft = null;
  let lastPlanUndo = null;
  const forms = [
    "setupForm",
    "quickStockForm",
    "weeklyPlanForm",
    "taskForm",
    "receiptTextForm",
    "receiptReviewForm",
    "routineSentenceForm",
  ];
  const number = (data, key) => Number(data.get(key));
  const pence = (data, key) => Math.round(number(data, key) * 100);

  function notifyError(cause) {
    app.notify(cause instanceof Error ? cause.message : "Please check your entries.", true);
  }

  function stopReading() {
    if (ocrController && byId("receiptStatus"))
      byId("receiptStatus").textContent =
        "Reading stopped. Your draft is still here; read the photo again to continue.";
    ocrController?.abort();
    ocrController = null;
    stopReceiptRecognition();
  }

  function stop() {
    stopReading();
    receiptRows = [];
    confirmationDraft = null;
  }

  function activeShopItem(mission, id) {
    if (mission?.stage === "shopping") return mission.plan.find((item) => item.taskId === id);
  }

  function taskForAction(state, id, action = taskAction) {
    const mission = state.mission;
    const item = activeShopItem(mission, id);
    if (action === "confirm" && item && missionSelectionNeedsConfirmation(state, id))
      return state.tasks.find((task) => task.id === id);
    if (action === "postpone" && item && !mission.unavailableCategoryIds.includes(item.categoryId))
      return taskPurchase(state, id, todayISO(), "mission").task;
    return taskList(state).find((task) => task.id === id);
  }

  function taskEdit(task, data) {
    const id = task.id;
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
      productId: formText(data, "productId"),
      count: number(data, "count"),
      date: formText(data, "date"),
      status: "planned",
    };
  }

  function previewEdit(state, edit) {
    const mission = state.mission;
    const missionItem = activeShopItem(mission, edit.id);
    if (taskAction === "confirm") {
      return previewTaskChange(state, edit, todayISO(), "confirmation");
    }
    const inShop = missionItem && !mission.unavailableCategoryIds.includes(missionItem.categoryId);
    const changeItem = taskAction === "edit" || taskAction === "postpone";
    const source = inShop && changeItem ? "mission" : "task";
    return previewTaskChange(state, edit, todayISO(), source);
  }

  function readTask(state, data) {
    const task = taskForAction(state, formText(data, "taskId"));
    if (!task) throw new Error("This purchase changed. Review the latest plan.");
    return task;
  }

  function updateTaskPreview() {
    const form = byId("taskForm");
    if (!form || !byId("taskDialog")?.open) return;
    confirmationDraft = null;
    byId("taskApply").setAttribute("data-unavailable", "");
    try {
      const state = app.getState();
      const data = new FormData(form);
      const task = readTask(state, data);
      const edit = taskEdit(task, data);
      const unit = state.categories.find((item) => item.id === task.categoryId)?.unit;
      const preview = previewEdit(state, edit);
      const panel = byId("taskPreview");
      panel.innerHTML = renderTaskComparison(preview, unit);
      if (preview.confirmation) {
        const terms = document.createElement("p");
        const selection = preview.nextState.tasks.find((item) => item.id === edit.id).missionSelection;
        terms.textContent = `Review ${preview.after.count} pack(s) of ${selection.productName}, ${selection.pack} ${selection.unit} per pack (${selection.quantity} ${selection.unit} total), at ${money(selection.cost)}. Apply confirms only this item and puts it on the active list. No purchase is recorded.`;
        panel.prepend(terms);
        if (preview.estimatedReservations) {
          const estimate = document.createElement("p");
          estimate.textContent =
            "Whole-plan totals include current-plan estimates for other items awaiting confirmation. Those items stay unconfirmed and cannot be recorded yet.";
          panel.prepend(estimate);
        }
        confirmationDraft = {
          preview,
          edit: structuredClone(edit),
          action: taskAction,
          revision: state.revision,
          missionId: state.mission.id,
          date: todayISO(),
        };
      }
      if (preview.singlePurchase) {
        const dates = document.createElement("p");
        dates.textContent = `Only this confirmed purchase is compared. Date: ${preview.before.date} to ${preview.after.date}. Other selections are unchanged.`;
        panel.prepend(dates);
      }
      if (byId("taskProducts") && ["edit", "confirm"].includes(taskAction)) {
        byId("taskProducts").innerHTML = renderTaskProducts(state, task, edit.productId);
        app.onLayout?.();
      }
      byId("taskApply").toggleAttribute("data-unavailable", !preview.valid);
      app.updateStatus();
    } catch (cause) {
      notifyError(cause);
    }
  }

  function taskButton(id) {
    return [...document.querySelectorAll("[data-mission-edit], [data-edit-task]")].find(
      (button) => (button.dataset.missionEdit ?? button.dataset.editTask) === id,
    );
  }

  function focusButton(button) {
    if (!button?.isConnected) return;
    app.reveal?.(button);
    button.focus({ preventScroll: true });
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
    const fields = byId("taskEditFields");
    fields.hidden = !["edit", "confirm"].includes(action);
    fields.disabled = fields.hidden;
    const putBack = needsConfirmation && state.mission.unavailableCategoryIds.includes(task.categoryId);
    byId("taskTitle").textContent = {
      edit: "Compare & change",
      confirm: putBack ? "Review & put back" : "Review & confirm",
      skip: "See what skipping changes",
      postpone: "Try buying one day later",
      restore: "Restore the suggested purchase",
    }[action];
    byId("taskForm").elements.namedItem("date").min = todayISO();
    app.openDialog("taskDialog");
    updateTaskPreview();
    app.reveal?.(byId("taskProducts")?.querySelector('[aria-pressed="true"]'));
    const opener = taskButton(id);
    byId("taskDialog").onclose = () => {
      confirmationDraft = null;
      focusButton(opener);
    };
  }

  function quickFields() {
    const form = byId("quickStockForm");
    if (!form) return;
    const action = form.elements.namedItem("action").value;
    form.querySelectorAll("[data-quick-fields]").forEach((element) => {
      const kind = element.dataset.quickFields;
      element.hidden = kind === "estimate" ? action === "bought" : kind !== action;
      element.querySelectorAll("input,select").forEach((input) => {
        input.disabled = element.hidden;
      });
    });
  }

  function openQuick(id, kind = "recount") {
    const state = app.getState();
    const category = state.categories.find((item) => item.id === id);
    if (!category) return;
    const pack = category.packSize || setupChoices(state).find((item) => item.id === id)?.packSize || 1;
    byId("quickStockForm").reset();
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
    byId("quickStockUnits").textContent =
      `Amounts are in ${category.unit}. Last recorded: ${category.stock} ${category.unit} on ${category.stockDate || todayISO()}.`;
    byId("quickStockSummary").innerHTML = renderQuickStockSummary(category, state.prefs);
    const dialog = byId("quickStockDialog");
    dialog.querySelector("[data-quick-edit]").dataset.edit = id;
    dialog.querySelector("[data-quick-record]").dataset.record = id;
    dialog.querySelector("[data-quick-delete]").dataset.deleteItem = id;
    dialog.querySelector(".quick-stock-advanced").open = false;
    quickFields();
    app.openDialog("quickStockDialog");
  }

  function weeklyPlan(data) {
    const next = structuredClone(app.getState());
    next.prefs.nextShoppingDate = formText(data, "nextShoppingDate");
    next.prefs.budget = pence(data, "budget");
    if (data.has("mode")) next.prefs.mode = formText(data, "mode");
    return next;
  }

  function updateWeeklyPreview() {
    const form = byId("weeklyPlanForm");
    if (!form || !form.checkValidity()) return;
    const next = weeklyPlan(new FormData(form));
    let target = byId("weeklyPreview");
    if (!target) {
      target = document.createElement("div");
      target.id = "weeklyPreview";
      form.after(target);
    }
    target.innerHTML = renderWeeklyComparison(weeklyDecisions(app.getState()), weeklyDecisions(next));
  }

  function prepareReceipt(value) {
    const state = app.getState();
    receiptRows = parseReceiptText(value, catalogue(state), state.categories, todayISO());
    if (!receiptRows.length)
      throw new Error(
        "No purchase lines were found. Include an item name and its price, or edit the text manually.",
      );
    byId("receiptReview").innerHTML = renderReceiptReview(receiptRows, state);
    byId("receiptStatus").textContent =
      `${receiptRows.length} possible purchase line(s). Review the selected rows before saving.`;
    app.markDirty();
    app.updateStatus();
  }

  async function readReceipt() {
    const file = byId("receiptImage")?.files?.[0];
    if (!file) {
      app.notify("Choose a receipt photo first, or paste receipt text below.", true);
      return;
    }
    ocrController?.abort();
    const controller = new AbortController();
    ocrController = controller;
    const status = byId("receiptStatus");
    app.markDirty();
    try {
      const value = await recognizeReceipt(
        file,
        (update) => {
          if (status.isConnected && !controller.signal.aborted) status.textContent = update;
        },
        controller.signal,
      );
      if (controller.signal.aborted || !status.isConnected) return;
      byId("receiptText").value = value;
      prepareReceipt(value);
    } catch (cause) {
      if (status.isConnected && !controller.signal.aborted)
        status.textContent = cause.message || "Photo could not be read. Paste the text instead.";
    } finally {
      if (ocrController === controller) ocrController = null;
    }
  }

  async function savePlan(preview, edit = null) {
    if (!preview.valid) throw new Error(preview.issue);
    const mission = app.getState().mission;
    const missionItem = edit && activeShopItem(mission, edit.id);
    if (missionItem) {
      if (preview.confirmation) {
        if (
          !missionSelectionNeedsConfirmation(app.getState(), edit.id) ||
          preview.nextState.mission.id !== mission.id
        )
          throw new Error("This selection changed. Review the current shopping list again.");
        const purchase = taskPurchase(preview.nextState, edit.id, todayISO(), "mission");
        const { reservedCost, budget } = missionSelectionContext(
          app.getState(),
          edit.id,
          todayISO(),
          "confirmation",
        );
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
      app.notify("Shopping plan saved. You can undo this change before making another save.");
      if (edit) focusButton(taskButton(edit.id));
    }
  }

  async function submit(form) {
    const id = form.getAttribute("id");
    const data = new FormData(form);
    if (id === "receiptTextForm") {
      prepareReceipt(formText(data, "receiptText"));
      return;
    }
    if (id === "routineSentenceForm") {
      const routine = parseRoutineSentence(formText(data, "sentence"), todayISO());
      app.setFormValues("adjustmentForm", routine);
      app.markDirty();
      byId("routineDraft").hidden = false;
      byId("routineDraft").textContent =
        `${routine.label}: ${routine.start}–${routine.end}, ×${routine.multiplier}. Review the fields below, then choose Add scenario. ${routine.reason}`;
      app.notify(
        "Routine draft prepared. Review the dates and multiplier, then add the scenario to save it.",
      );
      return;
    }
    if (id === "setupForm") {
      const items = data.getAll("itemIds").map((id) => {
        const remaining = formText(data, "remaining-" + id);
        const item = {
          id,
          packSize: number(data, "pack-" + id),
          remaining: remaining === "keep" ? "keep" : number(data, "remaining-" + id),
        };
        if (formText(data, "daily-" + id)) item.daily = number(data, "daily-" + id);
        return item;
      });
      const input = {
        householdSize: number(data, "householdSize"),
        budget: pence(data, "budget"),
        monthlyBudget: pence(data, "monthlyBudget"),
        nextShoppingDate: formText(data, "nextShoppingDate"),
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
      await app.persist(next, "Your household is ready. Your weekly refill list has been updated.");
      return;
    }
    if (id === "quickStockForm") {
      const action = formText(data, "action");
      const input = {
        categoryId: formText(data, "categoryId"),
        action,
        note: formText(data, "note"),
        packSize: number(data, "packSize"),
        date: formText(data, "date"),
      };
      if (action === "bought") {
        input.count = number(data, "count");
        if (formText(data, "cost")) input.cost = pence(data, "cost");
      } else {
        input.remaining = number(data, "remaining");
        if (action === "recount" && formText(data, "quantity")) {
          input.quantity = number(data, "quantity");
        }
      }
      const next = quickStockChange(app.getState(), input);
      await app.persist(next, "Stock updated.");
      return;
    }
    if (id === "weeklyPlanForm") {
      if (app.getState().mission?.stage === "shopping")
        throw new Error(
          "This shop has already started. Its confirmed date and list cannot be changed here. Finish this shop before planning another date or budget.",
        );
      const next = weeklyPlan(data);
      const { nextShoppingDate: date, budget, mode } = next.prefs;
      if (
        !isISODate(date) ||
        date < todayISO() ||
        date > addDays(todayISO(), 90) ||
        !validNumber(budget, 0, 20000, true) ||
        !Object.hasOwn(modeLabels, mode)
      )
        throw new Error("Choose a shopping date in the next 90 days and a budget from £0 to £200.");
      await app.persist(
        next,
        "Shop updated. Review the recalculated list before shopping.",
        "weeklyPlanForm",
      );
      return;
    }
    if (id === "taskForm") {
      const state = app.getState();
      const task = readTask(state, data);
      const edit = taskEdit(task, data);
      let preview;
      if (taskAction === "confirm") {
        const draft = confirmationDraft;
        if (
          !missionSelectionNeedsConfirmation(state, edit.id) ||
          !draft ||
          draft.action !== taskAction ||
          draft.revision !== state.revision ||
          draft.missionId !== state.mission?.id ||
          state.mission?.stage !== "shopping" ||
          draft.date !== todayISO() ||
          JSON.stringify(draft.edit) !== JSON.stringify(edit)
        ) {
          confirmationDraft = null;
          throw new Error(
            "This comparison changed. Review the product, quantity and price again before applying.",
          );
        }
        preview = draft.preview;
      } else preview = previewEdit(state, edit);
      await savePlan(preview, ["edit", "confirm", "postpone"].includes(taskAction) ? edit : null);
      return;
    }
    if (id === "receiptReviewForm") {
      if (!data.has("reviewConfirmed"))
        throw new Error("Confirm that you checked the selected items, units, dates and GBP totals.");
      const ids = new Set(data.getAll("selected").map(String));
      const selected = receiptRows.filter((row) => ids.has(row.id));
      if (!selected.length) throw new Error("Select at least one purchase line to record.");
      const next = structuredClone(app.getState());
      // All lines are checked on a clone; one bad row cannot partially save a receipt.
      for (const row of selected) {
        const categoryId = formText(data, "category-" + row.id);
        const name = formText(data, "name-" + row.id);
        const pack = number(data, "pack-" + row.id);
        const count = number(data, "count-" + row.id);
        const cost = pence(data, "cost-" + row.id);
        const date = formText(data, "date-" + row.id);
        if (
          !name ||
          !next.categories.some((item) => item.id === categoryId) ||
          formText(data, "pack-" + row.id) === "" ||
          !validNumber(pack, 0.01, 100000) ||
          !validNumber(count, 1, 100, true) ||
          formText(data, "cost-" + row.id) === "" ||
          !validNumber(cost, 0, 20000, true) ||
          !isISODate(date) ||
          date > todayISO()
        )
          throw new Error(
            `Review the essential, pack, count, date and GBP total for “${name || row.name}”.`,
          );
        const products = catalogue(next);
        const known = products.find(
          (product) =>
            product.id === row.productId && product.category === categoryId && product.pack === pack,
        );
        let productId = known?.id;
        if (
          data.has("rememberProducts") &&
          cost > 0 &&
          cost % count === 0 &&
          (!known || known.price !== cost / count)
        ) {
          const existing = products.find(
            (product) =>
              product.category === categoryId &&
              product.name.toLowerCase() === name.toLowerCase() &&
              product.pack === pack &&
              product.price === cost / count,
          );
          if (existing) productId = existing.id;
          else {
            productId = "receipt-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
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
    if (!(event.target instanceof HTMLFormElement) || !forms.includes(event.target.getAttribute("id")))
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    if (!["receiptReviewForm", "setupForm"].includes(event.target.id) && !event.target.reportValidity())
      return;
    void submit(event.target).catch(notifyError);
  });

  const taskButtons = {
    editTask: "edit",
    rejectTask: "skip",
    postponeTask: "postpone",
    restoreTask: "restore",
  };

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const data = button.dataset;
    const key = Object.keys(taskButtons).find((name) => data[name]);
    const receiptButton = ["receiptRead", "receiptCancel", "receiptDiscard"].includes(button.id);
    const stockButton = "setupHousehold" in data || data.quickStock;
    if (!key && !receiptButton && !stockButton && !data.taskProduct && !("undoPlan" in data)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (data.taskProduct) {
        byId("taskForm").elements.namedItem("productId").value = data.taskProduct;
        app.markDirty();
        updateTaskPreview();
        const selected = [...byId("taskProducts").querySelectorAll("[data-task-product]")].find(
          (item) => item.dataset.taskProduct === data.taskProduct,
        );
        focusButton(selected);
        return;
      }
      if ("setupHousehold" in data) {
        app.openDialog("setupDialog");
        return;
      }
      if (data.quickStock) {
        openQuick(data.quickStock, data.quickKind);
        return;
      }
      if (key) {
        const confirmItem = key === "editTask" && data.confirmMissionTask === "true";
        openTask(data[key], confirmItem ? "confirm" : taskButtons[key]);
        return;
      }
      if ("undoPlan" in data) {
        const state = app.getState();
        if (!lastPlanUndo || state.revision !== lastPlanUndo.revision)
          throw new Error("Another save has happened. Review the current plan before editing again.");
        const next = structuredClone(state);
        next.tasks = structuredClone(lastPlanUndo.tasks);
        if (lastPlanUndo.missionId === next.mission?.id && lastPlanUndo.unavailableCategoryIds)
          next.mission.unavailableCategoryIds = [...lastPlanUndo.unavailableCategoryIds];
        lastPlanUndo = null;
        void app.persist(next, "Last plan edit undone. The previous shopping choices are restored.");
        return;
      }
      if (button.id === "receiptRead") {
        void readReceipt();
        return;
      }
      if (button.id === "receiptCancel") {
        stopReading();
        byId("receiptStatus").textContent = "Reading cancelled. You can paste or edit the receipt text.";
        return;
      }
      if (button.id === "receiptDiscard") {
        if (!confirm("Discard this receipt draft? Nothing has been recorded yet.")) return;
        receiptRows = [];
        byId("receiptReview").innerHTML = "";
        byId("receiptStatus").textContent = "Draft discarded. No purchase records were changed.";
      }
    } catch (cause) {
      notifyError(cause);
    }
  });

  function inputChanged(event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches("input,select,textarea")) return;
    const form = target.form;
    if (form?.id === "taskForm") updateTaskPreview();
    if (form?.id === "weeklyPlanForm") updateWeeklyPreview();
    if (form?.id === "quickStockForm" && target.name === "action") {
      form.elements.namedItem("quantity").value = "";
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
    hasDraft: () => ocrController !== null || receiptRows.length > 0,
    saved: () => {
      lastPlanUndo = null;
      confirmationDraft = null;
    },
    undoMarkup: () =>
      lastPlanUndo && lastPlanUndo.revision === app.getState().revision ? renderTemplate("undo-plan") : "",
  };
}
