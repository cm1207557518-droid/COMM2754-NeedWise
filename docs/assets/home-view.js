import {
  replaceContent,
  setAttributes,
  renderTemplate,
  replaceText,
} from "./dom.js?v=0.4.35";
import { money } from "./engine.js?v=0.4.35";

import { missionSummary } from "./mission.js?v=0.4.35";
import { weeklyDecisions } from "./planning.js?v=0.4.35";
import { workspaceTabs } from "./workspace-view.js?v=0.4.35";

function householdSnapshot(state) {
  const decisions = weeklyDecisions(state);
  return renderTemplate(
    "mission-household-snapshot-mission-household-snapshot",
    (root) => {
      replaceText(root, '[data-view="length"]', decisions.urgent.length);
      replaceText(root, '[data-view="length-2"]', decisions.upcoming.length);
      replaceText(root, '[data-view="length-3"]', decisions.enough.length);
    },
  );
}

function householdContext(state, summary, overview = "") {
  return renderTemplate(
    "mission-household-context-workspace-context",
    (root) => {
      replaceContent(root, '[data-view="workspace-context"]', overview);
      replaceContent(
        root,
        '[data-view="workspace-context-2"]',
        !state.setupCompleted
          ? renderTemplate("mission-household-context-field-hint")
          : "",
      );
      replaceContent(
        root,
        '[data-view="workspace-context-3"]',
        householdSnapshot(state),
      );
      replaceContent(
        root,
        '[data-view="workspace-context-4"]',
        summary.mission?.note
          ? renderTemplate("mission-household-context-field-hint-2", (root) => {
              replaceText(root, '[data-view="note"]', summary.mission.note);
            })
          : "",
      );
    },
  );
}

function homeMissionStatus(summary) {
  if (summary.stage === "idle") {
    return "No shop started yet. Choose a shopping date and budget to begin.";
  }
  if (summary.stage === "checking" || summary.checks.length) {
    return summary.checks.length
      ? `${summary.checks.length} stock ${summary.checks.length === 1 ? "amount needs" : "amounts need"} checking before you save this shop’s list.`
      : "Your stock check is ready. Build the list for this shopping visit.";
  }
  if (summary.stage === "ready") {
    return summary.planChanged
      ? "Your plan changed. Review and confirm the updated list before shopping."
      : "Your list is ready. Review the products before recording any purchases.";
  }
  if (summary.stage === "shopping") {
    return `${summary.purchasedCount} purchases recorded; ${summary.pendingCount} items still need a result.`;
  }
  return `Your last shop is complete, with ${money(summary.actualCost)} recorded.`;
}

function homeNextRoute(summary) {
  return "shopping";
}

function manualPath(summary) {
  const steps = [
    [
      "settings",
      "Household preferences",
      "Set your budget and household preferences.",
    ],
    [
      "inventory",
      "Check your stock",
      "Update what is left at home before you buy.",
    ],
    ["shopping", "Shop", "Plan, compare and record purchases in one place."],
  ];
  const nextRoute = homeNextRoute(summary);
  return renderTemplate("mission-manual-path-shopping-path", (root) => {
    replaceContent(
      root,
      '[data-view="shopping-path"]',
      steps
        .map(([route, title, description], index) => {
          const next = route === nextRoute;
          return renderTemplate(
            "mission-manual-path-shopping-path-step",
            (root) => {
              root
                .querySelector('[data-view="li"]')
                .setAttribute(
                  "class",
                  "shopping-path-step " + (next ? "current" : ""),
                );
              root
                .querySelector('[data-view="button"]')
                .setAttribute("data-go", route);
              setAttributes(
                root,
                '[data-view="button"]',
                next ? { "aria-current": "step" } : {},
              );
              replaceText(
                root,
                '[data-view="shopping-path-number"]',
                index + 1,
              );
              replaceText(root, '[data-view="strong"]', title);
              replaceText(root, '[data-view="span"]', description);
              replaceContent(
                root,
                '[data-view="button-2"]',
                next
                  ? renderTemplate("mission-manual-path-shopping-path-next")
                  : "",
              );
            },
          );
        })
        .join(""),
    );
  });
}

export function renderMissionHome(state, assistantSupport = "") {
  const summary = missionSummary(state);
  const nextRoute = homeNextRoute(summary);
  return renderTemplate("mission-mission-home-workspace-intro", (root) => {
    replaceContent(
      root,
      '[data-view="workspace-tabs"]',
      workspaceTabs("home", [
        {
          id: "assistant",
          label: "Shopping assistant",
          content: renderTemplate(
            "mission-mission-home-workspace-assistant-panel",
            (root) => {
              replaceContent(
                root,
                '[data-view="workspace-assistant-panel"]',
                assistantSupport,
              );
            },
          ),
        },
        {
          id: "manual",
          label: "Setup & progress",
          content: renderTemplate(
            "mission-mission-home-manual-shopping-panel",
            (root) => {
              root
                .querySelector('[data-view="primary"]')
                .setAttribute("data-go", nextRoute);
              replaceContent(
                root,
                '[data-view="manual-shopping-panel"]',
                manualPath(summary),
              );
              replaceText(root, '[data-view="p"]', homeMissionStatus(summary));
              replaceText(
                root,
                '[data-view="primary-2"]',
                summary.stage === "idle"
                  ? "Plan this shop"
                  : summary.stage === "completed"
                    ? "Review last shop"
                    : "Continue this shop",
              );
              replaceContent(
                root,
                '[data-view="manual-shopping-panel-2"]',
                householdContext(state, summary),
              );
            },
          ),
        },
      ]),
    );
  });
}
