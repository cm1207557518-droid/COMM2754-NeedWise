import { products } from "./data.js";
import {
  addDays,
  choices,
  daysBetween,
  isISODate,
  money,
  optimise,
  predict,
  todayISO,
} from "./engine.js";
function uniqueId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function postponementDate(task, missionId) {
  const origin = task?.postponementOrigin;
  // Unknown historical dates must not depend on the browser's current timezone.
  if (
    !origin ||
    typeof origin !== "object" ||
    Array.isArray(origin) ||
    origin.version !== 1 ||
    typeof origin.missionId !== "string" ||
    !origin.missionId.trim() ||
    origin.missionId !== missionId ||
    typeof task.id !== "string" ||
    !task.id.trim() ||
    origin.taskId !== task.id ||
    !isISODate(origin.date) ||
    typeof task.updatedAt !== "string" ||
    origin.updatedAt !== task.updatedAt ||
    origin.updatedAt.length !== 24 ||
    !Number.isFinite(Date.parse(origin.updatedAt)) ||
    new Date(origin.updatedAt).toISOString() !== origin.updatedAt
  )
    return null;
  return origin.date;
}

function requireDate(date) {
  if (!isISODate(date)) throw new Error("Please choose a valid date.");
}

export function catalogue(state) {
  const available = new Map(products.map((product) => [product.id, product]));
  for (const product of state.customProducts ?? []) available.set(product.id, product);
  return [...available.values()].filter((product) =>
    state.categories.some((category) => category.id === product.category),
  );
}
// Real, user-confirmed data replaces demo choices category by category. A
// blocked snapshot must never cause an automatic fallback to teaching prices.
export function recommendationCatalogue(state) {
  const allProducts = catalogue(state);
  const realCategories = new Set(
    allProducts
      .filter((product) => product.priceType === "snapshot")
      .map((product) => product.category),
  );
  return allProducts.filter(
    (product) => !realCategories.has(product.category) || product.priceType === "snapshot",
  );
}

function taskId(state, categoryId) {
  const cycle = (state.tasks ?? []).filter(
    (task) => task.categoryId === categoryId && task.status === "completed",
  ).length;
  return `auto-${categoryId}-${cycle}`;
}

function taskOverride(state, categoryId) {
  const id = taskId(state, categoryId);
  return (state.tasks ?? []).find((task) => task.id === id && task.status !== "completed");
}

