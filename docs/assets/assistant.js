import { isISODate, money, todayISO, totals } from "./engine.js?v=0.4.2";
import { availableBudget, currentPlan, nextShoppingDate } from "./household.js?v=0.4.2";
import { weeklyDecisions } from "./planning.js?v=0.4.2";
import { parseRoutineSentence } from "./capture.js?v=0.4.2";

const categoryWords = {
  toothpaste: /tooth\s*paste|牙膏/i,
  laundry: /laundry|detergent|洗衣/i,
  shampoo: /shampoo|洗发|洗髮/i,
  soap: /hand\s*wash|hand\s*soap|洗手/i,
  paper: /toilet\s*(?:paper|rolls?)|tissue|卫生纸|厕纸|卷纸|纸巾/i,
  bags: /bin\s*bags?|trash\s*bags?|garbage\s*bags?|垃圾袋/i,
};

const percent = (value) => `${Math.round(value * 100)}%`;
const amount = (value) =>
  Number(value.toFixed(2)).toLocaleString("en-GB", {
    maximumFractionDigits: 2,
  });

function reply(
  state,
  kind,
  title,
  summary,
  facts = [],
  reasons = [],
  actions = [],
) {
  return {
    kind,
    title,
    summary,
    facts,
    reasons,
    actions,
    source: "Local planning preview",
    revision: state.revision ?? 0,
  };
}

function help(state, message) {
  return reply(
    state,
    "unknown",
    "Choose a household planning question",
    message ||
      "This preview can explain your shopping list, compare a GBP budget, or draft travel and visitor routines. It does not run a language model.",
    [],
    [
      "Try: 帮我配置一次采买",
      "Try: What should I buy this week?",
      "Try: My budget is £10. Can I spend less?",
      "Try: Why should I buy toothpaste?",
      "Try: 全家下周出门7天",
    ],
    [{ label: "Review household preferences", kind: "go", page: "settings" }],
  );
}

function setupReply(state, asOf) {
  if (state.mission && state.mission.stage !== "completed")
    return reply(
      state,
      "setup",
      "Continue the shop you already started",
      "Your current shopping trip is still in progress. Finish its stock checks and purchase records before starting another one.",
      [],
      [],
      [{ label: "Continue this shop", kind: "go", page: "shopping" }],
    );
  const shoppingDate = nextShoppingDate(state, asOf);
  const budget = state.prefs.budget;
  return reply(
    state,
    "setup",
    "Your shop setup is ready to review",
    "I used your saved shopping date, allowance and household records. Review the date, budget and note before starting this shop.",
    [
      { label: "Suggested shopping date", value: shoppingDate },
      { label: "Remaining shopping allowance", value: money(budget) },
      {
        label: "Available after monthly limit",
        value: money(availableBudget(state, asOf)),
      },
      {
        label: "Saved essentials to check",
        value: String(state.categories.length),
      },
    ],
    [
      "This supported local shortcut uses saved settings; it does not understand arbitrary setup details or call a chat model.",
      "Current stock includes recorded or approximate amounts. The next step checks the essentials that need attention before preparing a list.",
      "Saving starts a shopping trip. It does not buy anything, change stock or record a payment.",
    ],
    [
      {
        label: "Review setup draft",
        kind: "setup",
        shoppingDate,
        budget,
        note: "",
      },
    ],
  );
}

function namedCategory(state, question) {
  const lower = question.toLowerCase();
  return state.categories.find(
    (category) =>
      lower.includes(category.name.toLowerCase()) ||
      lower.split(/[^a-z0-9_-]+/).includes(category.id.toLowerCase()) ||
      categoryWords[category.id]?.test(question),
  );
}

