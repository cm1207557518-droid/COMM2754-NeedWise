import {
  renderTemplate,
  replaceContent,
  replaceText,
  setAttributes,
} from "./dom.js?v=0.4.35";
import { todayISO, addDays } from "./engine.js?v=0.4.35";

const prompts = [
  ["Help me set up a shop", "Help me set up a shop"],
  ["What needs buying?", "What should I buy this week?"],
  ["Keep it under £10", "I only have £10 for this shop."],
  ["Why this product?", "Why should I buy laundry detergent?"],
  ["Plan around travel", "I will be away next week for 7 days."],
];

function renderConversation() {
  return renderTemplate("assistant-ui-conversation-panel", (root) => {
    replaceContent(
      root,
      '[data-view="assistant-prompts"]',
      prompts
        .map(([label, question]) =>
          renderTemplate("assistant-ui-conversation-secondary", (root) => {
            root
              .querySelector('[data-view="secondary"]')
              .setAttribute("data-assistant-prompt", question);
            replaceText(root, '[data-view="secondary-2"]', label);
          }),
        )
        .join(""),
    );
  });
}

function renderConversationDialog() {
  return renderTemplate(
    "assistant-ui-conversation-dialog-assistant-conversation-dialog",
  );
}

function renderBudgetDialog() {
  return renderTemplate("assistant-ui-budget-dialog-assistant-budget-dialog");
}

function renderSetupDialog() {
  return renderTemplate(
    "assistant-ui-setup-dialog-assistant-setup-dialog",
    (root) => {
      setAttributes(root, '[data-view="shopping-date"]', {
        min: todayISO(),
        max: addDays(todayISO(), 90),
      });
    },
  );
}

// Conversation and the current task are shown together in the home workspace.
export function renderAssistantSupport() {
  return renderTemplate(
    "assistant-ui-assistant-support-assistant-support",
    (root) => {
      replaceContent(
        root,
        '[data-view="render-conversation"]',
        renderConversation(),
      );
      replaceContent(
        root,
        '[data-view="render-conversation-dialog"]',
        renderConversationDialog(),
      );
      replaceContent(
        root,
        '[data-view="render-budget-dialog"]',
        renderBudgetDialog(),
      );
      replaceContent(
        root,
        '[data-view="render-setup-dialog"]',
        renderSetupDialog(),
      );
    },
  );
}
