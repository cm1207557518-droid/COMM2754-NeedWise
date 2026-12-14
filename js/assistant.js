import { money, todayISO, totals, addDays } from "./engine.js";
import { availableBudget, currentPlan, nextShoppingDate } from "./household.js";
import { weeklyDecisions, missionSummary, budgetInPence, startShop } from "./planning.js";
import { parseRoutineSentence } from "./capture.js";
import { byId, renderTemplate, replaceContent, replaceText, workspaceTabs, view } from "./ui.js";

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

function reply(state, details) {
  return { revision: state.revision, facts: [], reasons: [], actions: [], ...details };
}

function help(state, message) {
  return reply(state, {
    title: "Choose a household planning question",
    summary: message || "Ask about your shopping list, budget, travel or visitors.",
    reasons: [
      "Help me set up a shop with £10.",
      "What should I buy this week?",
      "Can I spend less?",
      "We will be away for 7 days next week.",
    ],
    actions: [{ label: "Review household preferences", kind: "go", page: "settings" }],
  });
}

// Keep a draft separate from the saved household until the user confirms.
function withBudget(state, budget, mode = state.prefs.mode) {
  return { ...state, prefs: { ...state.prefs, budget, mode } };
}

function setupReply(state, asOf, budget) {
  if (state.mission && state.mission.stage !== "completed") {
    return reply(state, {
      title: "Continue the shop you already started",
      summary: "Finish your current shop before starting another one.",
      actions: [{ label: "Continue this shop", kind: "go", page: "shopping" }],
    });
  }
  const shoppingDate = nextShoppingDate(state, asOf);
  const available = availableBudget(withBudget(state, budget), asOf);
  return reply(state, {
    title: "Review your shop setup",
    summary: "Check the date and budget before starting this shop.",
    facts: [
      { label: "Suggested shopping date", value: shoppingDate },
      { label: "Shopping allowance", value: money(budget) },
      { label: "Available after monthly limit", value: money(available) },
      { label: "Saved essentials to check", value: state.categories.length },
    ],
    reasons: [
      "The date comes from your household settings. You can edit it before saving.",
      "Starting a shop lets you check stock. It does not record any purchases.",
    ],
    actions: [{ label: "Review setup draft", kind: "setup", shoppingDate, budget }],
  });
}

function namedCategory(state, question) {
  const lower = question.toLowerCase();
  const words = lower.split(/[^a-z0-9_-]+/);
  return state.categories.find(
    (category) =>
      lower.includes(category.name.toLowerCase()) ||
      words.includes(category.id.toLowerCase()) ||
      categoryWords[category.id]?.test(question),
  );
}

function weeklyItems(weekly) {
  return [...weekly.urgent, ...weekly.upcoming, ...weekly.enough];
}