function whyReply(state, question, asOf) {
  const category = namedCategory(state, question);
  if (!category) return null;
  const weekly = weeklyDecisions(state, asOf);
  const item = [...weekly.urgent, ...weekly.upcoming, ...weekly.enough].find(
    (entry) => entry.category.id === category.id,
  );
  if (!item) return null;
  const forecast = item.forecast;
  const choice = item.choice;
  const reasons = [item.reason, choice.reason];
  if (item.needsEstimate)
    reasons.push(
      "Add a daily usage estimate or a dated usage record before relying on a refill date.",
    );
  reasons.push(
    "These figures use the latest recorded snapshot, forecast consumption and your current product filters. They are estimates, not a measurement of today's cupboard.",
  );
  return reply(
    state,
    "why",
    `${category.name}: the reason behind the suggestion`,
    item.needsEstimate
      ? "Check the usage estimate before deciding."
      : item.group === "enough"
        ? "There is a reason to skip this purchase for now."
        : item.group === "urgent"
          ? "This essential needs attention before or at your next shop."
          : "This essential can wait until a later visit.",
    [
      {
        label: "Estimated remaining",
        value: `${amount(forecast.estimatedStock)} ${category.unit}`,
      },
      {
        label: `${state.prefs.horizon}-day forecast gap`,
        value: `${amount(forecast.need)} ${category.unit}`,
      },
      {
        label: "Selected purchase",
        value: choice.product
          ? `${choice.count} × ${choice.product.name} · ${money(choice.cost)}`
          : "No purchase selected",
      },
      { label: "Check again", value: item.recheckDate },
    ],
    reasons.filter(Boolean),
    [
      ...(item.task && item.task.status !== "completed"
        ? [
            {
              label: "Preview this purchase",
              kind: "task",
              taskId: item.task.id,
            },
          ]
        : []),
      { label: "Check actual stock", kind: "go", page: "inventory" },
    ],
  );
}

function weeklyReply(state, asOf) {
  if (!state.categories.length)
    return reply(
      state,
      "weekly",
      "Start with your cupboard",
      "Add a few essentials and their current amounts before asking for a weekly list.",
      [],
      [],
      [{ label: "Add an essential", kind: "go", page: "inventory" }],
    );
  const weekly = weeklyDecisions(state, asOf);
  const names = (items) => items.map((item) => item.category.name).join(", ");
  return reply(
    state,
    "weekly",
    "A small list for your next shop",
    `${weekly.urgent.length} essential(s) need attention before or at your ${weekly.summary.nextShoppingDate} shop; ${weekly.enough.length} already have enough predicted stock.`,
    [
      { label: "Next shopping date", value: weekly.summary.nextShoppingDate },
      {
        label: "Suggested spend by that date",
        value: money(weekly.summary.thisShopCost),
      },
      {
        label: "Available planning budget",
        value: money(weekly.summary.budget),
      },
      {
        label: `${state.prefs.horizon}-day demand coverage`,
        value: percent(weekly.summary.coverage),
      },
    ],
    [
      weekly.urgent.length
        ? `This shop / check usage: ${names(weekly.urgent)}.`
        : "No essential is forecast to need a refill before the following shopping visit.",
      ...(weekly.upcoming.length
        ? [`Can wait: ${names(weekly.upcoming)}.`]
        : []),
      ...(weekly.enough.length
        ? [`Already enough: ${names(weekly.enough)}.`]
        : []),
      ...(weekly.summary.unmetCount
        ? [
            `${weekly.summary.unmetCount} essential(s) have unmet forecast demand. Review the budget, manual choices or firm product exclusions.`,
          ]
        : []),
      "Stock and refill dates are forecasts. Check actual stock before buying; this reply records no purchase.",
    ],
    [
      { label: "View the next step", kind: "go", page: "shopping" },
      { label: "See refill dates", kind: "go", page: "calendar" },
    ],
  );
}

