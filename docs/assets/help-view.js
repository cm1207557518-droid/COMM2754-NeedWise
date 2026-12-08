const guides = {
  assistant: [
    "AI assistant · local preview",
    "Choose a suggested question or type in Chinese or English. Explore the weekly list, a GBP budget, an essential's recommendation, or a travel and visitor routine. The preview uses saved data and local rules; its chat model is not connected.",
    "Reply cards show the figures and actions behind a draft. Preview a budget before saving, or review a routine in Preferences before adding it. Asking a question changes no records. Receipt photo OCR is the available AI model and opens from this page.",
  ],
  dashboard: [
    "Your week",
    "Choose your next shopping date and remaining budget, then save. The three groups show what belongs in this shop, what can wait and what is already enough.",
    "Start with Set up my cupboard, or use Bought / Running low / Recount on an essential. Open a recommendation to adjust it before saving.",
  ],
  inventory: [
    "My inventory",
    "Use the visual cards for quick purchase, low-stock and recount records. A pack size plus a remaining fraction is enough to start; approximate amounts stay labelled as estimates.",
    "Expand precise editing for units, daily usage, safety stock and dates. Stock history keeps purchases, use, disposal and corrections. Deleting an essential retains its history.",
  ],
  shopping: [
    "Shopping plan",
    "Choose Lowest cost, Preference first or Minimal waste. Expand candidates to compare prices, weighted scores and exclusions.",
    "Edit, postpone or skip a task to compare the consequences. Save applies the change; Undo reverses the last plan edit while no other save has occurred. Confirm purchased records an actual purchase once.",
  ],
  calendar: [
    "Consumption calendar",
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
    "Change the experiment allowance, days and consumption multiplier to compare demand-first, promotion-first and unit-price-first rules on the same saved household.",
    "Expand the allocation traces to follow the choices and budget arithmetic. Experiments never save household changes. Greedy rules use inventory order and one pack per essential; these comparisons illustrate program behaviour, not real-world savings.",
  ],
  settings: [
    "Preferences",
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
