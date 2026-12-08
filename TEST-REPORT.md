# NeedWise v0.3.1 verification

Date: 8 December 2026

This report covers the local v0.3.1 build: shopping-page spacing and a ninth AI assistant view with clearly labelled local reply previews and reviewed draft actions, alongside the retained weekly-planning, receipt-capture and P0 features. A passing local test result does not establish a successful GitHub Pages deployment; publication must be checked separately.

## Automated checks

Latest completed full run: **167 tests passed, 0 failed** with `npm test`. This adds **15 assistant checks (8 pure-function and 7 DOM)** and **9 interactive-lab checks (6 pure-function and 3 DOM)** to the previous 143-test suite. The full run includes the retained planning, storage, capture and barcode regression checks.

The command checks JavaScript syntax, copies versioned site modules and runs the Node test suite. JSDOM and fake-indexeddb are used for DOM and transaction tests. Camera lifecycle tests use a mocked media device. The bundled WebAssembly decoder is also exercised against real generated barcode pixels without a network call.

| Area | Checked behaviour |
| --- | --- |
| Forecasts | Safety stock, date-based remaining stock, dated observations, depletion, zero usage, routine multipliers and sparse data |
| Recommendation rules | Hard exclusions, unknown ingredient/fragrance data, normalised weights and the all-zero fallback |
| Optimisation | Integer pack quantities, budget constraints, three distinct modes, demand/urgency behaviour and small exhaustive comparisons |
| Household records | Stock creation/deletion and purchase/use/discard/correction events; dates, nonnegative stock, retained history and budget effects |
| Tasks and calendar | Manual selections, budget reservations, rejection/restoration, postponement, completion without duplicate purchase effects, fixed shopping days and calendar export |
| Persistence | Legacy migration, malformed records, transaction failures, retained drafts, competing tab writes and explicit reset behaviour |
| Interface integration | Forms, preference saving, stock/purchase actions, calendar interactions, task edits and safe navigation |
| Lightweight setup and stock | Cancel without saving, merge without losing unselected essentials, confirmed replacement, retained stock history, ignored unchecked fields, full/half/quarter/low estimates, exact recounts and actual purchases |
| Weekly decisions | Shopping-date and budget changes, urgent/upcoming/sufficient-stock groups and an explicit reason to skip a purchase when enough stock remains |
| Reviewed plan changes | Before/after cost, demand coverage, extra stock and possible shortfall; invalid-budget blocking; reviewed skip/restore/postpone actions and undo after saving |
| Receipt and routine capture | Receipt-text parsing, selected-row review, manual completion of unknown items, atomic saves and budget failures, unknown product attributes, draft discard, editable rule-based routine drafts and explicit scenario saving |
| New draft conflicts | Setup, quick stock, weekly plan, receipt review, receipt text and plan-preview drafts retain their entries and cannot overwrite a newer tab's records |
| Assistant reply rules | Explicit local source, Chinese/English supported intents, use of saved household facts, no input-state mutation, GBP validation, correct budget comparisons, unsupported requests and editable routine payloads |
| Assistant interface | Truthful model-status labels, escaped question rendering, read-only chat, retained session conversation, cancel without writes, budget save limited to reviewed preferences, explicit scenario saving, existing purchase/receipt review routes, and stale reply/question protection across tabs |
| Interactive algorithm experiment | Three computed strategies, changed allowance/horizon/consumption, integer budgets and hard filters, monthly-cap handling, consistent allocation arithmetic, empty states, invalid inputs, no input mutation or database writes |
| Barcode decoding | EAN-13, EAN-8, UPC-A, UPC-E and QR pixels, bad-checksum rejection, photo input, denied camera access, late-permission cleanup, in-flight cancellation and asset-load retry |

A stock forecast is tested against explicit cases. These checks do not constitute a held-out MAE or depletion-date accuracy study using real household observations.

## Interactive native-browser checks for v0.3.1

The local shopping and assistant surfaces were checked using the native browser. These are targeted checks of the changed interaction and layout, not a fresh manual pass through all nine views. The production repository subpath is checked separately after publication.