function emptyChoice(reason) {
  return {
    product: null,
    count: 0,
    cost: 0,
    coverage: 0,
    extra: 0,
    score: 0,
    reason,
  };
}
// The planning budget is a remaining allowance; the monthly cap also counts
// recorded purchases in that month. Moving to a new month does not reset a plan.
export function availableBudget(state, asOf = todayISO()) {
  const spent = (state.ledger ?? [])
    .filter((event) => event.kind === "purchase" && event.date.slice(0, 7) === asOf.slice(0, 7))
    .reduce((sum, event) => sum + (event.cost ?? 0), 0);
  return Math.max(
    0,
    Math.min(state.prefs.budget, (state.prefs.monthlyBudget ?? state.prefs.budget) - spent),
  );
}
// Manual selections reserve budget first. The optimiser uses only what remains.
export function currentPlan(state, asOf = todayISO()) {
  const allProducts = catalogue(state);
  const fixed = new Map();
  const budget = availableBudget(state, asOf);
  let remaining = budget;
  for (const category of state.categories) {
    const override = taskOverride(state, category.id);
    if (!override) continue;
    if (override.status === "cancelled") {
      fixed.set(
        category.id,
        emptyChoice(
          "You chose not to buy this item. Restore the task to get a new recommendation.",
        ),
      );
      continue;
    }
    const forecast = predict(category, state.prefs, asOf);
    const product = allProducts.find(
      (item) => item.id === override.productId && item.category === category.id,
    );
    if (
      !product ||
      !Number.isInteger(override.count) ||
      override.count < 1 ||
      override.count > 100
    ) {
      fixed.set(
        category.id,
        emptyChoice(
          "This saved task needs a valid product and quantity. Edit or restore the task.",
        ),
      );
      continue;
    }
    // Reuse the engine's hard filters, including unknown attributes. A user may
    // explicitly choose extra packs, but cannot bypass a hard exclusion.
    const eligible = choices(
      {
        ...forecast,
        need: Math.max(forecast.need, override.count * product.pack),
      },
      [product],
      { ...state.prefs, budget },
    ).find((option) => option.product?.id === product.id && option.count === override.count);
    if (!eligible) {
      fixed.set(
        category.id,
        emptyChoice(
          "This product no longer meets your hard preferences or planning budget. Edit or restore the task.",
        ),
      );
      continue;
    }
    const cost = product.price * override.count;
    if (cost > remaining) {
      fixed.set(
        category.id,
        emptyChoice(
          "This saved task exceeds the remaining budget after other manual selections. Edit or restore the task.",
        ),
      );
      continue;
    }
    remaining -= cost;
    fixed.set(category.id, {
      ...eligible,
      cost,
      coverage:
        forecast.need > 0 ? Math.min(1, (override.count * product.pack) / forecast.need) : 1,
      extra: Math.max(0, override.count * product.pack - forecast.need),
      reason: `Your selection: ${override.count} pack(s), ${money(cost)}. ${Math.max(0, override.count * product.pack - forecast.need)} ${category.unit} beyond the forecast gap.`,
    });
  }
  const automatic = optimise(
    state.categories.filter((category) => !fixed.has(category.id)),
    recommendationCatalogue(state),
    { ...state.prefs, budget: remaining },
    asOf,
  );
  return state.categories.map((category) => ({
    forecast: predict(category, state.prefs, asOf),
    choice:
      fixed.get(category.id) ??
      automatic.find((item) => item.forecast.category.id === category.id)?.choice ??
      emptyChoice("No purchase selected."),
  }));
}
// The explicit next shop is an anchor. After it passes, use the next regular
// visit, while urgent essentials still receive an earlier exceptional task.
export function nextShoppingDate(state, asOf = todayISO()) {
  const prefs = state.prefs;
  const interval = Math.max(1, Math.round(prefs.shoppingFrequency ?? 7));
  if (isISODate(prefs.nextShoppingDate ?? "")) {
    const anchor = prefs.nextShoppingDate;
    const elapsed = Math.max(0, daysBetween(anchor, asOf));
    return addDays(anchor, Math.ceil(elapsed / interval) * interval);
  }
  const weekday = prefs.shoppingDay ?? -1;
  if (weekday >= 0) {
    return addDays(asOf, (weekday - new Date(asOf + "T12:00:00").getDay() + 7) % 7);
  }
  return asOf;
}

function plannedDate(state, category, buyIn, asOf) {
  const latest = addDays(asOf, Math.max(0, Math.floor(Number.isFinite(buyIn) ? buyIn : 0)));
  const frequency = Math.max(1, Math.round(state.prefs.shoppingFrequency ?? 7));
  if (isISODate(state.prefs.nextShoppingDate ?? "")) {
    const first = nextShoppingDate(state, asOf);
    if (first > latest) return latest;
    return addDays(first, Math.floor(daysBetween(first, latest) / frequency) * frequency);
  }
  const weekday = state.prefs.shoppingDay ?? -1;
  if (weekday >= 0) {
    const first = (weekday - new Date(asOf + "T12:00:00").getDay() + 7) % 7;
    // A fixed weekday repeats after a whole number of weeks. If the next visit
    // would miss the refill window, recommend an earlier exceptional shop.
    const interval = Math.max(7, Math.ceil(frequency / 7) * 7);
    if (first > daysBetween(asOf, latest)) return latest;
    return addDays(
      asOf,
      first + Math.floor((daysBetween(asOf, latest) - first) / interval) * interval,
    );
  }
  return addDays(asOf, Math.floor(daysBetween(asOf, latest) / frequency) * frequency);
}