function whyReply(state, categoryId, asOf) {
  const weekly = weeklyDecisions(state, asOf);
  const item = weeklyItems(weekly).find((entry) => entry.category.id === categoryId);
  if (!item) return help(state, "This essential is no longer in your cupboard.");
  const { category, forecast, choice, task } = item;
  const actions = [];
  if (task && task.status !== "completed") {
    const label = task.status === "cancelled" ? "Review skipped item" : "Preview this purchase";
    actions.push({ label, kind: "task", taskId: task.id });
  }
  actions.push({ label: "Check actual stock", kind: "go", page: "inventory" });

  return reply(state, {
    title: `${category.name}: stock and refill`,
    summary: item.reason,
    facts: [
      { label: "Estimated remaining", value: `${amount(forecast.estimatedStock)} ${category.unit}` },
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
    reasons: [
      choice.reason,
      "Remaining stock is estimated from your last count and expected usage. Check it before buying.",
    ].filter(Boolean),
    actions,
  });
}

function weeklyReply(state, asOf) {
  if (!state.categories.length) {
    return reply(state, {
      title: "Start with your cupboard",
      summary: "Add a few essentials and their current amounts before asking for a weekly list.",
      actions: [{ label: "Add an essential", kind: "go", page: "inventory" }],
    });
  }
  const { urgent, upcoming, enough, summary } = weeklyDecisions(state, asOf);
  const names = (items) => items.map((item) => item.category.name).join(", ");
  const reasons = [];
  if (upcoming.length) reasons.push(`Can wait: ${names(upcoming)}.`);
  if (enough.length) reasons.push(`Already enough: ${names(enough)}.`);
  if (summary.unmetCount) {
    reasons.push(`Unmet needs: ${summary.unmetCount}. Check your budget, choices or exclusions.`);
  }
  reasons.push("Stock and refill dates are estimates. Check actual stock before buying.");
  return reply(state, {
    title: "Your next shop",
    summary: urgent.length ? `Check before shopping: ${names(urgent)}.` : "No refills due this trip.",
    facts: [
      { label: "Next shopping date", value: summary.nextShoppingDate },
      { label: "Suggested spend by that date", value: money(summary.thisShopCost) },
      { label: "Available planning budget", value: money(summary.budget) },
      { label: `${state.prefs.horizon}-day demand coverage`, value: percent(summary.coverage) },
    ],
    reasons,
    actions: [
      { label: "View the next step", kind: "go", page: "shopping" },
      { label: "See refill dates", kind: "go", page: "calendar" },
    ],
  });
}

// Accept one clear GBP amount. Never turn a bad amount into the saved budget.
function readBudget(text, fallback) {
  if (/[$€¥]|USD|EUR|CNY|RMB|dollars?|euros?|yuan|人民币|美元|欧元|\d\s*元/i.test(text)) {
    return null;
  }
  const currencies = text.match(/£|GBP|pounds?\b|英镑/gi) || [];
  if (!currencies.length) return /\d/.test(text) ? null : fallback;
  const amounts = text.match(/\d+(?:\.\d+)?/g) || [];
  if (currencies.length !== 1 || amounts.length !== 1) return null;
  if (/[-−+]\s*(?:£|GBP|英镑|\d)/i.test(text)) return null;

  // £10, GBP 10, 10 pounds and 10 英镑 use the same validation as the shop form.
  const match =
    text.match(/(?:£|GBP|英镑)\s*(\d+(?:\.\d+)?)(?![a-z\d]|[.,]\d)/i) ||
    text.match(/(?:^|[^\da-z.,])(\d+(?:\.\d+)?)\s*(?:GBP\b|pounds?\b|英镑)/i);
  if (!match || !/^\d+(\.\d{1,2})?$/.test(match[1])) return null;
  return budgetInPence(Number(match[1]));
}

function budgetSummary(state, asOf) {
  const plan = currentPlan(state, asOf);
  const unmet = plan.filter((line) => line.forecast.need > 0 && line.choice.coverage < 1);
  return { ...totals(plan), available: availableBudget(state, asOf), unmet };
}

function budgetReply(state, asOf, budget) {
  const before = budgetSummary(state, asOf);
  const after = budgetSummary(withBudget(state, budget, "lowest-cost"), asOf);
  const missing = after.unmet.map((line) => line.forecast.category.name);
  // The chat and the confirmation table show the same comparison.
  const comparison = [
    ["Planning allowance", money(state.prefs.budget), money(budget)],
    ["Available after monthly cap", money(before.available), money(after.available)],
    ["Basket cost", money(before.cost), money(after.cost)],
    ["Demand coverage", percent(before.coverage), percent(after.coverage)],
  ];
  const rows = [
    ...comparison,
    ["Priority", state.prefs.mode.replaceAll("-", " "), "Lowest cost"],
    ["Unmet essentials", before.unmet.length, after.unmet.length],
  ];
  return reply(state, {
    title: "Compare a lower-cost plan",
    summary: `Try a ${money(budget)} allowance with Lowest cost priority. Nothing has been saved.`,
    facts: comparison.map(([label, current, proposed]) => ({
      label,
      value: `${current} → ${proposed}`,
    })),
    reasons: [
      `Your monthly limit stays ${money(state.prefs.monthlyBudget ?? state.prefs.budget)}. Recorded purchases still count towards it.`,
      "Urgent needs and coverage come before price. Your exclusions and manual choices still apply.",
      missing.length
        ? `Not fully covered: ${missing.join(", ")}.`
        : "This plan covers all forecast needs.",
    ],
    actions: [{ label: "Preview budget changes", kind: "budget", budget, rows }],
  });
}

function routineReply(state, question, asOf) {
  try {
    const { label, start, end, multiplier, reason } = parseRoutineSentence(question, asOf);
    return reply(state, {
      title: "Review a routine draft",
      summary: "Check the dates and household usage in Preferences before saving.",
      facts: [
        { label: "Dates", value: `${start} to ${end}` },
        { label: "Proposed household usage", value: `${multiplier}× normal` },
      ],
      reasons: [reason],
      actions: [
        {
          label: "Review routine in Preferences",
          kind: "routine",
          routine: { label, start, end, multiplier },
        },
      ],
    });
  } catch (error) {
    return reply(state, {
      title: "A little more detail is needed",
      summary: error.message,
      actions: [{ label: "Fill routine dates manually", kind: "go", page: "settings" }],
    });
  }
}

function assistantReply(state, question, asOf = todayISO()) {
  const text = question.normalize("NFKC").trim();
  const setup =
    /(?:set\s*up|start|plan).{0,20}(?:shop|trip)|(?:配置|设置|开始|安排|规划).{0,12}(?:采买|采购|购物)/i.test(
      text,
    );
  if (
    !setup &&
    /\b(?:travel|away|holiday|vacation|guests?|visitors?)\b|出差|出门|旅行|旅游|不在家|来客|客人|访客|朋友.*来/i.test(
      text,
    )
  ) {
    return routineReply(state, text, asOf);
  }
  const asksBudget =
    /budget|cheaper|spend less|lower.?cost|reduce.{0,10}(?:cost|spend)|预算|省钱|便宜|少花|英镑|£|GBP|pounds?\b/i.test(
      text,
    );
  if (setup || asksBudget) {
    const fallback = setup ? state.prefs.budget : availableBudget(state, asOf);
    const budget = readBudget(text, fallback);
    if (budget === null) {
      return help(
        state,
        "Enter one GBP amount from £0 to £200, with at most two decimal places, such as £10.50.",
      );
    }
    if (setup) return setupReply(state, asOf, budget);
    return budgetReply(state, asOf, budget);
  }
  const category = namedCategory(state, text);
  if (category) return whyReply(state, category.id, asOf);
  if (
    /this week|next shop|what.{0,20}(?:buy|refill)|shopping list|weekly|这周|本周|买什么|要买|补什么|采购清单|购物清单/i.test(
      text,
    )
  ) {
    return weeklyReply(state, asOf);
  }
  return help(state);
}

function shopStatus(summary) {
  if (summary.stage === "idle") {
    return "No shop started yet. Choose a shopping date and budget to begin.";
  }

  // A stock edit can reopen checks on a saved list.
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

function manualSetup(state, stock) {
  const summary = missionSummary(state);
  const note = summary.mission?.note;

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
  const stock = weeklyDecisions(state);
  const assistantSupport = renderTemplate("assistant-support", (root) => {
    const question = view(root, "stock-question");
    const items = weeklyItems(stock);
    const purchase = items.find(
      (item) =>
        item.group !== "enough" && !item.needsEstimate && item.choice.product && item.choice.count > 0,
    );
    const item = purchase || items[0];
    if (item) {
      const name = item.category.name;
      question.textContent = purchase ? `Why buy ${name}?` : `Check stock: ${name}`;
      question.dataset.assistantPrompt = question.textContent;
      // Custom names can contain words like "budget". Use the exact item ID.
      question.dataset.categoryId = item.category.id;
    } else {
      question.remove();
    }

    const date = root.querySelector('[name="shoppingDate"]');
    date.min = todayISO();
    date.max = addDays(date.min, 90);
  });
  const assistant = renderTemplate("home-assistant", (root) => {
    root.querySelector("#workspaceAssistant").innerHTML = assistantSupport;
  });
  const tabs = workspaceTabs("home", [
    { id: "assistant", label: "Shopping assistant", content: assistant },
    { id: "manual", label: "Setup & progress", content: manualSetup(state, stock) },
  ]);

  return renderTemplate("home-intro", (root) => {
    replaceContent(root, "workspace-tabs", tabs);
  });
}

// Old replies stay visible, but they cannot overwrite a newer plan.
function renderTurn(message, index, revision) {
  const reply = message.reply;
  const stale = reply.revision !== revision;
  const turn = byId("assistant-turn").content.cloneNode(true);
  turn.querySelector(".assistant-question").append(message.question);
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

  function ask(question, categoryId) {
    if (!app.canSave() || !byId("assistantMessages")) return;
    const value = question.trim();
    if (!value || value.length > 500) return;
    try {
      const state = app.getState();
      const reply = categoryId ? whyReply(state, categoryId, todayISO()) : assistantReply(state, value);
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
    budgetDraft = { budget: action.budget, revision };
    const preview = byId("assistantBudgetPreview");
    preview.replaceChildren(byId("budget-table").content.cloneNode(true));
    const table = preview.querySelector("tbody");
    for (const [label, oldValue, newValue] of action.rows) {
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
    setupDraft = { revision };
    byId("assistantSetupForm").reset();
    app.setFormValues("assistantSetupForm", {
      shoppingDate: action.shoppingDate,
      budget: (action.budget / 100).toFixed(2),
      note: "",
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
    const next = withBudget(app.getState(), budgetDraft.budget, "lowest-cost");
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
        ask(button.dataset.assistantPrompt, button.dataset.categoryId);
      } else if (button.dataset.assistantAction) {
        const [index, actionIndex] = button.dataset.assistantAction.split(":").map(Number);
        const reply = messages[index]?.reply;
        if (reply?.actions[actionIndex]) {
          if (button.closest("#assistantConversationDialog"))
            byId("assistantConversationDialog").close();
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
