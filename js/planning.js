import { addDays, estimateDemand, predict, projectedStock, todayISO, totals } from "./engine.js";
import {
  availableBudget,
  catalogue,
  currentPlan,
  missionSelectionContext,
  missionSelectionNeedsConfirmation,
  modifyTask,
  nextShoppingDate,
  postponeMissionSelection,
  restoreTask,
  saveMissionSelection,
  taskList,
  taskPurchase,
} from "./household.js";

// Count calendar days with insufficient predicted stock. These are scenarios,
// not measured shortages. A refill becomes available at the start of its date.
export function taskSupplyGap(state, task, asOf = todayISO(), purchaseProduct = null) {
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

export function getTaskImpact(state, task, asOf = todayISO(), plan = currentPlan(state, asOf)) {
  const line = plan.find((item) => item.forecast.category.id === task?.categoryId);
  const product =
    line?.choice.product ?? catalogue(state).find((item) => item.id === task?.productId);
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
        issue:
          error instanceof Error ? error.message : "Review this selection before postponing it.",
      },
      productName: item.productName,
      pack: item.pack,
      unit: item.unit,
      quantity: item.count * item.pack,
      cost: item.cost,
    };
  }
  // A date-only comparison covers this frozen purchase, not unconfirmed rows.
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
    source === "mission" || confirmation
      ? missionSelectionContext(state, edit.id, asOf, source)
      : null;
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
            error instanceof Error
              ? error.message
              : "Review this older selection before saving it again.",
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
  const wasNotBought =
    context && state.mission.unavailableCategoryIds.includes(original.categoryId);
  if (wasNotBought) {
    // Keep the frozen item comparison without reserving its inactive purchase.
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
      estimatedReservations:
        context?.reservedPurchases.some((purchase) => purchase.estimated) ?? false,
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
      proposed.status === "cancelled" || !Number.isFinite(proposedCount)
        ? 0
        : Math.max(0, proposedCount);
    const cost = product ? product.price * count : 0;
    const after = {
      ...getTaskImpact(state, proposed, asOf, beforePlan),
      cost,
      count,
      coverage:
        line?.forecast.need > 0
          ? Math.min(1, ((product?.pack ?? 0) * count) / line.forecast.need)
          : 1,
      extra: Math.max(0, (product?.pack ?? 0) * count - (line?.forecast.need ?? 0)),
      totalCost: before.totalCost - beforeReservedCost + cost,
      budgetRemaining:
        availableBudget(state, asOf) - (before.totalCost - beforeReservedCost + cost),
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
    const task = tasks.find(
      (item) => item.categoryId === category.id && item.status !== "completed",
    );
    const deadline = Number.isFinite(forecast.buyIn) ? addDays(asOf, forecast.buyIn) : null;
    const needsEstimate =
      forecast.rate <= 0 &&
      (forecast.estimatedStock <= 0 || forecast.confidence !== "Established history");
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
        .filter(
          (task) =>
            ["planned", "postponed"].includes(task.status) && !task.issue && task.date <= visit,
        )
        .reduce(
          (sum, task) =>
            sum +
            (plan.find((item) => item.forecast.category.id === task.categoryId)?.choice.cost ?? 0),
          0,
        ),
      coverage: summary.coverage,
      unmetCount: plan.filter((item) => item.forecast.need > 0 && item.choice.coverage < 1).length,
      skipCount: result.enough.filter((item) => item.choice.count === 0).length,
    },
  };
}
