# NeedWise v0.2.0 verification

Date: 7 December 2026

This report covers the local v0.2.0 build: the P0 planning features, ordinary JavaScript source and retained multi-tab protections. A passing local test result does not establish a successful GitHub Pages deployment; publication must be checked separately.

## Automated checks

Latest completed full run: **97 tests passed, 0 failed** with `npm test`.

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
| Barcode decoding | EAN-13, EAN-8, UPC-A, UPC-E and QR pixels, bad-checksum rejection, photo input, denied camera access, late-permission cleanup, in-flight cancellation and asset-load retry |

A stock forecast is tested against explicit cases. These checks do not constitute a held-out MAE or depletion-date accuracy study using real household observations.

## Interactive native-browser checks

The local site was served at `http://localhost:8765/` and checked using the native browser. The production repository subpath is checked separately after publication.

- Opened all **eight main views at 375 px width**. No full-page horizontal overflow or browser JavaScript errors were found during the checked navigation.
- Switched the consumption calendar between month and day views, moved between periods and selected dates.
- Uploaded an actual PNG containing the `DEMO-01` QR code. The locally served JavaScript/WebAssembly decoder identified it and displayed the corresponding local product.
- Opened the product's purchase-record flow with prefilled details, reviewed and saved it. Toothpaste stock changed from **35 ml to 110 ml** and the remaining planning budget changed from **£35.00 to £33.10**.
- Changed the shopping-plan optimisation mode and checked that the interface updated.

These are the completed interactive checks for this release. They do not claim that every path, browser, screen size or device was manually tested. In particular, no physical camera hardware scan or denied-permission interaction was tested manually; those lifecycle cases are covered by simulated automated tests.

## P0 implementation checklist

| PRD area | Current implementation |
| --- | --- |
| F01 · Local household preferences | Household size, monthly and remaining budget, shopping rhythm, hard/soft preferences, normalised weights, local export/deletion |
| F02 · Inventory | Add/edit/delete, safety stock, dated stock events and traceable corrections, persistence and explicit stock-state labels |
| F03 · Consumption prediction | Dated usage, smoothing, daily/weekly/monthly demand, remaining days/depletion, 7/30-day gaps, data sufficiency and routine changes |
| F04 · Recommendations | Hard filters before scoring; price, need, preference and packaging evidence; unknown-data handling and enough-stock skip recommendations |
| F05 · Combination planning | Three modes, budget constraints, integer counts, coverage and visible unmet demand |
| F06 · Local barcode recognition | Real local EAN/UPC/QR decoding from camera/photo, manual fallback and local product entry |
| F07 · Procurement calendar | Day/week/month views, task edit/postpone/cancel/confirm, replan after purchase and open-app due reminders |
| F08 · Explainable/user-controlled decisions | Scores/contributions, candidate sorting, reasons for exclusion, product/count/date overrides and rejection/restoration |
| Navigation/local delivery | Eight responsive views, validated local database and ready-to-serve relative-path site assets |

The checklist records implemented scope, not an independent certification of every sentence in the PRD. P1/P2 extensions such as an external catalogue API, full consumption/spending charts, a third strategy experiment, LLM dialogue and cross-device synchronisation are outside this release's P0 completion claim.

## Remaining verification and limits

- Test a physical phone/desktop camera, including focus, lighting, orientation and permission settings, before demonstrating camera scanning.
- Calendar-app alarm delivery and duplicate/update behaviour on repeated `.ics` imports depend on the chosen calendar app and were not verified here.
- No closed-app background reminder, cloud synchronisation, live price lookup, automatic order or runtime LLM is implemented.
- The starting catalogue is six categories and 18 synthetic products. Barcode decoding does not turn those records into a real external product database.
- Ingredient and environmental attributes are sample evidence, not safety or medical assurances.
- No real user study, calibrated uncertainty interval, held-out forecast-error report, real-world savings measurement or full accessibility audit was performed.
- Clearing browser site storage removes local records. Legacy undated data cannot supply a real historical usage ledger.
- GitHub Pages deployment and served release assets must be verified after publication; this document does not infer deployment from local files.

## Historical verification records

The following results belong to earlier releases and are retained as history. They are not additional v0.2.0 test runs.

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
