import { assistantReply } from "./assistant.js?v=0.3.1";
import { availableBudget, currentPlan } from "./household.js?v=0.3.1";
import { money, totals } from "./engine.js?v=0.3.1";
import { escapeHtml, pageHeading } from "./ui.js?v=0.3.1";

const prompts = [
  ["Plan my week", "What should I buy this week?"],
  ["Try a £10 budget", "I only have £10 for this shop."],
  ["Explain a suggestion", "Why should I buy laundry detergent?"],
  ["Plan around travel", "下周出差7天"],
];

export function renderAssistantPage(state) {
  const summary = totals(currentPlan(state));
  return /* HTML */ `${pageHeading(
      "AI ASSISTANT · INTERACTIVE PREVIEW",
      "A little help with the next decision.",
      "Ask about your cupboard, try a smaller budget, or plan around a change in routine.",
    )}
    <div class="assistant-layout">
      <section
        class="panel assistant-chat"
        aria-labelledby="assistantChatTitle"
      >
        <div class="assistant-chat-head">
          <div>
            <span class="pill">Local preview</span>
            <h2 id="assistantChatTitle">Let’s work through your shop.</h2>
          </div>
          <button class="text-button" id="assistantClear" type="button">
            Clear conversation
          </button>
        </div>
        <p class="assistant-mode-note">
          Chat model not connected. This preview uses your saved household and
          planning rules; it does not send your questions to an AI service.
        </p>
        <div
          id="assistantMessages"
          class="assistant-messages"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        ></div>
        <div class="assistant-prompts" aria-label="Suggested questions">
          ${prompts
            .map(
              ([label, question]) =>
                `<button type="button" class="secondary" data-assistant-prompt="${escapeHtml(question)}">${label}</button>`,
            )
            .join("")}
        </div>
        <form id="assistantForm">
          <label for="assistantQuestion"
            >Your question
            <span class="field-hint">中文 or English</span></label
          >
          <textarea
            id="assistantQuestion"
            name="question"
            rows="3"
            maxlength="500"
            required
            placeholder="例如：预算只有10英镑，这次先买什么？"
          ></textarea>
          <div class="assistant-composer-foot">
            <span class="field-hint"
              >Suggestions stay as drafts until you review and save.</span
            ><button class="primary" type="submit" id="assistantSend">
              Preview an answer
            </button>
          </div>
        </form>
        <p id="assistantStatus" class="field-hint" role="status"></p>
      </section>
      <section
        class="assistant-context"
        aria-label="Context and AI capabilities"
      >
        <div class="panel assistant-context-card">
          <div class="eyebrow">YOUR SAVED HOUSEHOLD</div>
          <h2>A plan with context.</h2>
          <dl class="assistant-context-facts">
            <div>
              <dt>Essentials</dt>
              <dd>${state.categories.length}</dd>
            </div>
            <div>
              <dt>Available to plan</dt>
              <dd>${money(availableBudget(state))}</dd>
            </div>
            <div>
              <dt>Current basket</dt>
              <dd>${money(summary.cost)}</dd>
            </div>
          </dl>
          <p class="field-hint">
            Stock forecasts are estimates. Starting catalogue prices are
            examples; reviewed prices are dated snapshots.
          </p>
        </div>
        <div class="panel assistant-capabilities">
          <div class="eyebrow">WHAT WORKS TODAY</div>
          <h2>From a receipt to a decision.</h2>
          <div>
            <span class="pill">AI model available</span>
            <h3>Read receipt photos</h3>
            <p>
              Local OCR turns a photo into editable text. Check each purchase
              before recording it.
            </p>
            <button class="secondary" type="button" data-assistant-receipt>
              Open receipt reader
            </button>
          </div>
          <div>
            <span class="pill neutral">Local rules</span>
            <h3>Explain &amp; try a plan</h3>
            <p>
              Use current stock, budgets and preferences to explore a draft. No
              language model generates these replies.
            </p>
          </div>
          <details>
            <summary>What a connected chat model would add</summary>
            <p>
              More flexible questions, follow-up conversation and richer
              explanations. The chat service is not connected in this version;
              no API key is requested here.
            </p>
          </details>
        </div>
      </section>
    </div>
    <dialog id="assistantBudgetDialog" aria-labelledby="assistantBudgetTitle">
      <form id="assistantBudgetForm">
        <h2 id="assistantBudgetTitle">Review this budget draft</h2>
        <p>
          Compare the proposal with your saved plan. Stock and purchase records
          stay the same.
        </p>
        <div id="assistantBudgetPreview" class="decision-preview"></div>
        <p class="field-hint">
          Manual choices and firm exclusions still apply. A lower budget can
          leave some needs uncovered. The monthly limit is retained.
        </p>
        <div class="actions">
          <button class="primary" type="submit">
            Save budget &amp; priority</button
          ><button class="secondary" id="assistantBudgetCancel" type="button">
            Cancel
          </button>
        </div>
      </form>
    </dialog>`;
}

function welcome() {
  return `<div class="assistant-welcome"><span class="assistant-symbol" aria-hidden="true">✦</span><h3>Start with one useful question.</h3><p>I can show what belongs in the next shop, explain a recommendation, or prepare a budget or routine draft.</p><p class="field-hint">The preview understands the topics shown below. Unrelated or ambiguous questions need more detail.</p></div>`;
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
        ${reply.reasons.length ? `<ul>${reply.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""}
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
      app.clearDraft();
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
    if (action.kind === "go") app.go(action.page);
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
        if (saved) budgetDraft = null;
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
        app.clearDraft();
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
