# NeedWise v0.4.1 verification

Date: 8 December 2026

This release replaces the vertically stacked homepage with one shopping workspace: a visible conversation on the left and the current task on the right. Phones switch between Ask assistant and This shop without rebuilding either draft. Stock checks show one essential at a time. The warm palette, illustrations, four primary entries, local barcode decoder and receipt OCR remain. Deployment is checked separately after publication.

## Automated checks

The production assets were rebuilt, then the final complete Node suite passed **178 tests with 0 failures**. The total includes 12 mission-model checks, 6 mission-interface checks and 9 assistant-interface checks, alongside the retained forecasting, planning, capture, storage and barcode regression suite. Two workspace cases cover desktop visibility and phone draft preservation; two additional assistant cases cover independent drafts when asking, clearing, saving a budget or submitting a shopping form. The stock-check case follows the actual one-at-a-time sequence, including a missing-use estimate. Test counts describe automated cases, not participants in a user study.

| Area | Checked behaviour |
| --- | --- |
| Shopping mission | Saved stages, reopening progress, up to three priority stock checks, missing usage blocked, changed stock checked again, edited lists explicitly reconfirmed, not-bought outcomes, completed summaries and starting another shop without deleting purchase history |
| Actual purchases | Existing purchase events linked to the current mission; confirmed receipt purchases recognised; an old list cannot record the same category again through Confirm purchased; separate real purchases still supported |
| Mission interface | Date/budget/note saving, desktop dual-panel visibility, phone tab/keyboard switching, drafts retained across tabs and resizing, one-at-a-time stock checks, review before shopping, purchase and not-bought controls, and conflict protection across browser tabs |
| Planning and budgets | Date forecasts, three priorities, hard product exclusions, integer pack counts, visible unmet demand, preview/cancel/Undo, budget caps and recorded stock updates |
| Storage | Database version 5 migration, validation, atomic revision checks, stale-tab conflicts, aborted writes, legacy version rejection and retained historical stock records |
| Local capture | Barcode pixels decoded by the bundled decoder; camera/photo lifecycle cases; reviewed receipt parsing and all-or-nothing purchase saving |
| Assistant preview | Input visible without opening a disclosure, supported local-rule questions, saved household evidence, read-only next-step focus in the same page, no automatic purchase or model request, reviewed budget/routine actions and stale reply protection |

The suite uses Node, JSDOM and fake-indexeddb. Browser-like DOM tests do not establish physical camera compatibility, photographed-receipt accuracy or real household prediction accuracy.

## Native-browser checks completed for v0.4.1

A separate local origin with example household data was used, leaving the public website's saved household untouched.

- Confirmed that the default desktop viewport shows the real assistant composer and current task side by side, with the existing illustration and palette.
- Started the next shop from a completed example trip. The same task panel displayed the first of three stock checks.
- Asked What needs buying? and used View the next step. The URL stayed on the homepage and focus moved to the task panel.
- At **390 × 844 px**, reloaded to confirm that Ask assistant is the default phone tab. Typed a question, switched to This shop and back, and confirmed that the question draft remained.
- Opened and cancelled Check actual amount, then used Use current estimate. The next essential appeared in the same panel and the remaining count changed from three to two. The task tab remained selected after saving.
- Confirmed that only one stock-check card is rendered. The checked phone page width was **375 px within a 390 px viewport**, without page-wide horizontal overflow. The temporary viewport override was reset after testing.
- Entered an unsaved £18.50 planning-form draft, then reviewed and saved a £10 assistant budget. The saved allowance became £10 while the other form retained its unsaved £18.50 input. Trying to leave still displayed the discard confirmation; cancelling kept the form in place.
- No browser JavaScript errors were recorded during these checked flows.

These checks cover the stated paths, not every combination of settings, device, accessibility tool or input. The v0.4.0 native-browser pass covered the complete mission lifecycle, actual purchase outcomes and receipt-reader entry. That earlier evidence remains in Git history; it is not relabelled as a fresh v0.4.1 check. Physical-camera permission and photographed-receipt OCR were not repeated for this layout release.

## Boundaries and remaining work

- The conversation is a local rule/static demonstration. No language-model backend, cloud account, live retailer price lookup, cross-device household sharing or automatic order/payment is implemented.
- Receipt OCR runs a real bundled local model; the resulting text and purchase rows still require review. Current capture records GBP totals. Product prices are synthetic examples or dated user-reviewed snapshots.
- The mission stores the current or most recent trip. Starting the next trip replaces its task snapshot, while purchase and stock history remain. A historical trip-list interface is not implemented.
- Recorded spend includes all purchases linked to the mission; the outcome table tracks the confirmed original list. Editing a current selection does not rewrite the original plan used for comparison.
- In-app due checks run while the site is open. Calendar-app delivery and repeated `.ics` imports have not been verified here.
- No physical-camera certification, real user study, measured saving, calibrated uncertainty, held-out forecast-error study or full accessibility audit is claimed.
- Clearing browser site data removes local records. Database upgrades can require older tabs to close before continuing.
- A passing build and an uploaded branch do not prove that GitHub Pages has finished deploying. The served version and assets are checked after publication.
