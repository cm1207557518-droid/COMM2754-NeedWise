import {
  daysBetween,
  isISODate,
  predict,
  todayISO,
  addDays,
  estimateDemand,
  projectedStock,
  totals,
} from "./engine.js";
import {
  catalogue,
  missionSelectionContext,
  nextShoppingDate,
  saveMissionSelection,
  taskList,
  taskPurchase,
  availableBudget,
  currentPlan,
  missionSelectionNeedsConfirmation,
  modifyTask,
  postponeMissionSelection,
  restoreTask,
} from "./household.js";

// Start with the three most useful checks. Missing usage data comes first.
function suggestedChecks(state, asOf) {
  const checks = [];
  for (const category of state.categories) {
    const forecast = predict(category, state.prefs, asOf);
    const age = daysBetween(category.stockDate ?? asOf, asOf);
    if (forecast.rate > 0 && age < 7 && category.stockMethod === "measured") continue;

    let score = category.priority;
    if (forecast.rate <= 0) score += 100;
    if (age >= 7) score += 30;
    if (forecast.buyIn <= 7) score += 20;
    checks.push({ id: category.id, score });
  }
  checks.sort((a, b) => b.score - a.score);
  return checks.slice(0, 3).map((item) => item.id);
}

function missionChecks(state, asOf) {
  const pending = [];
  for (const id of state.mission.checkCategoryIds) {
    const category = state.categories.find((item) => item.id === id);
    if (!category) continue;
    const checked = state.mission.checks.find((item) => item.categoryId === id);
    if (
      checked &&
      checked.stock === category.stock &&
      checked.stockDate === category.stockDate &&
      checked.daily === category.daily
    ) {
      continue;
    }

    const forecast = predict(category, state.prefs, asOf);
    const stockDate = category.stockDate ?? asOf;
    const age = daysBetween(stockDate, asOf);
    let reason = "This amount is approximate. Check it or explicitly keep the estimate.";
    if (checked) {
      reason = "This stock record changed after your check. Review the new amount.";
    } else if (forecast.rate <= 0) {
      reason = "A daily-use estimate is missing. Check it before trusting a refill date.";
    } else if (age >= 7) {
      reason = `This amount was last checked ${age} days ago.`;
    }

    pending.push({
      categoryId: id,
      name: category.name,
      stock: category.stock,
      unit: category.unit,
      stockDate,
      daysLeft: forecast.days,
      needsUsage: forecast.rate <= 0,
      reason,
    });
  }
  return pending;
}

function tripPlan(state, asOf) {
  const date = nextShoppingDate(state, asOf);
  const products = catalogue(state);
  return taskList(state, asOf)
    .filter((task) => ["planned", "postponed"].includes(task.status) && task.date <= date)
    .map((task) => {
      if (task.issue) throw new Error(task.issue);
      const category = state.categories.find((item) => item.id === task.categoryId);
      const product = products.find((item) => item.id === task.productId);
      if (!category || !product) throw new Error("An item changed. Review the current shopping plan.");
      return {
        taskId: task.id,
        categoryId: category.id,
        name: category.name,
        unit: category.unit,
        productId: product.id,
        productName: product.name,
        count: task.count,
        pack: product.pack,
        cost: task.count * product.price,
        date: task.date,
      };
    });
}

function requireMission(state, stages) {
  if (!state.mission || !stages.includes(state.mission.stage))
    throw new Error("This shopping trip has changed. Open the current trip to continue.");
  return state.mission;
}

// The assistant and manual form use the same budget limits.
export function budgetInPence(pounds) {
  const pence = Math.round(pounds * 100);
  if (!Number.isFinite(pounds) || pounds < 0 || pounds > 200 || pence / 100 !== pounds) {
    return null;
  }
  return pence;
}