function budgetReply(state, question, asOf) {
  if (
    /[$€¥￥]|\b(?:USD|EUR|CNY|RMB|dollars?|euros?|yuan)\b|人民币|美元|欧元|\d\s*元/i.test(
      question,
    )
  )
    return help(
      state,
      "The current household uses GBP. Enter an amount such as £10 or 10英镑; this preview does not convert currencies.",
    );
  const match =
    question.match(/(?:£|GBP\s*)(-?\d+(?:\.\d+)?)/i) ||
    question.match(/(-?\d+(?:\.\d+)?)\s*(?:英镑|GBP|pounds?)/i);
  if (!match && /\d/.test(question))
    return help(
      state,
      "Include GBP with the budget, for example £10 or 10英镑, so the draft does not guess a currency.",
    );
  const requested = match
    ? Number(match[1])
    : availableBudget(state, asOf) / 100;
  if (
    !Number.isFinite(requested) ||
    requested < 0 ||
    requested > 200 ||
    Math.round(requested * 100) / 100 !== requested
  )
    return help(
      state,
      "Use a budget from £0 to £200 with no more than two decimal places.",
    );
  const budget = Math.round(requested * 100);
  const draft = structuredClone(state);
  draft.prefs.budget = budget;
  draft.prefs.mode = "lowest-cost";
  const before = totals(currentPlan(state, asOf));
  const afterPlan = currentPlan(draft, asOf);
  const after = totals(afterPlan);
  const unfunded = afterPlan.filter(
    (line) => line.forecast.need > 0 && line.choice.coverage < 1,
  );
  return reply(
    state,
    "budget",
    "Try a lower-cost planning draft",
    `Compare Lowest cost priority with a ${money(budget)} planning allowance. Nothing has been saved.`,
    [
      {
        label: "Planning allowance · current → draft",
        value: `${money(state.prefs.budget)} → ${money(budget)}`,
      },
      {
        label: "Whole plan cost · current → draft",
        value: `${money(before.cost)} → ${money(after.cost)}`,
      },
      {
        label: "Demand coverage · current → draft",
        value: `${percent(before.coverage)} → ${percent(after.coverage)}`,
      },
      {
        label: "Available after monthly limit",
        value: money(availableBudget(draft, asOf)),
      },
    ],
    [
      `Your monthly limit stays ${money(state.prefs.monthlyBudget ?? state.prefs.budget)}. Already recorded purchases still count against it.`,
      "Firm exclusions and manual purchase choices stay in place. Lowest cost is evaluated after demand coverage and urgency; a cheaper total is not guaranteed.",
      unfunded.length
        ? `Unmet forecast demand remains for: ${unfunded.map((line) => line.forecast.category.name).join(", ")}. A lower allowance can leave essentials uncovered.`
        : "This draft covers the calculated demand within the current product catalogue.",
      "Preview the changes, then save only if this is the allowance and priority you want. Purchases, stock and spending history stay unchanged.",
    ],
    [
      {
        label: "Preview budget changes",
        kind: "budget",
        budget,
        mode: "lowest-cost",
      },
    ],
  );
}

function routineReply(state, question, asOf) {
  try {
    const { label, start, end, multiplier, reason } = parseRoutineSentence(
      question,
      asOf,
    );
    return reply(
      state,
      "routine",
      "Review a routine draft",
      "Check the dates and household usage before adding this scenario in Preferences. It has not been saved.",
      [
        { label: "Dates", value: `${start} to ${end}` },
        { label: "Proposed household usage", value: `${multiplier}× normal` },
      ],
      [
        reason,
        "A zero multiplier assumes everyone is away and no household use continues. Change it if someone stays home.",
      ],
      [
        {
          label: "Review routine in Preferences",
          kind: "routine",
          routine: { label, start, end, multiplier },
        },
      ],
    );
  } catch (error) {
    return reply(
      state,
      "routine",
      "A little more detail is needed",
      error.message,
      [],
      [
        "The supported shortcut drafts explicit dates, durations and usage multipliers. It does not guess a visitor's consumption from their name or number.",
      ],
      [{ label: "Fill routine dates manually", kind: "go", page: "settings" }],
    );
  }
}

// A local, deterministic interaction preview. A future model can suggest an
// intent, but the same factual calculations and reviewed actions must remain.
export function assistantReply(state, question, asOf = todayISO()) {
  if (typeof question !== "string" || !question.trim() || question.length > 500)
    return help(
      state,
      "Enter a household planning question of up to 500 characters.",
    );
  if (!isISODate(asOf))
    return help(
      state,
      "Choose a valid planning date before comparing a draft.",
    );
  const text = question.normalize("NFKC").trim();
  if (
    /(?:set\s*up|setup).{0,20}(?:shop|trip)|(?:配置|设置|开始).{0,10}(?:采买|采购|购物)/i.test(
      text,
    )
  )
    return setupReply(state, asOf);
  if (
    /\b(?:travel|away|holiday|vacation|guests?|visitors?)\b|出差|出门|旅行|旅游|不在家|来客|客人|访客|朋友.*来/i.test(
      text,
    )
  )
    return routineReply(state, text, asOf);
  if (
    /budget|cheaper|spend less|lower.?cost|reduce.{0,10}(?:cost|spend)|预算|省钱|便宜|少花|英镑|£/i.test(
      text,
    )
  )
    return budgetReply(state, text, asOf);
  const explanation = whyReply(state, text, asOf);
  if (explanation) return explanation;
  if (
    /this week|next shop|what.{0,20}(?:buy|refill)|shopping list|weekly|这周|本周|买什么|要买|补什么|采购清单|购物清单/i.test(
      text,
    )
  )
    return weeklyReply(state, asOf);
  return help(state);
}