export function taskList(state, asOf = todayISO(), plan = currentPlan(state, asOf)) {
  const result = [];
  for (const item of plan) {
    const category = item.forecast.category;
    const override = taskOverride(state, category.id);
    if (override) {
      const task = { ...override };
      if (task.status !== "cancelled" && !item.choice.product) task.issue = item.choice.reason;
      else delete task.issue;
      result.push(task);
    } else if (item.choice.product && item.choice.count > 0) {
      result.push({
        id: taskId(state, category.id),
        categoryId: category.id,
        productId: item.choice.product.id,
        count: item.choice.count,
        date: plannedDate(state, category, item.forecast.buyIn, asOf),
        status: "planned",
        manual: false,
        updatedAt: asOf + "T00:00:00.000Z",
      });
    }
  }
  result.push(...(state.tasks ?? []).filter((task) => task.status === "completed"));
  return result.sort(
    (a, b) => a.date.localeCompare(b.date) || a.categoryId.localeCompare(b.categoryId),
  );
}

export function dueTasks(state, asOf = todayISO()) {
  return taskList(state, asOf).filter(
    (task) =>
      (task.status === "planned" || task.status === "postponed") &&
      !task.issue &&
      task.date <= asOf,
  );
}

export function recordStock(next, input) {
  if (input.stockMethod !== undefined && !["estimated", "measured"].includes(input.stockMethod))
    throw new Error("Choose measured or estimated stock.");
  if (!["purchase", "use", "discard", "correction", "create", "delete"].includes(input.kind))
    throw new Error("Choose a valid stock operation.");
  const category = next.categories.find((item) => item.id === input.categoryId);
  if (!category) throw new Error("This inventory item was not found.");
  const date = input.date ?? todayISO();
  requireDate(date);
  if (date > todayISO())
    throw new Error(
      "Actual stock records cannot be dated in the future. Use a planned task instead.",
    );
  if (input.kind !== "create" && category.stockDate && date < category.stockDate) {
    throw new Error(
      `This item already has a later stock record (${category.stockDate}). Use that date or a later date so the history stays consistent.`,
    );
  }
  if (!Number.isFinite(input.quantity) || input.quantity < 0 || input.quantity > 100000) {
    throw new Error("Please enter a valid non-negative quantity up to 100,000.");
  }
  const cost = input.cost ?? 0;
  if (!Number.isInteger(cost) || cost < 0 || cost > availableBudget(next, date)) {
    throw new Error(
      "The purchase cost must fit both your remaining planning budget and this month’s remaining budget.",
    );
  }
  if (
    input.kind === "use" &&
    (!Number.isInteger(input.days ?? 1) || (input.days ?? 1) < 1 || (input.days ?? 1) > 365)
  ) {
    throw new Error("A usage observation needs a period between 1 and 365 days.");
  }
  const before = input.kind === "create" ? 0 : category.stock;
  let after = before;
  if (input.kind === "create" || input.kind === "correction") after = input.quantity;
  if (input.kind === "purchase") after += input.quantity;
  if (input.kind === "use" || input.kind === "discard") after -= input.quantity;
  if (input.kind === "delete") after = 0;
  if (after < -1e-9)
    throw new Error(
      "Usage or discarded quantity cannot exceed the last recorded stock. Correct the stock first if needed.",
    );
  after = Math.max(0, Number(after.toFixed(6)));
  const event = {
    id: uniqueId("stock"),
    categoryId: category.id,
    kind: input.kind,
    date,
    quantity: input.kind === "correction" ? Math.abs(after - before) : input.quantity,
    before,
    after,
    note: input.note?.trim() || `${input.kind}: ${category.name}`,
    ...(input.cost !== undefined ? { cost } : {}),
    ...(input.productId ? { productId: input.productId } : {}),
    ...(input.kind === "purchase" &&
    next.mission &&
    next.mission.stage !== "completed" &&
    date >= next.mission.startedAt
      ? { missionId: next.mission.id }
      : {}),
    ...(["correction", "create"].includes(input.kind)
      ? { stockMethod: input.stockMethod ?? "measured" }
      : category.stockMethod
        ? { stockMethod: category.stockMethod }
        : {}),
  };
  next.ledger ??= [];
  next.tasks ??= [];
  next.ledger.unshift(event);
  next.events.unshift({
    date,
    message: `${event.note} (${before} → ${after} ${category.unit})`,
  });
  category.stock = after;
  category.stockDate = date;
  if (["correction", "create"].includes(input.kind))
    category.stockMethod = input.stockMethod ?? "measured";
  if (input.kind === "use") {
    category.observations = [
      ...(category.observations ?? []),
      { date, amount: input.quantity, days: input.days ?? 1 },
    ];
  }
  if (input.kind === "purchase") {
    category.purchaseDate = date;
    next.prefs.budget -= cost;
    next.tasks = next.tasks.filter(
      (task) => task.categoryId !== category.id || task.status === "completed",
    );
  }
  if (input.kind === "delete") {
    next.categories = next.categories.filter((item) => item.id !== category.id);
    next.customProducts = (next.customProducts ?? []).filter(
      (product) => product.category !== category.id,
    );
    next.tasks = next.tasks.filter(
      (task) => task.categoryId !== category.id || task.status === "completed",
    );
  }
  return event;
}

