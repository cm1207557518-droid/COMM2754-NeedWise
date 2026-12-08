import { assistantReply } from "./assistant.js?v=0.4.1";
import { availableBudget, currentPlan } from "./household.js?v=0.4.1";
import { money, totals } from "./engine.js?v=0.4.1";
import { escapeHtml } from "./ui.js?v=0.4.1";

const prompts = [
  ["What needs buying?", "What should I buy this week?"],
  ["Keep it under £10", "I only have £10 for this shop."],
  ["Why this product?", "Why should I buy laundry detergent?"],
  ["Plan around travel", "下周出差7天"],
];

function renderConversation() {
  return /* HTML */ `<section
    class="panel assistant-chat"
    aria-labelledby="assistantChatTitle"
  >
    <div class="assistant-chat-head">
      <div>
        <span class="pill">Local demo</span>
        <h2 id="assistantChatTitle">How can I help with this shop?</h2>
      </div>
      <button class="text-button" id="assistantClear" type="button">
        Clear
      </button>
    </div>
    <p class="assistant-mode-note">
      Chat model not connected. This demo uses your saved household and planning
      rules.
    </p>
    <form id="assistantForm">
      <label for="assistantQuestion"
        >Tell me what you need
        <span class="field-hint">中文 or English</span></label
      >
      <textarea
        id="assistantQuestion"
        name="question"
        rows="2"
        maxlength="500"
        required
        placeholder="例如：这周需要买什么？预算只有10英镑。"
      ></textarea>
      <div class="assistant-composer-foot">
        <span class="field-hint">Review a suggestion before saving.</span
        ><button class="primary" type="submit" id="assistantSend">
          Ask assistant
        </button>
      </div>
    </form>
    <div class="assistant-prompts" aria-label="Suggested questions">
      ${prompts
        .map(
          ([label, question]) =>
            `<button type="button" class="secondary" data-assistant-prompt="${escapeHtml(question)}">${label}</button>`,
        )
        .join("")}
    </div>
    <p id="assistantStatus" class="field-hint" role="status"></p>
    <div
      id="assistantMessages"
      class="assistant-messages"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
    ></div>
    <p class="assistant-ocr-note field-hint">
      Receipt photo OCR still uses a real local model.
    </p>
  </section>`;
}

function renderBudgetDialog() {
  return /* HTML */ `<dialog
    id="assistantBudgetDialog"
    aria-labelledby="assistantBudgetTitle"
  >
    <form id="assistantBudgetForm">
      <h2 id="assistantBudgetTitle">Review this budget draft</h2>
      <p>
        Compare the proposal with your saved plan. Stock and purchase records
        stay the same.
      </p>
      <div id="assistantBudgetPreview" class="decision-preview"></div>
      <p class="field-hint">
        Manual choices and firm exclusions still apply. A lower budget can leave
        some needs uncovered. The monthly limit is retained.
      </p>
      <div class="actions">
        <button class="primary" type="submit">Save budget &amp; priority</button
        ><button class="secondary" id="assistantBudgetCancel" type="button">
          Cancel
        </button>
      </div>
    </form>
  </dialog>`;
}

// Conversation and the current task are shown together in the home workspace.
export function renderAssistantSupport() {
  return `<div class="assistant-support assistant-workspace">${renderConversation()}</div>${renderBudgetDialog()}`;
}

function welcome() {
  return `<div class="assistant-welcome"><h3>Start with a question, or use the shopping form.</h3><p>I can explain what needs buying, compare a budget, or help with a change in routine.</p></div>`;
}

