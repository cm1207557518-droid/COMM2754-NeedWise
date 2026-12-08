import { addDays, isISODate, todayISO } from "./engine.js?v=0.4.1";
import {
  confirmMissionCheck,
  finishMission,
  prepareMission,
  setMissionUnavailable,
  startMission,
  startMissionShopping,
} from "./mission.js?v=0.4.1";

// The page prepares a draft. app.persist owns the revision-checked save.
export function installMission(app) {
  let selectedPanel = "assistant";

  function syncWorkspace() {
    const assistant = document.getElementById("workspaceAssistant");
    if (!assistant) return;
    const task = document.getElementById("workspaceTask");
    const phone = window.matchMedia("(max-width: 850px)").matches;
    assistant.hidden = phone && selectedPanel !== "assistant";
    task.hidden = phone && selectedPanel !== "task";
    document.querySelectorAll("[data-workspace-tab]").forEach((tab) => {
      const selected = tab.dataset.workspaceTab === selectedPanel;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  function showPanel(name, focus = false) {
    selectedPanel = name;
    syncWorkspace();
    const panel = document.getElementById(
      name === "assistant" ? "workspaceAssistant" : "workspaceTask",
    );
    if (focus && panel) {
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
    }
  }

  async function saveAction(action, categoryId) {
    const next = structuredClone(app.getState());
    let message;
    if (action === "confirm") {
      confirmMissionCheck(next, categoryId);
      message =
        "Stock estimate accepted for this shop. Check the next essential or prepare your list.";
    } else if (action === "prepare") {
      prepareMission(next);
      message =
        "This visit's list is saved. Review the items before you start shopping.";
    } else if (action === "shop") {
      startMissionShopping(next);
      message =
        "Shop started. Record what you actually buy, or mark an item as not bought.";
    } else if (action === "finish-empty") {
      startMissionShopping(next);
      finishMission(next);
      message =
        "Stock check completed. No additional purchase was needed for this list.";
    } else if (action === "finish") {
      finishMission(next);
      message = "Shop completed. Your result and actual purchases are saved.";
    } else if (action === "unavailable") {
      setMissionUnavailable(next, categoryId);
      message = "Marked as not bought. Stock and budget have not changed.";
    } else if (action === "available") {
      setMissionUnavailable(next, categoryId, false);
      message = "Item put back on this shopping list.";
    } else {
      throw new Error("This shopping action is not available.");
    }
    const saved = await app.persist(next, message);
    if (saved) showPanel("task");
    return saved;
  }

  document.addEventListener("submit", async (event) => {
    if (
      !(event.target instanceof HTMLFormElement) ||
      event.target.id !== "missionForm"
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      const data = new FormData(event.target);
      const date = String(data.get("shoppingDate") || "");
      const enteredBudget = String(data.get("budget") || "").trim();
      const budget = Number(enteredBudget);
      const note = String(data.get("note") || "").trim();
      if (
        !isISODate(date) ||
        date < todayISO() ||
        date > addDays(todayISO(), 90)
      ) {
        throw new Error("Choose a shopping date within the next 90 days.");
      }
      if (
        !enteredBudget ||
        !Number.isFinite(budget) ||
        budget < 0 ||
        budget > 200 ||
        Math.round(budget * 100) / 100 !== budget
      ) {
        throw new Error(
          "Enter a remaining budget from £0 to £200, with at most two decimal places.",
        );
      }
      if (note.length > 300)
        throw new Error("Keep your shopping note within 300 characters.");
      const next = structuredClone(app.getState());
      next.prefs.nextShoppingDate = date;
      next.prefs.budget = Math.round(budget * 100);
      startMission(next, todayISO(), note);
      const saved = await app.persist(
        next,
        "This shop is saved. Start with the stock checks that need your attention.",
        false,
        "missionForm",
      );
      if (saved) showPanel("task");
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  document.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (data.workspaceTab) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showPanel(data.workspaceTab, true);
      return;
    }
    if (!Object.keys(data).some((key) => key.startsWith("mission"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (data.missionCheckStock) {
        app.openQuickStock(data.missionCheckStock);
      } else if ("missionChecks" in data) {
        const title = document.getElementById("missionChecksTitle");
        title.focus();
        title.scrollIntoView({ block: "start" });
      } else if (data.missionEdit) {
        app.openTask(data.missionEdit);
      } else if (data.missionConfirm) {
        await saveAction("confirm", data.missionConfirm);
      } else if (data.missionUnavailable) {
        await saveAction("unavailable", data.missionUnavailable);
      } else if (data.missionAvailable) {
        await saveAction("available", data.missionAvailable);
      } else if (data.missionAction) {
        const saved = await saveAction(data.missionAction);
        if (saved && data.missionAction === "shop") app.go("shopping");
      }
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest("[data-workspace-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
      return;
    event.preventDefault();
    const name =
      event.key === "Home"
        ? "assistant"
        : event.key === "End"
          ? "task"
          : tab.dataset.workspaceTab === "assistant"
            ? "task"
            : "assistant";
    showPanel(name);
    document.querySelector(`[data-workspace-tab="${name}"]`).focus();
  });
  window.addEventListener("resize", syncWorkspace);

  return {
    render: syncWorkspace,
    showTask: () => showPanel("task", true),
  };
}