export function modifyTask(next, edit, asOf = todayISO(), source = "task") {
  const existing =
    taskList(next, asOf).find((task) => task.id === edit.id) ??
    (source === "confirmation" ? next.tasks.find((task) => task.id === edit.id) : null);
  if (!existing || existing.status === "completed")
    throw new Error("This task has changed or was already completed. Review the current plan.");
  const updated = {
    ...existing,
    ...edit,
    manual: true,
    updatedAt: new Date().toISOString(),
  };
  delete updated.issue;
  requireDate(updated.date);
  if (!Number.isInteger(updated.count) || updated.count < 1 || updated.count > 100)
    throw new Error("Choose between 1 and 100 packs.");
  if (updated.date < asOf && updated.status !== "cancelled")
    throw new Error("Choose today or a future date for a planned purchase.");
  const product = catalogue(next).find(
    (item) => item.id === updated.productId && item.category === updated.categoryId,
  );
  if (!product) throw new Error("Choose a product in this inventory category.");
  const trial = structuredClone(next);
  trial.tasks = (trial.tasks ?? []).filter((task) => task.id !== updated.id);
  trial.tasks.push(updated);
  const computed = taskList(trial, asOf).find((task) => task.id === updated.id);
  if (updated.status !== "cancelled" && computed?.issue) throw new Error(computed.issue);
  next.tasks = trial.tasks;
}

export function rejectTask(next, id, asOf = todayISO()) {
  modifyTask(next, { id, status: "cancelled" }, asOf);
}

export function restoreTask(next, id) {
  const task = next.tasks.find((item) => item.id === id);
  if (task?.status === "completed")
    throw new Error("Completed purchases cannot be restored. Record a stock correction instead.");
  next.tasks = next.tasks.filter((item) => item.id !== id);
}

function selectionSnapshot(task, purchase, missionId) {
  return {
    missionId,
    task: {
      id: task.id,
      categoryId: task.categoryId,
      productId: task.productId,
      count: task.count,
      date: task.date,
    },
    productName: purchase.productName,
    pack: purchase.pack,
    unit: purchase.unit,
    quantity: purchase.quantity,
    cost: purchase.cost,
  };
}

