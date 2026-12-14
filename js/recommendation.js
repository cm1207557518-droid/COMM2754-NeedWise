import { candidateDetails, choiceDetails, isISODate, todayISO } from "./engine.js";
import {
  availableBudget,
  catalogue,
  currentPlan,
  recommendationCatalogue,
  taskList,
} from "./household.js";

function dataSource(product) {
  return {
    source: product.source || "Source not recorded",
    priceDate: product.priceDate ?? null,
    priceType: product.priceType ?? "unverified",
    isDemo: product.priceType === "demo",
    priceBasis:
      product.priceType === "snapshot"
        ? "user-snapshot"
        : product.priceType === "demo"
          ? "demo"
          : "unverified",
  };
}

function missionStatus(state, item) {
  if (
    (state.ledger ?? []).some(
      (event) =>
        event.kind === "purchase" &&
        event.missionId === state.mission.id &&
        event.categoryId === item.categoryId,
    )
  )
    return "purchased";
  return (state.mission.unavailableCategoryIds ?? []).includes(item.categoryId)
    ? "unavailable"
    : "pending";
}

// Reserve other planned purchases before assessing a replacement. Confirmed
// trip amounts take precedence over a newly computed automatic suggestion.
function reservedBudget(state, plan, categoryId, mission) {
  const reserved = new Map(
    plan
      .filter((line) => line.forecast.category.id !== categoryId)
      .map((line) => [line.forecast.category.id, line.choice.cost]),
  );
  for (const item of mission?.plan ?? []) {
    if (item.categoryId === categoryId) continue;
    reserved.set(item.categoryId, missionStatus(state, item) === "pending" ? item.cost : 0);
  }
  return [...reserved.values()].reduce((sum, cost) => sum + cost, 0);
}

function describe(forecast, product, count, pool, prefs, automaticIds) {
  return {
    ...choiceDetails(forecast, product, count, pool, prefs),
    ...dataSource(product),
    automaticEligible: automaticIds.has(product.id),
  };
}

