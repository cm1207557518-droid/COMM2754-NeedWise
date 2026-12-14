import { addDays, isISODate, todayISO } from "../engine.js";
import { modeLabels } from "../views/ui.js";
import {
  confirmMissionCheck,
  finishMission,
  prepareMission,
  setMissionUnavailable,
  startMission,
  startMissionShopping,
} from "../mission.js";

// The page prepares a draft. app.persist owns the revision-checked save.
export function installMission(app) {
  let selection = null;
  let quickStockFocus = null;

  function selectTab(value, focus = false) {
    const tabs = [...document.querySelectorAll('.mission-progress [role="tab"]')];
    const selected = tabs.find((tab) => tab.dataset.missionTab === value);
    if (!selected) return;
    const current = app.getState().mission;
    selection = { id: current?.id, stage: current?.stage, value };
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    document.querySelectorAll("[data-mission-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.missionPanel !== value;
    });
    app.onLayout?.();
    if (focus) selected.focus({ preventScroll: true });
  }

  function render() {
    quickStockFocus = null;
    const current = app.getState().mission;
    if (selection && selection.id === current?.id && selection.stage === current?.stage) {
      selectTab(selection.value);
    } else {
      const selected = document.querySelector('.mission-progress [aria-selected="true"]');
      if (selected) selectTab(selected.dataset.missionTab);
      else selection = null;
    }
  }

  function captureFocus(focused = document.activeElement) {
    if (!(focused instanceof Element)) return null;
    if (!focused.closest(".mission-setup-page")) {
      const source = quickStockFocus;
      const current = app.getState().mission;
      if (
        !source ||
        source.id !== current?.id ||
        source.stage !== current?.stage ||
        document.querySelector(".mission-setup-page") !== source.root ||
        document.getElementById("quickStockDialog") !== source.dialog ||
        !source.dialog.open ||
        focused.closest("#quickStockDialog") !== source.dialog ||
        source.dialog.querySelector('#quickStockForm [name="categoryId"]')?.value !==
          source.focus.value
      )
        return null;
      return {
        ...source.focus,
        dialog: source.dialog,
        dialogControl: focused,
        missionId: source.id,
      };
    }
    const identity = [
      "missionConfirm",
      "missionAction",
      "missionEdit",
      "missionCheckStock",
      "missionAvailable",
      "missionUnavailable",
      "missionChecks",
      "missionTab",
      "edit",
      "go",
      "openCapture",
      "completeTask",
      "editTask",
      "rejectTask",
      "postponeTask",
      "restoreTask",
    ].find((key) => key in focused.dataset);
    return {
      id: focused.id,
      panel: focused.closest("[data-mission-panel]")?.dataset.missionPanel,
      form: focused.form?.id,
      name: focused.getAttribute("name"),
      type: focused.type,
      identity,
      value: identity ? focused.dataset[identity] : undefined,
    };
  }

  function restoreFocus(saved) {
    if (!saved) return;
    if (saved.dialog) {
      if (saved.missionId !== app.getState().mission?.id) return;
      if (saved.dialog.isConnected && saved.dialog.open) {
        const control = saved.dialogControl;
        if (
          saved.dialog.contains(control) &&
          !control.disabled &&
          !control.closest("[hidden], [inert]")
        )
          control.focus({ preventScroll: true });
        return;
      }
    }
    const root = document.querySelector(".mission-setup-page");
    if (!root) return;
    const target = saved.id
      ? document.getElementById(saved.id)
      : [...root.querySelectorAll("button, input, select, textarea")].find((control) => {
          if (control.closest("[data-mission-panel]")?.dataset.missionPanel !== saved.panel)
            return false;
          if (saved.identity) return control.dataset[saved.identity] === saved.value;
          if (!saved.form || control.form?.id !== saved.form) return false;
          return saved.name
            ? control.getAttribute("name") === saved.name
            : saved.type === "submit" && control.type === "submit";
        });
    const available = (control) =>
      control &&
      root.contains(control) &&
      !control.disabled &&
      control.getAttribute("aria-disabled") !== "true" &&
      !control.closest("[hidden], [inert], details:not([open])");
    const selected = root.querySelector('.mission-progress [aria-selected="true"]');
    const next = available(target) ? target : available(selected) ? selected : null;
    next?.focus({ preventScroll: true });
  }

  document.addEventListener(
    "close",
    (event) => {
      if (event.target === quickStockFocus?.dialog) quickStockFocus = null;
    },
    true,
  );
  document.addEventListener(
    "cancel",
    (event) => {
      const source = quickStockFocus;
      if (event.target !== source?.dialog) return;
      queueMicrotask(() => {
        if (!event.defaultPrevented && quickStockFocus === source) quickStockFocus = null;
      });
    },
    true,
  );

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest('.mission-progress [role="tab"]');
    if (!tab || tab.disabled) return;
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(tab);
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    selectTab(tabs[next].dataset.missionTab, true);
  });

  function showTask() {
    const task = document.getElementById("workspaceTask");
    if (!task) return;
    app.reveal?.(task);
    task.focus({ preventScroll: true });
    task.scrollIntoView?.({ block: "start", behavior: "auto" });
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
      message = "This visit's list is saved. Review the items before you start shopping.";
    } else if (action === "shop") {
      startMissionShopping(next);
      message = "Shop started. Record what you actually buy, or mark an item as not bought.";
    } else if (action === "finish-empty") {
      startMissionShopping(next);
      finishMission(next);
      message = "Stock check completed. No additional purchase was needed for this list.";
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
    return app.persist(next, message);
  }

  document.addEventListener("submit", async (event) => {
    if (!(event.target instanceof HTMLFormElement) || event.target.id !== "missionForm") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      const data = new FormData(event.target);
      const date = String(data.get("shoppingDate") || "");
      const enteredBudget = String(data.get("budget") || "").trim();
      const budget = Number(enteredBudget);
      const mode = String(data.get("mode") || app.getState().prefs.mode);
      const note = String(data.get("note") || "").trim();
      if (!isISODate(date) || date < todayISO() || date > addDays(todayISO(), 90)) {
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
      if (note.length > 300) throw new Error("Keep your shopping note within 300 characters.");
      if (!Object.hasOwn(modeLabels, mode)) throw new Error("Choose a recommendation priority.");
      const next = structuredClone(app.getState());
      next.prefs.nextShoppingDate = date;
      next.prefs.budget = Math.round(budget * 100);
      next.prefs.mode = mode;
      startMission(next, todayISO(), note);
      await app.persist(
        next,
        "This shop is saved. Start with the stock checks that need your attention.",
        "missionForm",
      );
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  document.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (
      button.hasAttribute("data-close") &&
      button.closest("#quickStockDialog") === quickStockFocus?.dialog
    )
      quickStockFocus = null;
    if (button.hasAttribute("data-manual-start")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showTask();
      return;
    }
    if (data.missionTab) {
      event.preventDefault();
      event.stopImmediatePropagation();
      selectTab(data.missionTab, true);
      return;
    }
    if (!Object.keys(data).some((key) => key.startsWith("mission"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!app.canSave()) return;
    try {
      if (data.missionCheckStock) {
        quickStockFocus = null;
        const focus = captureFocus(button);
        const root = button.closest(".mission-setup-page");
        const current = app.getState().mission;
        app.openQuickStock(data.missionCheckStock);
        const dialog = document.getElementById("quickStockDialog");
        if (focus && dialog?.open) {
          quickStockFocus = {
            focus,
            root,
            dialog,
            id: current?.id,
            stage: current?.stage,
          };
        }
      } else if ("missionChecks" in data) {
        selectTab("checks");
        const title = document.getElementById("missionChecksTitle");
        title?.focus();
        title?.scrollIntoView?.({ block: "start" });
      } else if (data.missionEdit) {
        app.openTask(data.missionEdit);
      } else if (data.missionConfirm) {
        await saveAction("confirm", data.missionConfirm);
      } else if (data.missionUnavailable) {
        await saveAction("unavailable", data.missionUnavailable);
      } else if (data.missionAvailable) {
        await saveAction("available", data.missionAvailable);
      } else if (data.missionAction) {
        await saveAction(data.missionAction);
      }
    } catch (cause) {
      app.notify(cause.message, true);
    }
  });

  return { showTask, render, captureFocus, restoreFocus };
}