export function deferMissionSelection(next, id, missionId) {
  const task = next.tasks.find((item) => item.id === id);
  if (!task) throw new Error("This saved shopping selection no longer matches its task.");
  const product = catalogue(next).find(
    (item) => item.id === task.productId && item.category === task.categoryId,
  );
  const category = next.categories.find((item) => item.id === task.categoryId);
  // Ordinary planning stays independent; restoration validates this choice
  // before it can become a purchase selection.
  task.pendingMissionSelection = selectionSnapshot(
    task,
    {
      productName: product?.name,
      pack: product?.pack,
      unit: category?.unit,
      quantity: task.count * product?.pack,
      cost: task.count * product?.price,
    },
    missionId,
  );
}

export function postponeMissionSelection(next, edit, asOf = todayISO()) {
  requireDate(asOf);
  const purchase = taskPurchase(next, edit.id, asOf, "mission");
  if (
    !Number.isInteger(purchase.cost) ||
    purchase.cost < 0 ||
    purchase.cost > availableBudget(next, asOf)
  )
    throw new Error("This confirmed purchase exceeds the remaining budget.");
  const date = edit.date ?? purchase.task.date;
  requireDate(date);
  if (date < asOf) throw new Error("Choose today or a future date for a planned purchase.");
  const updated = {
    ...purchase.task,
    date,
    status: "postponed",
    manual: true,
    updatedAt: new Date().toISOString(),
  };
  delete updated.issue;
  // Freeze this trip's terms; a later confirmed trip uses its own plan.
  updated.missionSelection ??= selectionSnapshot(updated, purchase, next.mission.id);
  updated.postponementOrigin = {
    version: 1,
    missionId: next.mission.id,
    taskId: updated.id,
    date: asOf,
    updatedAt: updated.updatedAt,
  };
  next.tasks = (next.tasks ?? []).filter((task) => task.id !== edit.id);
  next.tasks.push(updated);
  taskPurchase(next, edit.id, asOf, "mission");
}

export function missionSelectionNeedsConfirmation(state, id, date = todayISO()) {
  const mission = state.mission;
  const item = mission?.plan.find((entry) => entry.taskId === id);
  const task = (state.tasks ?? []).find((entry) => entry.id === id);
  if (
    mission?.stage !== "shopping" ||
    !item ||
    !task ||
    !["planned", "postponed"].includes(task.status) ||
    state.tasks.some((entry) => entry.id === id && entry.status === "completed") ||
    state.ledger.some(
      (event) =>
        event.kind === "purchase" &&
        event.missionId === mission.id &&
        event.categoryId === item.categoryId,
    )
  )
    return false;
  const trial = structuredClone(state);
  trial.mission.unavailableCategoryIds = mission.unavailableCategoryIds.filter(
    (categoryId) => categoryId !== item.categoryId,
  );
  const saved = trial.tasks.find((entry) => entry.id === id);
  if (
    saved.pendingMissionSelection?.missionId === mission.id &&
    saved.pendingMissionSelection.task?.date === saved.date
  ) {
    saved.missionSelection = saved.pendingMissionSelection;
    delete saved.pendingMissionSelection;
  }
  try {
    taskPurchase(trial, id, date, "mission");
    return false;
  } catch (error) {
    return /older shopping selection needs confirmation|saved shopping selection belongs to another trip|saved shopping selection no longer matches its task/.test(
      error.message,
    );
  }
}

