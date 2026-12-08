# NeedWise v0.3.0 verification

Date: 8 December 2026

This report covers the local v0.3.0 build: lightweight household setup, weekly refill decisions, quick stock updates, reviewed plan changes, local receipt OCR and a rule-based routine shortcut, alongside the retained P0 planning features and multi-tab protections. A passing local test result does not establish a successful GitHub Pages deployment; publication must be checked separately.

## Automated checks

Latest completed full run: **143 tests passed, 0 failed** with `npm test`. The suite includes the new flows and retained planning, storage and barcode regression checks.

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
| Barcode decoding | EAN-13, EAN-8, UPC-A, UPC-E and QR pixels, bad-checksum rejection, photo input, denied camera access, late-permission cleanup, in-flight cancellation and asset-load retry |

A stock forecast is tested against explicit cases. These checks do not constitute a held-out MAE or depletion-date accuracy study using real household observations.

## Interactive native-browser checks for v0.3.0

The local site was checked using the native browser. The production repository subpath is checked separately after publication.

- Checked the homepage's weekly grouping of household essentials.
- Moved a detergent purchase from **8 December to 19 December** in the plan preview. The cost stayed unchanged and the possible shortfall increased from **0 to 6 days**. Saved the plan and used Undo to restore the previous selection.
- Opened household setup and cancelled without saving.
- Checked the inventory page and quick-update dialog at **375 px width** without horizontal overflow in those checked surfaces.

- Uploaded the generated receipt fixture and ran the bundled OCR in the browser. It produced two review rows: **Hand wash 250 ml, £2.50** and **2 × Toilet paper 4 rolls, £4.40**. The review page had no horizontal overflow at **375 px**. This check did not save a receipt purchase or evaluate a real photographed receipt.

These targeted checks do not claim a new full eight-page browser pass, or that every path, browser, screen size or device was manually tested. No physical camera hardware scan or denied-permission interaction was tested manually; those lifecycle cases are covered by simulated automated tests. Earlier v0.2.0 browser checks are retained below as history.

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
| Navigation/local delivery | Eight responsive views, validated local database and ready-to-serve relative-path site assets |

The checklist records implemented scope, not an independent certification of every sentence in the PRD. Receipt OCR runs a real locally bundled recognition model; the routine sentence shortcut uses local parsing rules to fill an editable scenario form. Neither feature is an LLM or cloud assistant. P1/P2 extensions such as an external catalogue API, full consumption/spending charts, a third strategy experiment, LLM dialogue and cross-device synchronisation remain outside this release's completion claim.

## Remaining verification and limits

- Test a physical phone/desktop camera, including focus, lighting, orientation and permission settings, before demonstrating camera scanning.
- Calendar-app alarm delivery and duplicate/update behaviour on repeated `.ics` imports depend on the chosen calendar app and were not verified here.
- No closed-app background reminder, cloud synchronisation, live price lookup, automatic order or runtime LLM is implemented.
- Receipt recognition can misread names, pack sizes, dates and prices. OCR output is a draft and selected rows require review; receipt capture currently records GBP totals and does not infer missing ingredient or fragrance evidence.
- The routine sentence shortcut recognises supported household scenarios using rules. It does not understand arbitrary requests or write a scenario without the user's final save.
- The starting catalogue is six categories and 18 synthetic products. Barcode decoding does not turn those records into a real external product database.
- Ingredient and environmental attributes are sample evidence, not safety or medical assurances.
- No real user study, calibrated uncertainty interval, held-out forecast-error report, real-world savings measurement or full accessibility audit was performed.
- Clearing browser site storage removes local records. Legacy undated data cannot supply a real historical usage ledger.
- GitHub Pages deployment and served release assets must be verified after publication; this document does not infer deployment from local files.

## Historical verification records

The following results belong to earlier releases and are retained as history. They are not additional v0.3.0 test runs.

### V0.2.0 — 7 December 2026

- **97 automated tests passed, 0 failed** for the P0 planning release and ordinary JavaScript build.
- The local site was served at `http://localhost:8765/` and checked in the native browser.
- Opened all **eight main views at 375 px width**. No full-page horizontal overflow or browser JavaScript errors were found during that checked navigation.
- Switched the consumption calendar between month and day views, moved between periods and selected dates.
- Uploaded an actual PNG containing the `DEMO-01` QR code. The locally served JavaScript/WebAssembly decoder identified it and displayed the corresponding local product.
- Opened the product's purchase-record flow with prefilled details, reviewed and saved it. Toothpaste stock changed from **35 ml to 110 ml** and the remaining planning budget changed from **£35.00 to £33.10**.
- Changed the shopping-plan optimisation mode and checked that the interface updated.
- No physical camera hardware scan or denied-permission interaction was tested manually in that release.

### V0.1.3 — 7 December 2026

- Colour-only update to warm yellow, leaf green, pink and blue.
- **47 automated tests passed, 0 failed**, including the then-current TypeScript build.
- All seven then-current views checked at 375 px; no page-wide overflow or browser JavaScript errors were found during the checked navigation.
- Earlier v0.1.2 interaction/migration checks were not repeated as new manual tests for that palette-only update.

### V0.1.2 — 7 December 2026

- **47 automated tests passed, 0 failed** against the then-current TypeScript-generated site modules.
- Added concurrent-write, stale-draft, latest-data reload, legacy migration, reset and live slider regression coverage.
- Opened the seven then-current views at 375 px and 320 px without full-page overflow; tables/navigation used their own scrolling where needed.
- Interactively checked native IndexedDB across two tabs: an unsaved budget draft survived another tab's inventory save, stale saving was blocked, and saving after loading the latest data retained the other tab's change.
- Checked dashboard-to-inventory editing, a keyboard-operated preference slider, `DEMO-05` local lookup and expandable method explanations. No browser JavaScript errors were found during those interactions.
