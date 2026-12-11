import { daysBetween, isISODate, predict, todayISO } from "./engine.js?v=0.4.41";
import { catalogue, missionSelectionContext, nextShoppingDate, saveMissionSelection, taskList, taskPurchase } from "./household.js?v=0.4.41";

// A mission keeps one shopping trip together. Stock and spending still belong
// to the existing ledger; the plan is a snapshot for a useful comparison later.
function suggestedChecks(state, asOf) {
  return state.categories
    .map((category) => {
      const forecast = predict(category, state.prefs, asOf);
      const age = daysBetween(category.stockDate ?? asOf, asOf);
      const needsUsage = forecast.rate <= 0;
      const approximate = category.stockMethod !== "measured";
      return {
        categoryId: category.id,
        name: category.name,
        stock: category.stock,
        unit: category.unit,
        stockDate: category.stockDate ?? asOf,
        daysLeft: forecast.days,
        needsUsage,
        reason: needsUsage
          ? "A daily-use estimate is missing. Check it before trusting a refill date."
          : age >= 7
            ? `This amount was last checked ${age} days ago.`
            : "This amount is approximate. A quick look can improve this shop.",
        score:
          (needsUsage ? 100 : 0) +
          (age >= 7 ? 30 : 0) +
          (forecast.buyIn <= 7 ? 20 : 0) +
          category.priority,
        needsCheck: needsUsage || age >= 7 || approximate,
      };
    })
    .filter((item) => item.needsCheck)
    .sort((first, second) => second.score - first.score)
    .slice(0, 3);
}

export function missionChecks(state, asOf = todayISO()) {
  if (!state.mission) return suggestedChecks(state, asOf);
  const candidates = new Map(
    state.categories.map((category) => [category.id, category]),
  );
  return state.mission.checkCategoryIds.flatMap((id) => {
    const category = candidates.get(id);
    if (!category) return [];
    const checked = state.mission.checks.find((item) => item.categoryId === id);
    if (
      checked &&
      checked.stock === category.stock &&
      checked.stockDate === category.stockDate &&
      checked.daily === category.daily
    )
      return [];
    const forecast = predict(category, state.prefs, asOf);
    const age = daysBetween(category.stockDate ?? asOf, asOf);
    return [
      {
        categoryId: id,
        name: category.name,
        stock: category.stock,
        unit: category.unit,
        stockDate: category.stockDate ?? asOf,
        daysLeft: forecast.days,
        needsUsage: forecast.rate <= 0,
        reason: checked
          ? "This stock record changed after your check. Review the new amount."
          : forecast.rate <= 0
            ? "A daily-use estimate is missing. Check it before trusting a refill date."
            : age >= 7
              ? `This amount was last checked ${age} days ago.`
              : "This amount is approximate. Check it or explicitly keep the estimate.",
      },
    ];
  });
}