function estimatedMissionPurchase(state, item) {
  const category = state.categories.find((entry) => entry.id === item.categoryId);
  const quantity = item.count * item.pack;
  if (
    !category ||
    typeof item.taskId !== "string" ||
    !item.taskId.trim() ||
    typeof item.productId !== "string" ||
    !item.productId.trim() ||
    typeof item.productName !== "string" ||
    !item.productName.trim() ||
    typeof item.unit !== "string" ||
    !item.unit.trim() ||
    item.unit !== category.unit ||
    !isISODate(item.date) ||
    !Number.isInteger(item.count) ||
    item.count < 1 ||
    item.count > 100 ||
    !Number.isFinite(item.pack) ||
    item.pack <= 0 ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 100000 ||
    !Number.isInteger(item.cost) ||
    item.cost < 0
  )
    throw new Error(
      "This confirmed plan needs a valid quantity and cost before estimating its reservation.",
    );
  // An estimate reserves budget only; it never creates a purchase snapshot.
  return {
    task: {
      id: item.taskId,
      categoryId: item.categoryId,
      productId: item.productId,
      count: item.count,
      date: item.date,
    },
    productName: item.productName,
    pack: item.pack,
    unit: item.unit,
    quantity,
    cost: item.cost,
    estimated: true,
  };
}

export function missionSelectionContext(state, id, date = todayISO(), source = "mission") {
  const mission = state.mission;
  const plannedItem = mission?.plan.find((item) => item.taskId === id);
  if (mission?.stage !== "shopping" || !plannedItem)
    throw new Error("This confirmed shopping item is no longer active.");
  const category = state.categories.find((item) => item.id === plannedItem.categoryId);
  if (!category) throw new Error("This inventory item was not found.");
  const reservedPurchases = mission.plan
    .filter(
      (item) =>
        item.taskId !== id &&
        !mission.unavailableCategoryIds.includes(item.categoryId) &&
        !state.ledger.some(
          (event) =>
            event.kind === "purchase" &&
            event.missionId === mission.id &&
            event.categoryId === item.categoryId,
        ),
    )
    .map((item) =>
      source === "confirmation" && missionSelectionNeedsConfirmation(state, item.taskId, date)
        ? estimatedMissionPurchase(state, item)
        : taskPurchase(state, item.taskId, date, "mission"),
    );
  const reservedCost = reservedPurchases.reduce((sum, purchase) => sum + purchase.cost, 0);
  const budget = availableBudget(state, date);
  if (!Number.isInteger(reservedCost) || reservedCost < 0 || reservedCost > budget)
    throw new Error(
      "Other items on this confirmed shop already use the remaining budget. Review those selections first.",
    );
  const validationState = structuredClone(state);
  validationState.categories = validationState.categories.filter((item) => item.id === category.id);
  validationState.prefs.budget = budget - reservedCost;
  return { validationState, reservedPurchases, reservedCost, budget };
}

function reviewedTaskPurchase(state, task, date) {
  const category = state.categories.find((item) => item.id === task?.categoryId);
  const product = catalogue(state).find(
    (item) => item.id === task?.productId && item.category === category?.id,
  );
  if (
    !category ||
    !product ||
    !Number.isInteger(task.count) ||
    task.count < 1 ||
    task.count > 100 ||
    !isISODate(task.date) ||
    task.date < date
  )
    throw new Error("Review a valid product, quantity and purchase date before confirming.");
  const forecast = predict(category, state.prefs, date);
  const eligible = choices(
    { ...forecast, need: Math.max(forecast.need, task.count * product.pack) },
    [product],
    state.prefs,
  ).some((option) => option.product?.id === product.id && option.count === task.count);
  if (!eligible)
    throw new Error(
      "This product no longer meets your hard preferences or planning budget. Edit or restore the task.",
    );
  return {
    task,
    productName: product.name,
    pack: product.pack,
    unit: category.unit,
    quantity: task.count * product.pack,
    cost: task.count * product.price,
  };
}

