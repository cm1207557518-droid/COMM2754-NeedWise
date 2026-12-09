const guides = {
  assistant: [
    "AI assistant · local preview",
    "Choose a suggested question or type in Chinese or English. Explore the weekly list, a GBP budget, an essential's recommendation, or a travel and visitor routine. The preview uses saved data and local rules; its chat model is not connected.",
    "Reply cards show the figures and actions behind a draft. Preview a budget before saving, or review a routine in Preferences before adding it. Asking a question changes no records. Receipt photo OCR is the available AI model and opens from this page.",
  ],
  dashboard: [
    "Shopping assistant",
    "Choose one of two routes. Use Help me set up a shop to prepare an editable assistant draft, then review before saving. Open conversation shows the complete history in a larger window; Close or Esc returns without losing your question draft. The assistant uses local rules and has no connected chat model.",
    "Or follow the numbered manual path below: household preferences, stock, this shop, then shopping. The sidebar uses the same four numbered steps. Each opens its detailed page; Back to setup steps returns here and Next opens the following page. The calendar, product and receipt reader, and methods are in Tools & help.",
  ],
  "shop-setup": [
    "Plan this shop · step 3",
    "Click one of the three tabs to choose a date and budget, check what is left, or review the list. Only the selected section is shown; switching tabs keeps unsaved date and budget entries. The highlighted tab is the one you are viewing, while ticks mark completed steps. Before shopping starts, change the date or budget in the first tab and click Update this shop to save. Once shopping starts, that tab shows the confirmed date read-only; finish this shop before planning a different date or budget.",
    "All highlighted essentials appear together in Check what is left. Accept each estimate or record an actual amount; missing daily usage must be entered first. Opening Review the list does not bypass unfinished checks. When every check is accepted, Build my list unlocks. The task resumes on this device; checking stock does not record a purchase.",
  ],
  inventory: [
    "Check your stock · step 2",
    "Browse stock with Previous and Next. Page size adapts to the available screen, and paging does not save any data. Update opens purchase, low-stock and recount actions. Approximate stock stays labelled; daily usage details are available inside the editor.",
    "Expand precise editing for units, daily usage, safety stock and dates. Stock history keeps purchases, use, disposal and corrections. Deleting an essential retains its history.",
  ],
  shopping: [
    "Review & shop · step 4",
    "Choose Lowest cost, Preference first or Minimal waste. Expand candidates to compare prices, weighted scores and exclusions.",
    "Edit, postpone or skip a task to compare the consequences. Save applies the change; Undo reverses the last plan edit while no other save has occurred. Confirm purchased records an actual purchase once.",
  ],
  calendar: [
    "Refill calendar",
    "Switch day, week or month, choose an essential and select a date. Recorded stock, predicted remaining stock and planned refills have different meanings.",
    "Turn planned refills on or off to compare. Edit a task to see possible shortfalls and changed costs. Export valid tasks as .ics and import the file in your own calendar app.",
  ],
  lookup: [
    "Product & receipt",
    "Read a barcode with the camera, a photo or manual input. A match shows only your local catalogue; add unknown products from their labels.",
    "Use a receipt photo or pasted text to prepare purchase rows. Review the essential, pack amount, count, total cost and date, tick the rows you want and confirm. Recognition never purchases or saves automatically.",
  ],
  lab: [
    "Algorithm lab",
    "Compare the same household inputs under the NeedWise and simulated promotion strategies. The figures use the local catalogue and current preferences.",
    "Change stock or preferences and return to see the comparison change. Synthetic comparisons illustrate trade-offs and do not establish real-world savings.",
  ],
  settings: [
    "Household preferences · step 1",
    "Set your household, monthly limit, planning allowance and shopping rhythm. Firm exclusions filter products; softer preferences and weights shape the suggestions.",
    "Describe travel or visitors in one sentence to prepare an editable scenario, then review its dates and multiplier before adding it. Export or delete local records in the data section.",
  ],
  about: [
    "About & methodology",
    "Read the forecasting and planning rules, the limits of the catalogue and the use of AI assistance.",
    "OCR recognises text locally. Sentence shortcuts use explicit local rules. Forecasts and preference matches are estimates and data checks, not guarantees of future stock or product safety.",
  ],
};

export function renderPageHelp(page) {
  const guide = guides[page] || guides.dashboard;
  return /* HTML */ `<details class="panel page-guide">
    <summary>How to use this page</summary>
    <h3>${guide[0]}</h3>
    <p>${guide[1]}</p>
    <p>${guide[2]}</p>
  </details>`;
}