function tripPlan(state, asOf) {
  const date = nextShoppingDate(state, asOf);
  const products = catalogue(state);
  return taskList(state, asOf)
    .filter(
      (task) =>
        ["planned", "postponed"].includes(task.status) && task.date <= date,
    )
    .map((task) => {
      if (task.issue) throw new Error(task.issue);
      const category = state.categories.find(
        (item) => item.id === task.categoryId,
      );
      const product = products.find((item) => item.id === task.productId);
      if (!category || !product)
        throw new Error("An item changed. Review the current shopping plan.");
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
    throw new Error(
      "This shopping trip has changed. Open the current trip to continue.",
    );
  return state.mission;
}

export function startMission(state, asOf = todayISO(), note = "") {
  if (state.mission && state.mission.stage !== "completed")
    throw new Error(
      "Finish the current shopping trip before starting another one.",
    );
  if (!isISODate(asOf) || typeof note !== "string" || note.trim().length > 300)
    throw new Error(
      "Use a valid date and a trip note of up to 300 characters.",
    );
  state.mission = {
    id: `shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    startedAt: asOf,
    shoppingDate: nextShoppingDate(state, asOf),
    stage: "checking",
    note: note.trim(),
    checkCategoryIds: suggestedChecks(state, asOf).map(
      (item) => item.categoryId,
    ),
    checks: [],
    plan: [],
    unavailableCategoryIds: [],
    completedAt: null,
  };
  return state.mission;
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
  mission.checks = mission.checks.filter(
    (item) => item.categoryId !== categoryId,
  );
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
    throw new Error(
      "Review the highlighted stock checks or explicitly keep their estimates first.",
    );
  return tripPlan(state, asOf);
}

export function prepareMission(state, asOf = todayISO()) {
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
    throw new Error(
      "A checked stock record changed. Review the highlighted amount before shopping.",
    );
  if (
    mission.shoppingDate !== nextShoppingDate(state, asOf) ||
    JSON.stringify(current) !== JSON.stringify(mission.plan)
  )
    throw new Error(
      "Your plan changed. Review and confirm the updated list before shopping.",
    );
  mission.stage = "shopping";
  return mission;
}

export function setMissionUnavailable(state, categoryId, unavailable = true) {
  const mission = requireMission(state, ["shopping"]);
  const plannedItem = mission.plan.find((item) => item.categoryId === categoryId);
  if (!plannedItem)
    throw new Error("This item is not in the current shopping trip.");
  const purchased = state.ledger.some(
    (event) =>
      event.kind === "purchase" &&
      event.missionId === mission.id &&
      event.categoryId === categoryId,
  );
  if (purchased)
    throw new Error(
      "This purchase is already recorded. Review its actual amount instead.",
    );
  const unavailableCategoryIds = mission.unavailableCategoryIds.filter(
    (id) => id !== categoryId,
  );
  if (!unavailable && mission.unavailableCategoryIds.includes(categoryId)) {
    const trial = structuredClone(state);
    trial.mission.unavailableCategoryIds = unavailableCategoryIds;
    const task = trial.tasks.find((item) => item.id === plannedItem.taskId);
    const pending = task?.pendingMissionSelection;
    const selection = task?.missionSelection;
    if (pending !== undefined && (
      !pending || typeof pending !== "object" || Array.isArray(pending) ||
      typeof pending.missionId !== "string" || !pending.missionId.trim()
    ))
      throw new Error("This saved shopping selection no longer matches its task. Edit or restore the task.");
    if (pending?.missionId === mission.id) {
      if (pending.task?.date !== task.date)
        throw new Error("This saved shopping selection no longer matches its task. Edit or restore the task.");
      task.missionSelection = pending;
      delete task.pendingMissionSelection;
    } else if (task) {
      const selectedTask = selection?.missionId === mission.id
        ? selection.task
        : null;
      const changed = selectedTask
        ? selectedTask.productId !== task.productId || selectedTask.count !== task.count
        : task.productId !== plannedItem.productId ||
          task.count !== plannedItem.count || task.date !== plannedItem.date;
      // Older tasks have no deferred choice. Explicit restoration can freeze
      // their current valid choice without replacing an already matching price.
      if (changed) saveMissionSelection(trial, task.id, mission.id);
    }
    const purchase = taskPurchase(trial, plannedItem.taskId, todayISO(), "mission");
    const { reservedCost, budget } = missionSelectionContext(
      trial, plannedItem.taskId, todayISO(), "confirmation",
    );
    if (!Number.isInteger(purchase.cost) || purchase.cost < 0 ||
        purchase.cost + reservedCost > budget)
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
    const actual = purchases.filter(
      (event) => event.categoryId === item.categoryId,
    );
    const actualQuantity = actual.reduce(
      (sum, event) => sum + event.quantity,
      0,
    );
    const actualCost = actual.reduce(
      (sum, event) => sum + (event.cost ?? 0),
      0,
    );
    return {
      ...item,
      actualQuantity,
      actualCost,
      status: actual.length
        ? "purchased"
        : mission.unavailableCategoryIds.includes(item.categoryId)
          ? "unavailable"
          : "pending",
    };
  });
  const checks = ["checking", "ready"].includes(mission.stage)
    ? missionChecks(state, asOf)
    : [];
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
    unavailableCount: items.filter((item) => item.status === "unavailable")
      .length,
    pendingCount,
    canPrepare:
      ["checking", "ready"].includes(mission.stage) && checks.length === 0,
    canStartShopping:
      mission.stage === "ready" && checks.length === 0 && !planChanged,
    canFinish: mission.stage === "shopping" && pendingCount === 0,
  };
}

export function finishMission(state, asOf = todayISO()) {
  const mission = requireMission(state, ["shopping"]);
  if (!missionSummary(state, asOf).canFinish)
    throw new Error(
      "Record the remaining purchases or mark them as not bought before finishing.",
    );
  mission.stage = "completed";
  mission.completedAt = asOf;
  return mission;
}
