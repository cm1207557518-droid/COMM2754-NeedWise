import { planStages, progress, startForm, datePanel, checksPanel } from "./shop-setup-view.js";
import { reviewPanel } from "./shop-list-view.js";
import { renderSkippedTasks } from "./task-actions-view.js";
import { replaceContent, setAttributes, renderTemplate, replaceText } from "./dom.js";

import { missionSummary } from "../mission.js";

export function renderMissionSetup(state) {
  const summary = missionSummary(state);
  const active = summary.stage !== "idle" && summary.stage !== "completed";
  const idle = summary.stage === "idle";
  let selected = "review";
  if (idle) selected = "date";
  else if (summary.stage === "checking") selected = "checks";

  const panels = {
    date: renderTemplate("shop-date-layout", (root) => {
      replaceContent(
        root,
        '[data-view="mission-setup-main"]',
        active ? datePanel(state, summary) : startForm(state, !idle),
      );
    }),
    checks: checksPanel(state, summary),
    review: reviewPanel(state, summary) + renderSkippedTasks(state),
  };
  return renderTemplate("shop-page", (root) => {
    replaceContent(root, '[data-view="panel"]', progress(summary, selected));
    replaceContent(
      root,
      '[data-view="mission-tab-panels"]',
      planStages
        .map(([value]) =>
          renderTemplate("shop-tab-panel", (root) => {
            setAttributes(root, '[data-view="mission-tab-panel"]', {
              id: "missionPanel-" + value,
              "data-mission-panel": value,
              "aria-labelledby": "missionTab-" + value,
            });
            setAttributes(
              root,
              '[data-view="mission-tab-panel"]',
              value === selected ? {} : { hidden: "" },
            );
            replaceContent(root, '[data-view="mission-tab-panel-2"]', panels[value]);
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="panel-2"]',
      !state.setupCompleted && idle ? renderTemplate("shop-example-stock") : "",
    );
  });
}