- At **1280 px width**, the shopping-summary metrics had a **28 px** gap before the purchase-card grid, and plan status pills remained **22 px** high instead of stretching to match the illustrations.
- At **375 px width**, the shopping-summary gap was **24 px**. No page-wide horizontal overflow was found in the checked shopping surface.
- At **375 px width**, the assistant page had no page-wide horizontal overflow, and its budget-review dialog fit within the viewport at **328 px** wide.
- Entered the Chinese **10 GBP** budget request and opened the review dialog. In that household snapshot, the planning allowance changed from **£33.10 to £10.00**, the proposed basket from **£17.10 to £8.75**, and forecast demand coverage from **100% to 89%**, with **2 unmet essentials** shown. Used Cancel; the proposal was not applied.
- No browser JavaScript errors were recorded during those checked flows.

Receipt OCR was not repeated in the native browser for this release. Earlier fixture-recognition checks remain in Git history. No physical-camera or real photographed-receipt accuracy result, exhaustive device/browser pass, or full accessibility audit is claimed.

- Changed the lab experiment to **£10**, **14 days**, and **1.5×** consumption. The local example produced costs **£9.90 / £9.25 / £9.80** and demand coverage **100% / 67% / 33%** for the three rules. The unit-price allocation reduced the budget **£10.00 → £8.10 → £0.20**. These are one scenario’s calculated results, not measured savings.
- Opened the experiment allocation table and programming explanation at **375 px** without full-page overflow. Leaving the experiment retained the saved planning allowance of **£33.10**. No browser JavaScript errors were observed in the checked flows.

## P0 implementation checklist

| PRD area | Current implementation |
| --- | --- |
| F01 · Local household preferences | Lightweight household setup, household size, monthly and remaining budget, next shopping date, shopping rhythm, hard/soft preferences, normalised weights, local export/deletion |
| F02 · Inventory | Bought/low/recount shortcuts, approximate or measured stock labels, add/edit/delete, safety stock, dated stock events and traceable corrections, persistence |
| F03 · Consumption prediction | Dated usage, smoothing, daily/weekly/monthly demand, remaining days/depletion, 7/30-day gaps, data sufficiency and routine changes |
| F04 · Recommendations | Hard filters before scoring; price, need, preference and packaging evidence; unknown-data handling and enough-stock skip recommendations |
| F05 · Combination planning | Three modes, budget constraints, integer counts, coverage and visible unmet demand |
| F06 · Local capture | Local EAN/UPC/QR decoding from camera/photo, manual fallback and local product entry; locally bundled OCR creates editable receipt drafts with selected-row review before recording purchases |
| F07 · Procurement calendar | Day/week/month views, task edit/postpone/cancel/confirm, replan after purchase and open-app due reminders |
| F08 · Explainable/user-controlled decisions | Weekly buy/wait/skip groups, before/after plan comparisons, saved-plan undo, scores/contributions, candidate sorting, reasons for exclusion, product/count/date overrides and rejection/restoration |
| Navigation/local delivery | Nine views including the assistant preview, validated local database and ready-to-serve relative-path site assets |

The checklist records implemented scope, not an independent certification of every sentence in the PRD. Receipt OCR runs a real locally bundled recognition model; the routine sentence shortcut uses local parsing rules to fill an editable scenario form. The new AI assistant conversation is a local interaction preview using saved data and those planning rules; its page states that the chat model is not connected. None of these sentence/reply features is an LLM or cloud assistant. P1/P2 extensions such as an external catalogue API, full consumption/spending charts, LLM dialogue and cross-device synchronisation remain outside this release's completion claim.

## Remaining verification and limits

- Test a physical phone/desktop camera, including focus, lighting, orientation and permission settings, before demonstrating camera scanning.
- Calendar-app alarm delivery and duplicate/update behaviour on repeated `.ics` imports depend on the chosen calendar app and were not verified here.
- No closed-app background reminder, cloud synchronisation, live price lookup, automatic order or runtime LLM is implemented.
- Receipt recognition can misread names, pack sizes, dates and prices. OCR output is a draft and selected rows require review; receipt capture currently records GBP totals and does not infer missing ingredient or fragrance evidence.
- The routine sentence shortcut and assistant replies recognise supported household requests using rules. They do not provide general language-model understanding. Budget and routine proposals remain drafts until the corresponding reviewed save; sending a message never records a purchase or changes household data.
- The starting catalogue is six categories and 18 synthetic products. Barcode decoding does not turn those records into a real external product database.
- Ingredient and environmental attributes are sample evidence, not safety or medical assurances.
- No real user study, calibrated uncertainty interval, held-out forecast-error report, real-world savings measurement or full accessibility audit was performed.
- Clearing browser site storage removes local records. Legacy undated data cannot supply a real historical usage ledger.
- GitHub Pages deployment and served release assets must be verified after publication; this document does not infer deployment from local files.