// This is a front-end preview, not a language-model client. Only reviewed
// draft actions can reach the existing revision-checked save function.
export function installAssistant(app) {
  let messages = [];
  let budgetDraft = null;
  const get = (id) => document.getElementById(id);

  function renderMessages() {
    const container = get("assistantMessages");
    if (!container) return;
    container.innerHTML = messages.length
      ? messages
          .map((message, index) => {
            const reply = message.reply;
            const stale = reply.revision !== app.getState().revision;
            return `<section class="assistant-turn"><p class="assistant-question"><span>You</span>${escapeHtml(message.question)}</p><article class="assistant-answer"><div class="assistant-answer-source">${escapeHtml(reply.source)}</div><h3>${escapeHtml(reply.title)}</h3><p>${escapeHtml(reply.summary)}</p>
        <dl class="assistant-reply-facts">${reply.facts.map((fact) => `<div><dt>${escapeHtml(fact.label)}</dt><dd>${escapeHtml(fact.value)}</dd></div>`).join("")}</dl>
        ${reply.reasons.length ? `<details class="assistant-reasons"><summary>Why this suggestion?</summary><ul>${reply.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul></details>` : ""}
        ${stale ? '<p class="notice">Your saved plan has changed since this reply. Ask again for an up-to-date draft.</p>' : ""}
        <div class="actions">${reply.actions.map((action, actionIndex) => `<button type="button" class="secondary" data-assistant-action="${index}:${actionIndex}" ${stale ? "disabled data-unavailable" : ""}>${escapeHtml(action.label)}</button>`).join("")}</div>
      </article></section>`;
          })
          .join("")
      : welcome();
  }

  function ask(question) {
    if (!app.canSave() || !get("assistantMessages")) return;
    const value = question.trim();
    if (!value || value.length > 500) return;
    try {
      const reply = assistantReply(app.getState(), value);
      messages = [...messages, { question: value, reply }].slice(-6);
      get("assistantQuestion").value = "";
      renderMessages();
      const log = get("assistantMessages");
      log.scrollTop = log.scrollHeight;
      get("assistantStatus").textContent =
        "Local preview ready. No household records have changed.";
    } catch (cause) {
      get("assistantStatus").textContent =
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
      plan.filter((item) => item.forecast.need > 0 && item.choice.coverage < 1)
        .length;
    budgetDraft = { budget: action.budget, mode: action.mode, revision };
    get("assistantBudgetPreview").innerHTML =
      `<table><thead><tr><th>Result</th><th>Current</th><th>Draft</th></tr></thead><tbody><tr><th>Planning allowance</th><td>${money(current.prefs.budget)}</td><td>${money(next.prefs.budget)}</td></tr><tr><th>Available after monthly cap</th><td>${money(availableBudget(current))}</td><td>${money(availableBudget(next))}</td></tr><tr><th>Priority</th><td>${escapeHtml(current.prefs.mode.replaceAll("-", " "))}</td><td>Lowest cost</td></tr><tr><th>Basket cost</th><td>${money(before.cost)}</td><td>${money(after.cost)}</td></tr><tr><th>Demand coverage</th><td>${Math.round(before.coverage * 100)}%</td><td>${Math.round(after.coverage * 100)}%</td></tr><tr><th>Unmet essentials</th><td>${unmet(beforePlan)}</td><td>${unmet(afterPlan)}</td></tr></tbody></table>`;
    app.openDialog("assistantBudgetDialog");
  }

  function followAction(action, revision) {
    if (!app.canSave()) return;
    if (revision !== app.getState().revision)
      throw new Error(
        "Your saved plan changed. Ask again before using this draft.",
      );
    if (action.kind === "budget") return openBudget(action, revision);
    if (action.kind === "task") return app.openTask(action.taskId);
    if (action.kind === "routine") {
      app.go("settings");
      if (!get("adjustmentForm")) return;
      app.setFormValues("adjustmentForm", action.routine);
      app.markDirty();
      get("routineDraft").hidden = false;
      get("routineDraft").textContent =
        "Draft from your assistant preview. Check the dates and multiplier, then choose Add scenario to save.";
      return;
    }
    if (action.kind === "go") {
      if (action.page === "shopping" && get("workspaceTask")) app.showTask();
      else app.go(action.page);
    }
  }

  document.addEventListener("submit", (event) => {
    if (!(event.target instanceof HTMLFormElement)) return;
    const id = event.target.getAttribute("id");
    if (!["assistantForm", "assistantBudgetForm"].includes(id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    if (id === "assistantForm") {
      ask(String(new FormData(event.target).get("question") || ""));
      return;
    }
    if (!budgetDraft || budgetDraft.revision !== app.getState().revision) {
      app.notify(
        "Your saved plan changed. Close this draft and ask again.",
        true,
      );
      return;
    }
    const next = structuredClone(app.getState());
    next.prefs.budget = budgetDraft.budget;
    next.prefs.mode = budgetDraft.mode;
    void app
      .persist(
        next,
        "Reviewed budget and priority saved. Ask again to see the updated plan.",
      )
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
      !["assistantClear", "assistantBudgetCancel"].includes(button.id)
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (button.dataset.assistantPrompt) {
        ask(button.dataset.assistantPrompt);
      } else if (button.dataset.assistantAction) {
        const [index, actionIndex] = button.dataset.assistantAction
          .split(":")
          .map(Number);
        const reply = messages[index]?.reply;
        if (reply?.actions[actionIndex])
          followAction(reply.actions[actionIndex], reply.revision);
      } else if (button.id === "assistantBudgetCancel") {
        budgetDraft = null;
        get("assistantBudgetDialog").close();
      } else if (button.id === "assistantClear") {
        messages = [];
        get("assistantQuestion").value = "";
        get("assistantStatus").textContent =
          "Conversation cleared from this session.";
        renderMessages();
      } else {
        app.go("lookup");
        if (get("receiptCapture")) get("receiptCapture").open = true;
      }
    } catch (cause) {
      app.notify(cause.message || "Please ask again with more detail.", true);
    }
  });
  return {
    render: renderMessages,
    hasDraft: () => Boolean(get("assistantQuestion")?.value.trim()),
  };
}