// This is a read-only comparison, not a shopping operation. The returned edit
// must still go through previewTaskChange and the existing confirmation form.
export function compareProduct(state, productId, asOf = todayISO()) {
  if (!isISODate(asOf)) throw new Error("Invalid comparison date.");
  const allProducts = catalogue(state);
  const product = allProducts.find((item) => item.id === productId) ?? null;
  const category = state.categories.find((item) => item.id === product?.category) ?? null;
  const budget = availableBudget(state, asOf);
  const base = {
    product,
    category,
    date: asOf,
    mode: state.prefs.mode ?? "minimal-waste",
    forecast: null,
    current: null,
    scanned: null,
    candidates: [],
    task: null,
    taskSource: null,
    missionStage: state.mission?.stage ?? "idle",
    availableBudget: budget,
    reservedCost: 0,
    remainingBudget: budget,
    canPreviewReplacement: false,
    replacementReason:
      "This product is not linked to a current inventory item. Review it in Shop first.",
    replacement: null,
  };
  if (!product || !category) return base;

  // Every side uses this exact dated forecast, including a confirmed trip's
  // quantity. Trip counts and prices remain facts; the gap is a prediction.
  const plan = currentPlan(state, asOf);
  const line = plan.find((item) => item.forecast.category.id === category.id);
  const forecast = line.forecast;
  const tasks = taskList(state, asOf, plan);
  const mission = ["ready", "shopping"].includes(state.mission?.stage) ? state.mission : null;
  const missionItem = mission?.plan.find((item) => item.categoryId === category.id) ?? null;
  const editableTask = mission
    ? (tasks.find(
        (task) => task.id === missionItem?.taskId && ["planned", "postponed"].includes(task.status),
      ) ?? null)
    : (tasks.find(
        (task) => task.categoryId === category.id && ["planned", "postponed"].includes(task.status),
      ) ?? null);
  const status = missionItem ? missionStatus(state, missionItem) : null;
  const task = missionItem
    ? {
        id: missionItem.taskId,
        categoryId: missionItem.categoryId,
        productId: missionItem.productId,
        count: missionItem.count,
        date: missionItem.date,
        status: status === "purchased" ? "completed" : "planned",
        ...(editableTask?.issue ? { issue: editableTask.issue } : {}),
      }
    : editableTask;
  const pool = recommendationCatalogue(state);
  const automaticIds = new Set(pool.map((item) => item.id));
  const reservedCost = reservedBudget(state, plan, category.id, mission);
  const remainingBudget = Math.max(0, budget - reservedCost);
  const prefs = { ...state.prefs, budget: remainingBudget };
  const candidates = candidateDetails(forecast, pool, prefs).map((detail) => ({
    ...detail,
    ...dataSource(detail.product),
    automaticEligible: true,
  }));
  let scanned = candidates.find((detail) => detail.product.id === product.id);
  if (!scanned) {
    const desiredCount =
      forecast.need > 0 && product.pack > 0
        ? Math.min(100, Math.ceil(forecast.need / product.pack))
        : 0;
    const affordableCount =
      product.price > 0 ? Math.min(desiredCount, Math.floor(remainingBudget / product.price)) : 0;
    scanned = describe(
      forecast,
      product,
      affordableCount || desiredCount,
      pool,
      prefs,
      automaticIds,
    );
    scanned.recommended = false;
    scanned.reason =
      "Not part of the automatic recommendation catalogue. An explicit manual choice must be reviewed.";
  }

  let current = null;
  const selected = allProducts.find(
    (item) => item.id === task?.productId && item.category === category.id,
  );
  if (task && (selected || missionItem)) {
    // A saved catalogue price may have changed since the trip was confirmed.
    const currentProduct = missionItem
      ? {
          ...(selected ?? {}),
          id: missionItem.productId,
          category: category.id,
          name: missionItem.productName,
          pack: missionItem.pack,
          price: missionItem.cost / missionItem.count,
        }
      : selected;
    current = describe(forecast, currentProduct, task.count, pool, prefs, automaticIds);
    current.taskId = task.id;
    current.date = task.date;
    current.confirmed = Boolean(missionItem);
    current.status = status ?? task.status;
    if (missionItem) {
      current.cost = missionItem.cost;
      current.priceBasis = "confirmed-shopping-list";
      current.catalogueSource = current.source;
      current.cataloguePriceDate = current.priceDate;
      current.source = "Confirmed shopping-list snapshot";
      current.priceDate = null;
    }
  } else if (!mission && line.choice.product) {
    current = describe(forecast, line.choice.product, line.choice.count, pool, prefs, automaticIds);
    current.confirmed = false;
    current.status = "suggested";
  }

  const staleMission =
    missionItem &&
    (!editableTask ||
      editableTask.productId !== missionItem.productId ||
      editableTask.count !== missionItem.count ||
      editableTask.date !== missionItem.date);
  let replacementReason =
    "Review the proposed change before confirming it. Nothing has been purchased.";
  if (mission?.stage === "shopping")
    replacementReason =
      "Shopping is in progress. The confirmed list cannot be replaced here. Finish this shop and review the next plan in Shop.";
  else if (status === "purchased")
    replacementReason =
      "This trip item has already been purchased. Review its actual record rather than replacing it.";
  else if (forecast.need <= 0)
    replacementReason =
      "Current stock covers the planning period and safety stock. No purchase is needed.";
  else if (!task || !editableTask || task.issue || staleMission)
    replacementReason =
      "No valid editable task matches this item in the current shop. Review and confirm the list in Shop first.";
  else if (status === "unavailable")
    replacementReason =
      "This trip item is marked as not bought. Review the shopping trip in Shop first.";
  else if (scanned.check.status !== "Match") replacementReason = scanned.check.reasons.join(" ");
  else if (!scanned.affordable || scanned.count < 1)
    replacementReason = "No pack fits the remaining budget after the other planned shopping items.";
  else if (task.productId === product.id)
    replacementReason = "This product is already selected. Review quantities in Shop if needed.";
  else {
    return {
      ...base,
      forecast,
      current,
      scanned,
      candidates,
      task,
      taskSource: missionItem ? "mission" : "task",
      reservedCost,
      remainingBudget,
      canPreviewReplacement: true,
      replacementReason,
      replacement: {
        id: task.id,
        categoryId: category.id,
        productId: product.id,
        count: scanned.count,
        date: task.date < asOf ? asOf : task.date,
        status: "planned",
      },
    };
  }
  return {
    ...base,
    forecast,
    current,
    scanned,
    candidates,
    task,
    taskSource: missionItem ? "mission" : task ? "task" : null,
    reservedCost,
    remainingBudget,
    replacementReason,
  };
}
