import {
  planStages,
  progress,
  startForm,
  datePanel,
  checksPanel,
} from "./shop-setup-view.js?v=0.4.39";
import { reviewPanel } from "./shop-list-view.js?v=0.4.39";
import { renderSkippedTasks } from "./task-actions-view.js?v=0.4.39";
export { renderMissionHome } from "./home-view.js?v=0.4.39";
import {
  replaceContent,
  setAttributes,
  renderTemplate,
  replaceText,
} from "./dom.js?v=0.4.39";

import { missionSummary } from "./mission.js?v=0.4.39";

export function renderMissionSetup(state) {
  const summary = missionSummary(state);
  const active = summary.stage !== "idle" && summary.stage !== "completed";
  const idle = summary.stage === "idle";
  const selected = idle
    ? "date"
    : summary.stage === "checking"
      ? "checks"
      : "review";
  const panels = {
    date: renderTemplate(
      "mission-mission-setup-mission-setup-layout",
      (root) => {
        replaceContent(
          root,
          '[data-view="mission-setup-main"]',
          active ? datePanel(state, summary) : startForm(state, !idle),
        );
      },
    ),
    checks: checksPanel(state, summary),
    review: reviewPanel(state, summary) + renderSkippedTasks(state),
  };
  return renderTemplate("mission-mission-setup-mission-setup-page", (root) => {
    replaceContent(root, '[data-view="panel"]', progress(summary, selected));
    replaceContent(
      root,
      '[data-view="mission-tab-panels"]',
      planStages
        .map(([value]) =>
          renderTemplate("mission-mission-setup-mission-tab-panel", (root) => {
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
            replaceContent(
              root,
              '[data-view="mission-tab-panel-2"]',
              panels[value],
            );
          }),
        )
        .join(""),
    );
    replaceContent(
      root,
      '[data-view="panel-2"]',
      !state.setupCompleted && idle
        ? renderTemplate("mission-mission-setup-shop-demo-note")
        : "",
    );
  });
}

export function renderMissionShopping(state) {
  return reviewPanel(state, missionSummary(state));
}
