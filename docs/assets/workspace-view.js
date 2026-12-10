import { renderTemplate, setContent } from "./dom.js?v=0.4.34";

export function workspaceTabs(id, tabs, selected = tabs[0]?.id) {
  const buttons = tabs
    .map((tab) =>
      renderTemplate("workspace-tab", (root) => {
        const button = root.querySelector("button");
        button.id = `${id}-tab-${tab.id}`;
        button.dataset.workspaceTab = tab.id;
        button.setAttribute("aria-controls", `${id}-panel-${tab.id}`);
        button.setAttribute("aria-selected", tab.id === selected);
        button.tabIndex = tab.id === selected ? 0 : -1;
        button.textContent = tab.label;
      }),
    )
    .join("");
  const panels = tabs
    .map((tab) =>
      renderTemplate("workspace-panel", (root) => {
        const panel = root.querySelector("section");
        panel.id = `${id}-panel-${tab.id}`;
        panel.dataset.workspacePanel = tab.id;
        panel.setAttribute("aria-labelledby", `${id}-tab-${tab.id}`);
        panel.hidden = tab.id !== selected;
        panel.innerHTML = tab.content;
      }),
    )
    .join("");
  return renderTemplate("workspace-tabs", (root) => {
    const workspace = root.querySelector("section");
    workspace.dataset.workspace = id;
    setContent(root, ".workspace-tablist", buttons);
    workspace.insertAdjacentHTML("beforeend", panels);
  });
}

export function workspacePager(id, label = "Content pagination") {
  return renderTemplate("workspace-pager", (root) => {
    const nav = root.querySelector("nav");
    nav.dataset.workspacePager = id;
    nav.setAttribute("aria-label", label);
  });
}
