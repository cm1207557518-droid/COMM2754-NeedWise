import { renderTemplate, replaceContent, replaceText, setContent, setText } from "./dom.js";
import { money, addDays, todayISO } from "../engine.js";
import { missionSummary } from "../mission.js";
import { weeklyDecisions } from "../planning.js";
import { workspaceTabs } from "./workspace-view.js";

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
    replaceText(root, '[data-view="shop-status"]', shopStatus(summary));
    setText(root, '[data-view="shop-button"]', shopButtonLabel(summary.stage));

    if (state.setupCompleted) {
      root.querySelector('[data-view="example-hint"]').remove();
      root.querySelector("[data-setup-household]").remove();
    }
    setText(root, '[data-view="urgent"]', stock.urgent.length);
    setText(root, '[data-view="upcoming"]', stock.upcoming.length);
    setText(root, '[data-view="enough"]', stock.enough.length);

    if (note) {
      replaceText(root, '[data-view="note"]', note);
    } else {
      root.querySelector('[data-view="note-line"]').remove();
    }
  });
}

export function renderMissionHome(state) {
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
    replaceContent(root, '[data-view="workspace-tabs"]', tabs);
  });
}