export function saveMissionSelection(next, id, missionId, date = todayISO(), source = "mission") {
  const mission = next.mission;
  const plannedItem = mission?.plan.find((item) => item.taskId === id);
  if (mission?.id !== missionId || mission?.stage !== "shopping" || !plannedItem)
    throw new Error("This confirmed shopping item is no longer active.");
  if (mission.unavailableCategoryIds.includes(plannedItem.categoryId))
    throw new Error("Put this item back on your list before recording a purchase.");
  if (
    source === "confirmation" &&
    (next.tasks.some((task) => task.id === id && task.status === "completed") ||
      next.ledger.some(
        (event) =>
          event.kind === "purchase" &&
          event.missionId === mission.id &&
          event.categoryId === plannedItem.categoryId,
      ))
  )
    throw new Error("This purchase has already been recorded.");
  const { validationState, reservedCost, budget } = missionSelectionContext(next, id, date, source);
  const task = next.tasks.find((item) => item.id === id);
  if (!task || task.categoryId !== plannedItem.categoryId)
    throw new Error("This saved shopping selection no longer matches its task.");
  const purchase =
    source === "confirmation"
      ? reviewedTaskPurchase(validationState, task, date)
      : taskPurchase(validationState, id, date);
  if (
    !["planned", "postponed"].includes(task.status) ||
    !Number.isInteger(task.count) ||
    task.count < 1 ||
    task.count > 100 ||
    !isISODate(task.date) ||
    typeof purchase.productName !== "string" ||
    !purchase.productName.trim() ||
    typeof purchase.unit !== "string" ||
    !purchase.unit.trim() ||
    !Number.isInteger(purchase.cost) ||
    purchase.cost < 0 ||
    !Number.isFinite(purchase.pack) ||
    purchase.pack <= 0 ||
    !Number.isFinite(purchase.quantity) ||
    purchase.quantity <= 0 ||
    purchase.quantity > 100000
  )
    throw new Error("This shopping selection needs a valid purchase quantity and cost.");
  if (purchase.cost + reservedCost > budget)
    throw new Error("This confirmed selection would exceed the remaining shopping budget.");
  // Keep the submitted choice separate from the original plan and later
  // catalogue edits. The caller persists this validated task clone atomically.
  task.missionSelection = selectionSnapshot(task, purchase, missionId);
  delete task.pendingMissionSelection;
}