export function startShop(state, data, mode = state.prefs.mode) {
  if (state.mission && state.mission.stage !== "completed") {
    throw new Error("Finish the current shopping trip before starting another one.");
  }
  const today = todayISO();
  const date = String(data.get("shoppingDate") || "");
  const amount = String(data.get("budget") || "").trim();
  const budget = budgetInPence(Number(amount));
  const note = String(data.get("note") || "").trim();

  if (!isISODate(date) || date < today || date > addDays(today, 90)) {
    throw new Error("Choose a shopping date within the next 90 days.");
  }
  if (!amount || budget === null) {
    throw new Error("Enter a remaining budget from £0 to £200, with at most two decimal places.");
  }
  if (note.length > 300) throw new Error("Keep your shopping note within 300 characters.");

  const next = structuredClone(state);
  next.prefs.nextShoppingDate = date;
  next.prefs.budget = budget;
  next.prefs.mode = mode;
  next.mission = {
    id: `shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    startedAt: today,
    shoppingDate: nextShoppingDate(next, today),
    stage: "checking",
    note,
    checkCategoryIds: suggestedChecks(next, today),
    checks: [],
    plan: [],
    unavailableCategoryIds: [],
    completedAt: null,
  };
  return next;
}

export function confirmMissionCheck(state, categoryId) {
  const mission = requireMission(state, ["checking", "ready"]);
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category || !mission.checkCategoryIds.includes(categoryId))
    throw new Error("This item is no longer waiting for a stock check.");
  if (predict(category, state.prefs).rate <= 0)
    throw new Error(
      "Add a positive daily-use estimate before confirming this item. Use a travel scenario for days away.",
    );
  mission.checks = mission.checks.filter((item) => item.categoryId !== categoryId);
  mission.checks.push({
    categoryId,
    stock: category.stock,
    stockDate: category.stockDate ?? todayISO(),
    daily: category.daily,
  });
  return mission;
}

export function previewMissionPlan(state, asOf = todayISO()) {
  requireMission(state, ["checking", "ready"]);
  if (missionChecks(state, asOf).length)
    throw new Error("Review the highlighted stock checks or explicitly keep their estimates first.");
  return tripPlan(state, asOf);
}

export function prepareMission(state, asOf = todayISO()) {
  // Keep the original list for comparison with actual purchases.
  const plan = previewMissionPlan(state, asOf);
  const mission = state.mission;
  mission.plan = plan;
  mission.shoppingDate = nextShoppingDate(state, asOf);
  mission.unavailableCategoryIds = [];
  mission.stage = "ready";
  return mission;
}

export function startMissionShopping(state, asOf = todayISO()) {
  const mission = requireMission(state, ["ready"]);
  const current = tripPlan(state, asOf);
  if (missionChecks(state, asOf).length)
    throw new Error("A checked stock record changed. Review the highlighted amount before shopping.");
  if (
    mission.shoppingDate !== nextShoppingDate(state, asOf) ||
    JSON.stringify(current) !== JSON.stringify(mission.plan)
  )
    throw new Error("Your plan changed. Review and confirm the updated list before shopping.");
  mission.stage = "shopping";
  return mission;
}

export function setMissionUnavailable(state, categoryId, unavailable = true) {
  const mission = requireMission(state, ["shopping"]);
  const plannedItem = mission.plan.find((item) => item.categoryId === categoryId);
  if (!plannedItem) throw new Error("This item is not in the current shopping trip.");
  const purchased = state.ledger.some(
    (event) => event.kind === "purchase" && event.missionId === mission.id && event.categoryId === categoryId,
  );
  if (purchased) throw new Error("This purchase is already recorded. Review its actual amount instead.");
  const unavailableCategoryIds = mission.unavailableCategoryIds.filter((id) => id !== categoryId);
  if (!unavailable && mission.unavailableCategoryIds.includes(categoryId)) {
    const trial = structuredClone(state);
    trial.mission.unavailableCategoryIds = unavailableCategoryIds;
    const task = trial.tasks.find((item) => item.id === plannedItem.taskId);
    const pending = task?.pendingMissionSelection;
    const selection = task?.missionSelection;
    if (
      pending !== undefined &&
      (!pending ||
        typeof pending !== "object" ||
        Array.isArray(pending) ||
        typeof pending.missionId !== "string" ||
        !pending.missionId.trim())
    )
      throw new Error("This saved shopping selection no longer matches its task. Edit or restore the task.");
    if (pending?.missionId === mission.id) {
      if (pending.task?.date !== task.date)
        throw new Error(
          "This saved shopping selection no longer matches its task. Edit or restore the task.",
        );
      task.missionSelection = pending;
      delete task.pendingMissionSelection;
    } else if (task) {
      const selectedTask = selection?.missionId === mission.id ? selection.task : null;
      const changed = selectedTask
        ? selectedTask.productId !== task.productId || selectedTask.count !== task.count
        : task.productId !== plannedItem.productId ||
          task.count !== plannedItem.count ||
          task.date !== plannedItem.date;
      // Older lists may have no saved selection to restore.
      if (changed) saveMissionSelection(trial, task.id, mission.id);
    }
    const purchase = taskPurchase(trial, plannedItem.taskId, todayISO(), "mission");
    const { reservedCost, budget } = missionSelectionContext(
      trial,
      plannedItem.taskId,
      todayISO(),
      "confirmation",
    );
    if (!Number.isInteger(purchase.cost) || purchase.cost < 0 || purchase.cost + reservedCost > budget)
      throw new Error("Putting this selection back would exceed the remaining shopping budget.");
    state.tasks = trial.tasks;
  }
  mission.unavailableCategoryIds = unavailableCategoryIds;
  if (unavailable) mission.unavailableCategoryIds.push(categoryId);
  return mission;
}

export function missionSummary(state, asOf = todayISO()) {
  const mission = state.mission ?? null;
  if (!mission)
    return {
      mission: null,
      stage: "idle",
      checks: [],
      items: [],
      plannedCost: 0,
      actualCost: 0,
      purchasedCount: 0,
      unavailableCount: 0,
      pendingCount: 0,
      canPrepare: false,
      canStartShopping: false,
      canFinish: false,
      planChanged: false,
    };
  const purchases = state.ledger.filter(
    (event) => event.kind === "purchase" && event.missionId === mission.id,
  );
  const items = mission.plan.map((item) => {
    const actual = purchases.filter((event) => event.categoryId === item.categoryId);
    const actualQuantity = actual.reduce((sum, event) => sum + event.quantity, 0);
    const actualCost = actual.reduce((sum, event) => sum + (event.cost ?? 0), 0);
    let status = "pending";
    if (actual.length) status = "purchased";
    else if (mission.unavailableCategoryIds.includes(item.categoryId)) status = "unavailable";
    return { ...item, actualQuantity, actualCost, status };
  });
  const checks = ["checking", "ready"].includes(mission.stage) ? missionChecks(state, asOf) : [];
  let planChanged = false;
  if (mission.stage === "ready") {
    const blocked = taskList(state, asOf).some(
      (task) =>
        ["planned", "postponed"].includes(task.status) &&
        task.date <= nextShoppingDate(state, asOf) &&
        task.issue,
    );
    planChanged =
      blocked ||
      mission.shoppingDate !== nextShoppingDate(state, asOf) ||
      JSON.stringify(tripPlan(state, asOf)) !== JSON.stringify(mission.plan);
  }
  const pendingCount = items.filter((item) => item.status === "pending").length;
  return {
    mission,
    stage: mission.stage,
    checks,
    items,
    planChanged,
    plannedCost: items.reduce((sum, item) => sum + item.cost, 0),
    actualCost: purchases.reduce((sum, event) => sum + (event.cost ?? 0), 0),
    purchasedCount: items.filter((item) => item.status === "purchased").length,
    unavailableCount: items.filter((item) => item.status === "unavailable").length,
    pendingCount,
    canPrepare: ["checking", "ready"].includes(mission.stage) && checks.length === 0,
    canStartShopping: mission.stage === "ready" && checks.length === 0 && !planChanged,
    canFinish: mission.stage === "shopping" && pendingCount === 0,
  };
}

export function finishMission(state, asOf = todayISO()) {
  const mission = requireMission(state, ["shopping"]);
  if (!missionSummary(state, asOf).canFinish)
    throw new Error("Record the remaining purchases or mark them as not bought before finishing.");
  mission.stage = "completed";
  mission.completedAt = asOf;
  return mission;
}

// Count predicted shortage days. A refill is available at the start of the day.
function taskSupplyGap(state, task, asOf = todayISO(), purchaseProduct = null) {
  const category = state.categories.find((item) => item.id === task?.categoryId);
  if (!category) return { daysSupplyGap: 0, safetyGapDays: 0, firstGapDate: null };
  const product = purchaseProduct ?? catalogue(state).find((item) => item.id === task?.productId);
  const active = task && ["planned", "postponed"].includes(task.status) && !task.issue && product;
  let remaining = projectedStock(category, state.prefs, asOf);
  let daysSupplyGap = 0;
  let safetyGapDays = 0;
  let firstGapDate = null;
  for (let index = 0; index < state.prefs.horizon; index++) {
    const date = addDays(asOf, index);
    if (active && date === task.date) remaining += product.pack * task.count;
    const demand = estimateDemand(category, state.prefs, 1, date);
    if (remaining + 1e-9 < demand) {
      daysSupplyGap++;
      firstGapDate ??= date;
    }
    if (remaining < (category.safetyStock ?? 0)) safetyGapDays++;
    remaining = Math.max(0, remaining - demand);
  }
  return { daysSupplyGap, safetyGapDays, firstGapDate };
}

function getTaskImpact(state, task, asOf = todayISO(), plan = currentPlan(state, asOf)) {
  const line = plan.find((item) => item.forecast.category.id === task?.categoryId);
  const product = line?.choice.product ?? catalogue(state).find((item) => item.id === task?.productId);
  const summary = totals(plan);
  const choice = line?.choice;
  return {
    cost: choice?.cost ?? 0,
    coverage: line?.forecast.need === 0 ? 1 : (choice?.coverage ?? 0),
    extra: choice?.extra ?? 0,
    ...taskSupplyGap(state, task, asOf, product),
    depletionDate: line?.forecast.depletionDate ?? null,
    date: task?.date ?? null,
    productName: product?.name ?? "No purchase",
    count: task?.status === "cancelled" ? 0 : (task?.count ?? 0),
    issue: task?.issue ?? "",
    totalCost: summary.cost,
    planCoverage: summary.coverage,
    budgetRemaining: availableBudget(state, asOf) - summary.cost,
    unmetCount: plan.filter((item) => item.forecast.need > 0 && item.choice.coverage < 1).length,
  };
}

function missionPurchasePlan(state, purchases, asOf) {
  return purchases.map((purchase) => {
    const category = state.categories.find((item) => item.id === purchase.task.categoryId);
    const forecast = predict(category, state.prefs, asOf);
    const product = {
      id: purchase.task.productId,
      category: category.id,
      name: purchase.productName,
      pack: purchase.pack,
      price: purchase.cost / purchase.task.count,
    };
    return {
      forecast,
      choice: {
        product,
        count: purchase.task.count,
        cost: purchase.cost,
        coverage: forecast.need > 0 ? Math.min(1, purchase.quantity / forecast.need) : 1,
        extra: Math.max(0, purchase.quantity - forecast.need),
      },
    };
  });
}

function previewMissionPostponement(state, edit, asOf) {
  let purchase;
  try {
    purchase = taskPurchase(state, edit.id, asOf, "mission");
  } catch (error) {
    const item = state.mission?.plan.find((entry) => entry.taskId === edit.id);
    if (!item) throw error;
    purchase = {
      task: {
        id: item.taskId,
        categoryId: item.categoryId,
        productId: item.productId,
        count: item.count,
        date: item.date,
        status: "planned",
        issue: error instanceof Error ? error.message : "Review this selection before postponing it.",
      },
      productName: item.productName,
      pack: item.pack,
      unit: item.unit,
      quantity: item.count * item.pack,
      cost: item.cost,
    };
  }
  // Only compare the item being postponed.
  const beforePlan = missionPurchasePlan(state, [purchase], asOf);
  const original = { ...purchase.task, status: purchase.task.status ?? "planned" };
  const before = getTaskImpact(state, original, asOf, beforePlan);
  const nextState = structuredClone(state);
  try {
    postponeMissionSelection(nextState, edit, asOf);
    const changed = nextState.tasks.find((task) => task.id === edit.id);
    const afterPlan = missionPurchasePlan(
      nextState,
      [taskPurchase(nextState, edit.id, asOf, "mission")],
      asOf,
    );
    const after = getTaskImpact(nextState, changed, asOf, afterPlan);
    return { singlePurchase: true, valid: true, issue: "", before, after, nextState };
  } catch (error) {
    const issue = error instanceof Error ? error.message : "This date cannot be saved.";
    const proposed = { ...original, date: edit.date, status: "postponed", issue };
    const after = { ...getTaskImpact(state, proposed, asOf, beforePlan), issue };
    return { singlePurchase: true, valid: false, issue, before, after, nextState: null };
  }
}

export function previewTaskChange(state, edit, asOf = todayISO(), source = "task") {
  const confirmation = source === "confirmation";
  if (confirmation && !missionSelectionNeedsConfirmation(state, edit.id, asOf))
    throw new Error("This selection changed. Review the current shopping list again.");
  if (
    source === "mission" &&
    edit.status === "postponed" &&
    !edit.restore &&
    edit.productId === undefined &&
    edit.count === undefined
  )
    return previewMissionPostponement(state, edit, asOf);
  const context =
    source === "mission" || confirmation ? missionSelectionContext(state, edit.id, asOf, source) : null;
  let beforePurchase;
  if (context) {
    try {
      beforePurchase = taskPurchase(state, edit.id, asOf, "mission");
    } catch (error) {
      const item = state.mission.plan.find((entry) => entry.taskId === edit.id);
      beforePurchase = {
        task: {
          id: item.taskId,
          categoryId: item.categoryId,
          productId: item.productId,
          count: item.count,
          date: item.date,
          status: "planned",
          issue:
            error instanceof Error ? error.message : "Review this older selection before saving it again.",
        },
        productName: item.productName,
        pack: item.pack,
        unit: item.unit,
        quantity: item.count * item.pack,
        cost: item.cost,
      };
    }
  }
  const beforePlan = context
    ? missionPurchasePlan(state, [...context.reservedPurchases, beforePurchase], asOf)
    : currentPlan(state, asOf);
  const original = context
    ? { ...beforePurchase.task, status: beforePurchase.task.status ?? "planned" }
    : taskList(state, asOf, beforePlan).find((task) => task.id === edit.id);
  const before = getTaskImpact(state, original, asOf, beforePlan);
  const wasNotBought = context && state.mission.unavailableCategoryIds.includes(original.categoryId);
  if (wasNotBought) {
    // Keep the original price for comparison without reserving money for it.
    const activeBefore = getTaskImpact(
      state,
      original,
      asOf,
      missionPurchasePlan(state, context.reservedPurchases, asOf),
    );
    before.totalCost = activeBefore.totalCost;
    before.planCoverage = activeBefore.planCoverage;
    before.budgetRemaining = activeBefore.budgetRemaining;
    before.unmetCount = activeBefore.unmetCount;
  }
  const beforeReservedCost = wasNotBought ? 0 : before.cost;
  const nextState = structuredClone(state);
  try {
    if (!original || original.status === "completed")
      throw new Error("This purchase is no longer editable. Review the latest plan.");
    if (context) {
      if (edit.restore || edit.status === "cancelled")
        throw new Error("Use this shop's not-bought action to remove a confirmed purchase.");
      if (confirmation) {
        nextState.mission.unavailableCategoryIds = nextState.mission.unavailableCategoryIds.filter(
          (id) => id !== original.categoryId,
        );
        context.validationState.mission.unavailableCategoryIds = [
          ...nextState.mission.unavailableCategoryIds,
        ];
      }
      if (!context.validationState.tasks.some((task) => task.id === edit.id))
        context.validationState.tasks.push({
          ...original,
          updatedAt: state.mission.startedAt + "T00:00:00.000Z",
        });
      modifyTask(context.validationState, edit, asOf, source);
      const updated = context.validationState.tasks.find((task) => task.id === edit.id);
      nextState.tasks = nextState.tasks.filter((task) => task.id !== edit.id);
      nextState.tasks.push(updated);
      saveMissionSelection(nextState, edit.id, state.mission.id, asOf, source);
    } else if (edit.restore) restoreTask(nextState, edit.id);
    else modifyTask(nextState, edit, asOf);
    const afterPlan = context
      ? missionPurchasePlan(
          nextState,
          [...context.reservedPurchases, taskPurchase(nextState, edit.id, asOf, "mission")],
          asOf,
        )
      : currentPlan(nextState, asOf);
    const changed = context
      ? nextState.tasks.find((task) => task.id === edit.id)
      : taskList(nextState, asOf, afterPlan).find((task) => task.id === edit.id);
    const after = getTaskImpact(
      nextState,
      changed ?? {
        categoryId: original.categoryId,
        status: "cancelled",
        count: 0,
      },
      asOf,
      afterPlan,
    );
    return {
      valid: true,
      issue: "",
      before,
      after,
      nextState,
      confirmation,
      estimatedReservations: context?.reservedPurchases.some((purchase) => purchase.estimated) ?? false,
    };
  } catch (error) {
    const issue = error instanceof Error ? error.message : "This plan cannot be saved.";
    const proposed = { ...original, ...edit, issue };
    const product = catalogue(state).find(
      (item) => item.id === proposed.productId && item.category === original?.categoryId,
    );
    const line = beforePlan.find((item) => item.forecast.category.id === original?.categoryId);
    const proposedCount = Number(proposed.count);
    const count =
      proposed.status === "cancelled" || !Number.isFinite(proposedCount) ? 0 : Math.max(0, proposedCount);
    const cost = product ? product.price * count : 0;
    const after = {
      ...getTaskImpact(state, proposed, asOf, beforePlan),
      cost,
      count,
      coverage:
        line?.forecast.need > 0 ? Math.min(1, ((product?.pack ?? 0) * count) / line.forecast.need) : 1,
      extra: Math.max(0, (product?.pack ?? 0) * count - (line?.forecast.need ?? 0)),
      totalCost: before.totalCost - beforeReservedCost + cost,
      budgetRemaining: availableBudget(state, asOf) - (before.totalCost - beforeReservedCost + cost),
      issue,
    };
    return { valid: false, issue, before, after, nextState: null };
  }
}

export function weeklyDecisions(state, asOf = todayISO()) {
  const plan = currentPlan(state, asOf);
  const tasks = taskList(state, asOf, plan);
  const visit = nextShoppingDate(state, asOf);
  const interval = Math.max(1, Math.round(state.prefs.shoppingFrequency ?? 7));
  const following = addDays(visit, interval);
  const result = { urgent: [], upcoming: [], enough: [] };
  for (const line of plan) {
    const category = line.forecast.category;
    const forecast = line.forecast;
    const task = tasks.find((item) => item.categoryId === category.id && item.status !== "completed");
    const deadline = Number.isFinite(forecast.buyIn) ? addDays(asOf, forecast.buyIn) : null;
    const needsEstimate =
      forecast.rate <= 0 && (forecast.estimatedStock <= 0 || forecast.confidence !== "Established history");
    let group = "upcoming";
    let reason;
    const recheckDate = deadline && deadline > asOf && deadline < following ? deadline : following;
    if (needsEstimate) {
      group = "urgent";
      reason =
        !category.observations?.length && !category.history.length
          ? "A daily usage estimate is missing. Add one before relying on refill dates."
          : "Recorded consumption is zero or not established. Check usage before relying on refill dates.";
    } else if (forecast.need === 0) {
      group = "enough";
      reason =
        forecast.rate <= 0
          ? `No consumption is predicted from the recorded usage. Skip this purchase; check again on ${recheckDate}.`
          : `Current stock covers the next ${state.prefs.horizon} days and safety stock. Skip this purchase; check again on ${recheckDate}.`;
    } else if (
      (deadline && deadline < following) ||
      (task && task.status !== "cancelled" && task.date <= visit)
    ) {
      group = "urgent";
      reason =
        deadline && deadline < visit
          ? `Refill by ${deadline}, before your ${visit} shop. An earlier top-up may be needed.`
          : `Include this in your ${visit} shop: the next visit on ${following} would be too late for the refill window.`;
    } else {
      reason = `Enough until a later shopping visit. Review on ${recheckDate}; a refill is expected within your ${state.prefs.horizon}-day plan.`;
    }
    if (task?.status === "cancelled")
      reason += " You skipped this purchase; restore it if your decision changes.";
    if (forecast.need > 0 && !line.choice.count && task?.status !== "cancelled")
      reason += " No purchase is funded yet; review your budget or product filters.";
    result[group].push({
      category,
      forecast,
      choice: line.choice,
      task,
      reason,
      actionDate: task?.date ?? deadline,
      recheckDate,
      group,
      needsEstimate,
      impact: getTaskImpact(
        state,
        task ?? { categoryId: category.id, status: "cancelled", count: 0 },
        asOf,
        plan,
      ),
    });
  }
  for (const group of Object.values(result))
    group.sort(
      (a, b) =>
        (a.actionDate ?? "9999").localeCompare(b.actionDate ?? "9999") ||
        b.category.priority - a.category.priority,
    );
  const summary = totals(plan);
  return {
    ...result,
    summary: {
      nextShoppingDate: visit,
      followingShoppingDate: following,
      budget: availableBudget(state, asOf),
      plannedCost: summary.cost,
      thisShopCost: tasks
        .filter((task) => ["planned", "postponed"].includes(task.status) && !task.issue && task.date <= visit)
        .reduce(
          (sum, task) =>
            sum + (plan.find((item) => item.forecast.category.id === task.categoryId)?.choice.cost ?? 0),
          0,
        ),
      coverage: summary.coverage,
      unmetCount: plan.filter((item) => item.forecast.need > 0 && item.choice.coverage < 1).length,
      skipCount: result.enough.filter((item) => item.choice.count === 0).length,
    },
  };
}
