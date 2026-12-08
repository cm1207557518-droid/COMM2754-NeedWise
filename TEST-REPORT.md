# NeedWise v0.4.2 verification

Date: 8 December 2026

This release provides two routes into the same shopping task: assisted setup at the top, and a connected four-step manual path below. Every manual step opens a detailed page with return/next navigation. A new shop-setup page holds the date, budget and one-at-a-time stock checks. The warm palette, illustrations, local barcode decoder and receipt OCR remain. Deployment is checked separately after publication.

## Automated checks

The production assets were rebuilt, then the final complete Node suite passed **182 tests with 0 failures**. The total includes 12 mission-model checks, 6 mission-interface checks, 10 assistant-model checks and 11 assistant-interface checks, alongside the retained forecasting, planning, capture, storage and barcode regression suite. The homepage cases exercise real manual-page links and read-only focus/scroll shortcuts. Assisted-setup cases cover editable review, cancellation, explicit saving, invalid fields, active-trip protection and stale drafts. The stock-check case follows the actual one-at-a-time sequence, including a missing-use estimate. Test counts describe automated cases, not participants in a user study.

| Area | Checked behaviour |
| --- | --- |
| Shopping mission | Saved stages, reopening progress, up to three priority stock checks, missing usage blocked, changed stock checked again, edited lists explicitly reconfirmed, not-bought outcomes, completed summaries and starting another shop without deleting purchase history |
| Actual purchases | Existing purchase events linked to the current mission; confirmed receipt purchases recognised; an old list cannot record the same category again through Confirm purchased; separate real purchases still supported |
| Mission interface | Four manual-page links without writes, read-only manual-path shortcuts that retain question drafts, date/budget/note saving on the detailed setup page, one-at-a-time stock checks, review before shopping, purchase and not-bought controls, and conflict protection across browser tabs |
| Planning and budgets | Date forecasts, three priorities, hard product exclusions, integer pack counts, visible unmet demand, preview/cancel/Undo, budget caps and recorded stock updates |
| Storage | Database version 5 migration, validation, atomic revision checks, stale-tab conflicts, aborted writes, legacy version rejection and retained historical stock records |
| Local capture | Barcode pixels decoded by the bundled decoder; camera/photo lifecycle cases; reviewed receipt parsing and all-or-nothing purchase saving |
| Assistant preview | Visible input, supported local-rule questions, saved household evidence, editable setup review before starting a trip, active-trip protection, no automatic purchase or model request, reviewed budget/routine actions and stale reply protection |

The suite uses Node, JSDOM and fake-indexeddb. Browser-like DOM tests do not establish physical camera compatibility, photographed-receipt accuracy or real household prediction accuracy.

## Native-browser checks completed for v0.4.2

A separate local origin with example household data was used, leaving the public website's saved household untouched.

- Confirmed the desktop order: the real assistant composer above a connected four-card manual path, with the existing illustration and palette.
- Typed an unsent question and used Set it up myself. Focus and scroll moved to the manual path while the route and question draft remained unchanged. The shortcut also reached the complete vertical path on the phone.
- Used Help me set up a shop, opened Review setup draft and cancelled. The homepage still reported that no shop had started.
- Opened the draft again, edited the allowance to **£12.50** and added a note, then used Save & check stock. The homepage reported three stock checks and focused the manual route.
- Opened Household preferences, then followed Next to Check your stock and Plan this shop. Each detailed page displayed its correct step number and the corresponding settings, stock or task controls.
- Accepted three example stock estimates on the setup page and prepared the list. Next: Review & shop reached the full list with Start shopping available. Back to setup steps returned to the homepage with Review & shop highlighted.
- At **390 × 844 px**, confirmed that both routes remain displayed and the manual cards form a vertical path. The checked phone page width was **375 px within a 390 px viewport**, without page-wide horizontal overflow. The detailed-page navigation also remained usable. The temporary viewport override was reset after testing.
- No browser JavaScript errors were recorded during these checked flows.

These checks cover the stated paths, not every combination of settings, device, accessibility tool or input. The v0.4.0 native-browser pass covered the complete mission lifecycle, actual purchase outcomes and receipt-reader entry. That earlier evidence remains in Git history; it is not relabelled as a fresh v0.4.2 check. Physical-camera permission and photographed-receipt OCR were not repeated for this layout release.

## Boundaries and remaining work

- The conversation is a local rule/static demonstration. No language-model backend, cloud account, live retailer price lookup, cross-device household sharing or automatic order/payment is implemented.
- Receipt OCR runs a real bundled local model; the resulting text and purchase rows still require review. Current capture records GBP totals. Product prices are synthetic examples or dated user-reviewed snapshots.
- The mission stores the current or most recent trip. Starting the next trip replaces its task snapshot, while purchase and stock history remain. A historical trip-list interface is not implemented.
- Recorded spend includes all purchases linked to the mission; the outcome table tracks the confirmed original list. Editing a current selection does not rewrite the original plan used for comparison.
- In-app due checks run while the site is open. Calendar-app delivery and repeated `.ics` imports have not been verified here.
- No physical-camera certification, real user study, measured saving, calibrated uncertainty, held-out forecast-error study or full accessibility audit is claimed.
- Clearing browser site data removes local records. Database upgrades can require older tabs to close before continuing.
- A passing build and an uploaded branch do not prove that GitHub Pages has finished deploying. The served version and assets are checked after publication.