export function taskPurchase(next, id, date = todayISO(), source = "task") {
  const mission = next.mission;
  const plannedItem =
    mission?.stage !== "completed" ? mission?.plan.find((item) => item.taskId === id) : null;
  if (
    plannedItem &&
    next.ledger.some(
      (event) =>
        event.kind === "purchase" &&
        event.missionId === mission.id &&
        event.categoryId === plannedItem.categoryId,
    )
  )
    throw new Error(
      "This item was already recorded for this shop. Check the actual purchase before recording another.",
    );
  if ((next.tasks ?? []).some((task) => task.id === id && task.status === "completed"))
    throw new Error("This purchase has already been recorded.");
  if (source === "mission") {
    if (!plannedItem || mission.stage !== "shopping")
      throw new Error("This confirmed shopping item is no longer active.");
    if (mission.unavailableCategoryIds.includes(plannedItem.categoryId))
      throw new Error("Put this item back on your list before recording a purchase.");
    const savedTask = (next.tasks ?? []).find((task) => task.id === id);
    const selection = savedTask?.missionSelection;
    if (
      savedTask &&
      !selection &&
      (savedTask.categoryId !== plannedItem.categoryId ||
        savedTask.productId !== plannedItem.productId ||
        savedTask.count !== plannedItem.count ||
        savedTask.date !== plannedItem.date ||
        !["planned", "postponed"].includes(savedTask.status) ||
        savedTask.pendingMissionSelection)
    ) {
      throw new Error(
        "This older shopping selection needs confirmation. Review the product, quantity and price before saving it again.",
      );
    }
    if (selection) {
      const updatedOn = postponementDate(savedTask, selection.missionId);
      const previousPostponement =
        typeof selection.missionId === "string" &&
        selection.missionId.trim() &&
        savedTask.status === "postponed" &&
        savedTask.manual === true &&
        savedTask.categoryId === plannedItem.categoryId &&
        savedTask.productId === plannedItem.productId &&
        savedTask.count === plannedItem.count &&
        savedTask.date === plannedItem.date &&
        selection.task?.date <= savedTask.date &&
        isISODate(mission.startedAt) &&
        typeof savedTask.updatedAt === "string" &&
        Number.isFinite(Date.parse(savedTask.updatedAt)) &&
        updatedOn !== null &&
        updatedOn < mission.startedAt;
      if (selection.missionId !== mission.id && !previousPostponement)
        throw new Error(
          "This saved shopping selection belongs to another trip. Review and confirm it again.",
        );
      const selectedTask = selection.task;
      const category = next.categories.find((item) => item.id === plannedItem.categoryId);
      if (
        !["planned", "postponed"].includes(savedTask.status) ||
        selectedTask?.id !== id ||
        selectedTask.categoryId !== plannedItem.categoryId ||
        selectedTask.categoryId !== savedTask.categoryId ||
        typeof selectedTask.productId !== "string" ||
        !selectedTask.productId.trim() ||
        selectedTask.productId !== savedTask.productId ||
        selectedTask.count !== savedTask.count ||
        !Number.isInteger(selectedTask.count) ||
        selectedTask.count < 1 ||
        selectedTask.count > 100 ||
        !isISODate(selectedTask.date) ||
        !isISODate(savedTask.date) ||
        typeof selection.productName !== "string" ||
        !selection.productName.trim() ||
        typeof selection.unit !== "string" ||
        !selection.unit.trim() ||
        selection.unit !== category?.unit ||
        !Number.isFinite(selection.pack) ||
        selection.pack <= 0 ||
        !Number.isFinite(selection.quantity) ||
        selection.quantity !== selectedTask.count * selection.pack ||
        selection.quantity > 100000 ||
        !Number.isInteger(selection.cost) ||
        selection.cost < 0
      )
        throw new Error(
          "This saved shopping selection no longer matches its task. Edit or restore the task.",
        );
      if (selection.missionId === mission.id)
        return {
          task:
            selection === savedTask.missionSelection
              ? savedTask
              : { ...savedTask, missionSelection: selection },
          productName: selection.productName,
          pack: selection.pack,
          unit: selection.unit,
          quantity: selection.quantity,
          cost: selection.cost,
        };
    }
    return {
      task: {
        id: plannedItem.taskId,
        categoryId: plannedItem.categoryId,
        productId: plannedItem.productId,
        count: plannedItem.count,
        date: plannedItem.date,
      },
      productName: plannedItem.productName,
      pack: plannedItem.pack,
      unit: plannedItem.unit,
      quantity: plannedItem.count * plannedItem.pack,
      cost: plannedItem.cost,
    };
  }
  const task = taskList(next, date).find((item) => item.id === id);
  if (!task || task.status === "cancelled" || task.status === "completed")
    throw new Error("This purchase task is no longer active.");
  if (task.issue) throw new Error(task.issue);
  const product = catalogue(next).find((item) => item.id === task.productId);
  if (!product) throw new Error("The selected product could not be found.");
  return {
    task,
    productName: product.name,
    pack: product.pack,
    unit: next.categories.find((item) => item.id === task.categoryId).unit,
    quantity: task.count * product.pack,
    cost: task.count * product.price,
  };
}

export function completeTask(next, id, date = todayISO(), source = "task") {
  const purchase = taskPurchase(next, id, date, source);
  const { task } = purchase;
  recordStock(next, {
    categoryId: task.categoryId,
    kind: "purchase",
    quantity: purchase.quantity,
    date,
    cost: purchase.cost,
    productId: task.productId,
    note: `Purchased ${task.count} × ${purchase.productName} (${money(purchase.cost)})`,
  });
  next.tasks.push({
    ...task,
    date,
    status: "completed",
    manual: true,
    updatedAt: new Date().toISOString(),
  });
}
