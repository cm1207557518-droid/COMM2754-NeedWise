import { escapeHtml } from "./ui.js?v=0.4.26";

export function workspaceTabs(id, tabs, selected = tabs[0]?.id) {
  return /* HTML */ `<section class="workspace-tabs" data-workspace="${id}">
    <div class="workspace-tablist" role="tablist" aria-label="页面内容">
      ${tabs.map((tab) => `<button type="button" role="tab" id="${id}-tab-${tab.id}"
        data-workspace-tab="${tab.id}" aria-controls="${id}-panel-${tab.id}"
        aria-selected="${tab.id === selected}" tabindex="${tab.id === selected ? 0 : -1}">${escapeHtml(tab.label)}</button>`).join("")}
    </div>
    ${tabs.map((tab) => `<section class="workspace-tab-panel" id="${id}-panel-${tab.id}"
      role="tabpanel" aria-labelledby="${id}-tab-${tab.id}" data-workspace-panel="${tab.id}"
      ${tab.id === selected ? "" : "hidden"}>${tab.content}</section>`).join("")}
  </section>`;
}

export function workspacePager(id, label = "内容分页") {
  return /* HTML */ `<nav class="workspace-pagination" data-workspace-pager="${id}" aria-label="${escapeHtml(label)}" hidden>
    <button class="secondary" type="button" data-workspace-page="-1" aria-label="上一页">上一页</button>
    <span data-workspace-page-status role="status" aria-live="polite" tabindex="-1"></span>
    <button class="secondary" type="button" data-workspace-page="1" aria-label="下一页">下一页</button>
  </nav>`;
}
