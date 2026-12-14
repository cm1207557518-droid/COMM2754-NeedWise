import { isISODate, money, todayISO, totals, addDays } from "./engine.js";
import { availableBudget, currentPlan, nextShoppingDate } from "./household.js";
import { weeklyDecisions, missionSummary, budgetInPence, startShop } from "./planning.js";
import { parseRoutineSentence } from "./capture.js";
import {
  byId,
  renderTemplate,
  replaceContent,
  replaceText,
  setContent,
  workspaceTabs,
  view,
} from "./ui.js";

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

function reply(state, kind, title, summary, facts = [], reasons = [], actions = []) {
  return {
    kind,
    title,
    summary,
    facts,
    reasons,
    actions,
    source: "Household planning preview",
    revision: state.revision ?? 0,
  };
}

function help(state, message) {
  return reply(
    state,
    "unknown",
    "Choose a household planning question",
    message || "Ask about your shopping list, compare a GBP budget, or plan around travel and visitors.",
    [],
    [
      "Try: Help me set up a shop",
      "Try: What should I buy this week?",
      "Try: My budget is £10. Can I spend less?",
      "Try: Why should I buy toothpaste?",
      "Try: We will be away for 7 days next week",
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
      "This draft uses your saved household settings. Check the date and budget before starting.",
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
    reasons.push("Add a daily usage estimate or a dated usage record before relying on a refill date.");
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
      ...(weekly.upcoming.length ? [`Can wait: ${names(weekly.upcoming)}.`] : []),
      ...(weekly.enough.length ? [`Already enough: ${names(weekly.enough)}.`] : []),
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
  if (/[$€¥￥]|\b(?:USD|EUR|CNY|RMB|dollars?|euros?|yuan)\b|人民币|美元|欧元|\d\s*元/i.test(question))
    return help(
      state,
      "The current household uses GBP. Enter an amount such as £10 or 10 GBP; this preview does not convert currencies.",
    );
  const match =
    question.match(/(?:£|GBP\s*)(-?\d+(?:\.\d+)?)/i) ||
    question.match(/(-?\d+(?:\.\d+)?)\s*(?:英镑|GBP|pounds?)/i);
  if (!match && /\d/.test(question))
    return help(
      state,
      "Include GBP with the budget, for example £10 or 10 GBP, so the draft does not guess a currency.",
    );
  const requested = match ? Number(match[1]) : availableBudget(state, asOf) / 100;
  const budget = budgetInPence(requested);
  if (budget === null) {
    return help(state, "Use a budget from £0 to £200 with no more than two decimal places.");
  }
  const draft = structuredClone(state);
  draft.prefs.budget = budget;
  draft.prefs.mode = "lowest-cost";
  const before = totals(currentPlan(state, asOf));
  const afterPlan = currentPlan(draft, asOf);
  const after = totals(afterPlan);
  const unfunded = afterPlan.filter((line) => line.forecast.need > 0 && line.choice.coverage < 1);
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
    const { label, start, end, multiplier, reason } = parseRoutineSentence(question, asOf);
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
function assistantReply(state, question, asOf = todayISO()) {
  if (typeof question !== "string" || !question.trim() || question.length > 500)
    return help(state, "Enter a household planning question of up to 500 characters.");
  if (!isISODate(asOf)) return help(state, "Choose a valid planning date before comparing a draft.");
  const text = question.normalize("NFKC").trim();
  if (/(?:set\s*up|setup).{0,20}(?:shop|trip)|(?:配置|设置|开始).{0,10}(?:采买|采购|购物)/i.test(text))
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

// 首页的助手和手动设置入口
function shopStatus(summary) {
  if (summary.stage === "idle") {
    return "No shop started yet. Choose a shopping date and budget to begin.";
  }

  // 清单生成后如果库存有变化，也可能需要重新核对。
  const count = summary.checks.length;
  if (count > 0) {
    const subject = count === 1 ? "amount needs" : "amounts need";
    return `${count} stock ${subject} checking before you save this shop’s list.`;
  }
  if (summary.stage === "checking") {
    return "Your stock check is ready. Build the list for this shopping visit.";
  }
  if (summary.stage === "ready") {
    if (summary.planChanged) {
      return "Your plan changed. Review and confirm the updated list before shopping.";
    }
    return "Your list is ready. Review the products before recording any purchases.";
  }
  if (summary.stage === "shopping") {
    return `${summary.purchasedCount} purchases recorded; ${summary.pendingCount} items still need a result.`;
  }
  return `Your last shop is complete, with ${money(summary.actualCost)} recorded.`;
}

function shopButtonLabel(stage) {
  if (stage === "idle") return "Plan this shop";
  if (stage === "completed") return "Review last shop";
  return "Continue this shop";
}

function manualSetup(state) {
  const summary = missionSummary(state);
  const stock = weeklyDecisions(state);
  const note = summary.mission?.note;

  // 三个入口固定在 HTML 中。这里只更新本次购物的进度、库存和备注。
  return renderTemplate("home-manual", (root) => {
    replaceText(root, "shop-status", shopStatus(summary));
    view(root, "shop-button").textContent = shopButtonLabel(summary.stage);

    if (state.setupCompleted) {
      view(root, "example-hint").remove();
      root.querySelector("[data-setup-household]").remove();
    }
    view(root, "urgent").textContent = stock.urgent.length;
    view(root, "upcoming").textContent = stock.upcoming.length;
    view(root, "enough").textContent = stock.enough.length;

    if (note) {
      replaceText(root, "note", note);
    } else {
      view(root, "note-line").remove();
    }
  });
}

export function renderHome(state) {
  const assistantSupport = renderTemplate("assistant-support", (root) => {
    const date = root.querySelector('[name="shoppingDate"]');
    date.min = todayISO();
    date.max = addDays(date.min, 90);
  });
  const assistant = renderTemplate("home-assistant", (root) => {
    setContent(root, "#workspaceAssistant", assistantSupport);
  });
  const tabs = workspaceTabs("home", [
    { id: "assistant", label: "Shopping assistant", content: assistant },
    { id: "manual", label: "Setup & progress", content: manualSetup(state) },
  ]);

  return renderTemplate("home-intro", (root) => {
    replaceContent(root, "workspace-tabs", tabs);
  });
}

// 提交问题、预览并确认修改
// 助手根据已保存的家庭数据生成草稿，用户确认后才更新记录。
function renderTurn(message, index, revision) {
  const reply = message.reply;
  const stale = reply.revision !== revision;
  const turn = byId("assistant-turn").content.cloneNode(true);
  turn.querySelector(".assistant-question").append(message.question);
  turn.querySelector(".assistant-answer-source").textContent = reply.source;
  turn.querySelector("h3").textContent = reply.title;
  turn.querySelector("article > p").textContent = reply.summary;

  for (const fact of reply.facts) {
    const group = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = fact.label;
    value.textContent = fact.value;
    group.append(label, value);
    turn.querySelector("dl").append(group);
  }

  if (reply.reasons.length === 0) turn.querySelector("details").remove();
  for (const reason of reply.reasons) {
    const item = document.createElement("li");
    item.textContent = reason;
    turn.querySelector("ul").append(item);
  }

  if (!stale) turn.querySelector(".notice").remove();
  reply.actions.forEach((action, actionIndex) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = action.label;
    button.dataset.assistantAction = index + ":" + actionIndex;
    button.disabled = stale;
    button.toggleAttribute("data-unavailable", stale);
    turn.querySelector(".actions").append(button);
  });
  return turn.firstElementChild;
}

export function installAssistant(app) {
  let messages = [];
  let budgetDraft = null;
  let setupDraft = null;

  function renderMessages() {
    const container = byId("assistantMessages");
    if (!container) return;
    byId("assistantThread").hidden = messages.length === 0;
    const revision = app.getState().revision;
    container.replaceChildren();
    messages.forEach((message, index) => {
      container.append(renderTurn(message, index, revision));
    });
    const full = byId("assistantFullMessages");
    full.replaceChildren(...Array.from(container.children, (turn) => turn.cloneNode(true)));
  }

  function ask(question) {
    if (!app.canSave() || !byId("assistantMessages")) return;
    const value = question.trim();
    if (!value || value.length > 500) return;
    try {
      const reply = assistantReply(app.getState(), value);
      messages = [...messages, { question: value, reply }].slice(-6);
      byId("assistantQuestion").value = "";
      renderMessages();
      const log = byId("assistantMessages");
      log.scrollTop = log.scrollHeight;
      byId("assistantStatus").textContent = "Your suggestion is ready to review.";
    } catch (cause) {
      byId("assistantStatus").textContent =
        cause.message || "The preview could not be prepared. Please try again.";
    }
  }

  function openBudget(action, revision) {
    const current = app.getState();
    if (
      !Number.isInteger(action.budget) ||
      action.budget < 0 ||
      action.budget > 20000 ||
      action.mode !== "lowest-cost"
    )
      throw new Error("Ask again with a budget between £0 and £200.");
    const next = structuredClone(current);
    next.prefs.budget = action.budget;
    next.prefs.mode = action.mode;
    const beforePlan = currentPlan(current);
    const afterPlan = currentPlan(next);
    const before = totals(beforePlan);
    const after = totals(afterPlan);
    const unmet = (plan) =>
      plan.filter((item) => item.forecast.need > 0 && item.choice.coverage < 1).length;
    budgetDraft = { budget: action.budget, mode: action.mode, revision };
    const rows = [
      ["Planning allowance", money(current.prefs.budget), money(next.prefs.budget)],
      ["Available after monthly cap", money(availableBudget(current)), money(availableBudget(next))],
      ["Priority", current.prefs.mode.replaceAll("-", " "), "Lowest cost"],
      ["Basket cost", money(before.cost), money(after.cost)],
      ["Demand coverage", Math.round(before.coverage * 100) + "%", Math.round(after.coverage * 100) + "%"],
      ["Unmet essentials", unmet(beforePlan), unmet(afterPlan)],
    ];
    const preview = byId("assistantBudgetPreview");
    preview.replaceChildren(byId("budget-table").content.cloneNode(true));
    const table = preview.querySelector("tbody");
    for (const [label, oldValue, newValue] of rows) {
      const row = table.insertRow();
      const title = document.createElement("th");
      title.textContent = label;
      row.append(title);
      row.insertCell().textContent = oldValue;
      row.insertCell().textContent = newValue;
    }
    app.openDialog("assistantBudgetDialog");
  }

  function openSetup(action, revision) {
    if (typeof action.shoppingDate !== "string" || !Number.isInteger(action.budget))
      throw new Error("Ask again to prepare a new shop setup.");
    setupDraft = { revision };
    byId("assistantSetupForm").reset();
    app.setFormValues("assistantSetupForm", {
      shoppingDate: action.shoppingDate,
      budget: (action.budget / 100).toFixed(2),
      note: action.note || "",
    });
    app.openDialog("assistantSetupDialog");
  }

  async function saveSetup(form) {
    if (!setupDraft || setupDraft.revision !== app.getState().revision)
      throw new Error("Your saved plan changed. Close this draft and ask again.");
    const next = startShop(app.getState(), new FormData(form));
    const saved = await app.persist(
      next,
      "Your reviewed shop setup is saved. Check the highlighted stock amounts next.",
      "assistantSetupForm",
    );
    if (saved) {
      setupDraft = null;
      app.showTask();
    }
  }

  function followAction(action, revision) {
    if (!app.canSave()) return;
    if (revision !== app.getState().revision)
      throw new Error("Your saved plan changed. Ask again before using this draft.");
    if (action.kind === "setup") return openSetup(action, revision);
    if (action.kind === "budget") return openBudget(action, revision);
    if (action.kind === "task") return app.openTask(action.taskId);
    if (action.kind === "routine") {
      app.go("settings");
      if (!byId("adjustmentForm")) return;
      app.setFormValues("adjustmentForm", action.routine);
      app.markDirty();
      byId("routineDraft").hidden = false;
      byId("routineDraft").textContent =
        "Draft from your assistant preview. Check the dates and multiplier, then choose Add scenario to save.";
      return;
    }
    if (action.kind === "go") {
      if (action.page === "shopping" && byId("workspaceTask")) app.showTask();
      else app.go(action.page);
    }
  }

  document.addEventListener("submit", (event) => {
    if (!(event.target instanceof HTMLFormElement)) return;
    const id = event.target.getAttribute("id");
    if (!["assistantForm", "assistantBudgetForm", "assistantSetupForm"].includes(id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    if (id === "assistantForm") {
      ask(String(new FormData(event.target).get("question") || ""));
      return;
    }
    if (id === "assistantSetupForm") {
      void saveSetup(event.target).catch((cause) =>
        app.notify(cause.message || "Please check the setup draft.", true),
      );
      return;
    }
    if (!budgetDraft || budgetDraft.revision !== app.getState().revision) {
      app.notify("Your saved plan changed. Close this draft and ask again.", true);
      return;
    }
    const next = structuredClone(app.getState());
    next.prefs.budget = budgetDraft.budget;
    next.prefs.mode = budgetDraft.mode;
    void app
      .persist(next, "Reviewed budget and priority saved. Ask again to see the updated plan.")
      .then((saved) => {
        if (saved) {
          budgetDraft = null;
          app.showTask();
        }
      });
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (
      !("assistantPrompt" in button.dataset) &&
      !("assistantAction" in button.dataset) &&
      !button.hasAttribute("data-assistant-receipt") &&
      ![
        "assistantClear",
        "assistantBudgetCancel",
        "assistantExpand",
        "assistantConversationClose",
      ].includes(button.id)
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (button.id === "assistantExpand") {
      const viewer = byId("assistantConversationDialog");
      if (!viewer.open) viewer.showModal();
      return;
    }
    if (button.id === "assistantConversationClose") {
      byId("assistantConversationDialog").close();
      return;
    }
    if (!app.canSave()) return;
    try {
      if (button.dataset.assistantPrompt) {
        ask(button.dataset.assistantPrompt);
      } else if (button.dataset.assistantAction) {
        const [index, actionIndex] = button.dataset.assistantAction.split(":").map(Number);
        const reply = messages[index]?.reply;
        if (reply?.actions[actionIndex]) {
          if (button.closest("#assistantConversationDialog")) byId("assistantConversationDialog").close();
          followAction(reply.actions[actionIndex], reply.revision);
        }
      } else if (button.id === "assistantBudgetCancel") {
        budgetDraft = null;
        byId("assistantBudgetDialog").close();
      } else if (button.id === "assistantClear") {
        messages = [];
        byId("assistantQuestion").value = "";
        byId("assistantStatus").textContent = "Conversation cleared from this session.";
        renderMessages();
      } else {
        app.openReceipt();
      }
    } catch (cause) {
      app.notify(cause.message || "Please ask again with more detail.", true);
    }
  });
  return {
    render: renderMessages,
    hasDraft: () => Boolean(byId("assistantQuestion")?.value.trim()),
  };
}
