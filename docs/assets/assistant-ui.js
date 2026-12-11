import {
  replaceContent,
  renderTemplate,
  setAttributes,
  replaceText,
} from "./dom.js?v=0.4.38";
import { assistantReply } from "./assistant.js?v=0.4.38";
import { availableBudget, currentPlan } from "./household.js?v=0.4.38";
import { addDays, isISODate, money, todayISO, totals } from "./engine.js?v=0.4.38";
import { startMission } from "./mission.js?v=0.4.38";

// This is a front-end preview, not a language-model client. Only reviewed
// draft actions can reach the existing revision-checked save function.
export function installAssistant(app) {
  let messages = [];
  let budgetDraft = null;
  let setupDraft = null;
  const get = (id) => document.getElementById(id);

  function renderMessages() {
    const container = get("assistantMessages");
    if (!container) return;
    get("assistantThread").hidden = messages.length === 0;
    const history = messages.length
      ? messages
          .map((message, index) => {
            const reply = message.reply;
            const stale = reply.revision !== app.getState().revision;
            return renderTemplate(
              "assistant-ui-messages-assistant-turn",
              (root) => {
                replaceText(root, '[data-view="question"]', message.question);
                replaceText(root, '[data-view="source"]', reply.source);
                replaceText(root, '[data-view="title"]', reply.title);
                replaceText(root, '[data-view="summary"]', reply.summary);
                replaceContent(
                  root,
                  '[data-view="assistant-reply-facts"]',
                  reply.facts
                    .map((fact) =>
                      renderTemplate("assistant-ui-messages-div", (root) => {
                        replaceText(root, '[data-view="label"]', fact.label);
                        replaceText(root, '[data-view="value"]', fact.value);
                      }),
                    )
                    .join(""),
                );
                replaceContent(
                  root,
                  '[data-view="assistant-answer"]',
                  reply.reasons.length
                    ? renderTemplate(
                        "assistant-ui-messages-assistant-reasons",
                        (root) => {
                          replaceContent(
                            root,
                            '[data-view="ul"]',
                            reply.reasons
                              .map((reason) =>
                                renderTemplate(
                                  "assistant-ui-messages-li",
                                  (root) => {
                                    replaceText(
                                      root,
                                      '[data-view="li"]',
                                      reason,
                                    );
                                  },
                                ),
                              )
                              .join(""),
                          );
                        },
                      )
                    : "",
                );
                replaceContent(
                  root,
                  '[data-view="assistant-answer-2"]',
                  stale ? renderTemplate("assistant-ui-messages-notice") : "",
                );
                replaceContent(
                  root,
                  '[data-view="actions"]',
                  reply.actions
                    .map((action, actionIndex) =>
                      renderTemplate(
                        "assistant-ui-messages-secondary",
                        (root) => {
                          root
                            .querySelector('[data-view="secondary"]')
                            .setAttribute(
                              "data-assistant-action",
                              index + ":" + actionIndex,
                            );
                          setAttributes(
                            root,
                            '[data-view="secondary"]',
                            stale
                              ? { disabled: "", "data-unavailable": "" }
                              : {},
                          );
                          replaceText(
                            root,
                            '[data-view="label"]',
                            action.label,
                          );
                        },
                      ),
                    )
                    .join(""),
                );
              },
            );
          })
          .join("")
      : "";
    container.innerHTML = history;
    get("assistantFullMessages").innerHTML = history;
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
        "Your suggestion is ready to review.";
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
    get("assistantBudgetPreview").innerHTML = renderTemplate(
      "assistant-ui-open-budget-table",
      (root) => {
        replaceText(root, '[data-view="td"]', money(current.prefs.budget));
        replaceText(root, '[data-view="td-2"]', money(next.prefs.budget));
        replaceText(
          root,
          '[data-view="td-3"]',
          money(availableBudget(current)),
        );
        replaceText(root, '[data-view="td-4"]', money(availableBudget(next)));
        replaceText(
          root,
          '[data-view="td-5"]',
          current.prefs.mode.replaceAll("-", " "),
        );
        replaceText(root, '[data-view="td-6"]', money(before.cost));
        replaceText(root, '[data-view="td-7"]', money(after.cost));
        replaceText(
          root,
          '[data-view="td-8"]',
          Math.round(before.coverage * 100),
        );
        replaceText(
          root,
          '[data-view="td-9"]',
          Math.round(after.coverage * 100),
        );
        replaceText(root, '[data-view="td-10"]', unmet(beforePlan));
        replaceText(root, '[data-view="td-11"]', unmet(afterPlan));
      },
    );
    app.openDialog("assistantBudgetDialog");
  }

  function openSetup(action, revision) {
    if (
      typeof action.shoppingDate !== "string" ||
      !Number.isInteger(action.budget)
    )
      throw new Error("Ask again to prepare a new shop setup.");
    setupDraft = { revision };
    get("assistantSetupForm").reset();
    app.setFormValues("assistantSetupForm", {
      shoppingDate: action.shoppingDate,
      budget: (action.budget / 100).toFixed(2),
      note: action.note || "",
    });
    app.openDialog("assistantSetupDialog");
  }

  async function saveSetup(form) {
    if (!setupDraft || setupDraft.revision !== app.getState().revision)
      throw new Error(
        "Your saved plan changed. Close this draft and ask again.",
      );
    const data = new FormData(form);
    const date = String(data.get("shoppingDate") || "");
    const enteredBudget = String(data.get("budget") || "").trim();
    const budget = Number(enteredBudget);
    const note = String(data.get("note") || "");
    if (!isISODate(date) || date < todayISO() || date > addDays(todayISO(), 90))
      throw new Error("Choose a shopping date within the next 90 days.");
    if (
      !enteredBudget ||
      !Number.isFinite(budget) ||
      budget < 0 ||
      budget > 200 ||
      Math.round(budget * 100) / 100 !== budget
    )
      throw new Error(
        "Enter a remaining budget from £0 to £200, with at most two decimal places.",
      );
    if (note.length > 300)
      throw new Error("Keep your shopping note within 300 characters.");
    const next = structuredClone(app.getState());
    next.prefs.nextShoppingDate = date;
    next.prefs.budget = Math.round(budget * 100);
    startMission(next, todayISO(), note);
    const saved = await app.persist(
      next,
      "Your reviewed shop setup is saved. Check the highlighted stock amounts next.",
      false,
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
      throw new Error(
        "Your saved plan changed. Ask again before using this draft.",
      );
    if (action.kind === "setup") return openSetup(action, revision);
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
    if (
      !["assistantForm", "assistantBudgetForm", "assistantSetupForm"].includes(
        id,
      )
    )
      return;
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
      const viewer = get("assistantConversationDialog");
      if (!viewer.open) viewer.showModal();
      return;
    }
    if (button.id === "assistantConversationClose") {
      get("assistantConversationDialog").close();
      return;
    }
    if (!app.canSave()) return;
    try {
      if (button.dataset.assistantPrompt) {
        ask(button.dataset.assistantPrompt);
      } else if (button.dataset.assistantAction) {
        const [index, actionIndex] = button.dataset.assistantAction
          .split(":")
          .map(Number);
        const reply = messages[index]?.reply;
        if (reply?.actions[actionIndex]) {
          if (button.closest("#assistantConversationDialog"))
            get("assistantConversationDialog").close();
          followAction(reply.actions[actionIndex], reply.revision);
        }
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
        app.openReceipt();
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
