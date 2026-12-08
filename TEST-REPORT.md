# NeedWise v0.4.0 verification

Date: 8 December 2026

This release organises the household-shopping workflow around four primary entries and a saved shopping mission. The warm palette, illustrations, local barcode decoder and receipt OCR remain. This report separates automated checks, the native-browser checks completed for this release, and unverified capabilities. Deployment is checked separately after publication.

## Automated checks

The final `npm test` run passed **174 tests with 0 failures**. The total includes 12 mission-model checks and 4 mission-interface checks, alongside the retained forecasting, planning, assistant, capture, storage and barcode regression suite. Earlier homepage tests now exercise the actual task and household entries. Test counts describe automated cases, not participants in a user study.

| Area | Checked behaviour |
| --- | --- |
| Shopping mission | Saved stages, reopening progress, up to three priority stock checks, missing usage blocked, changed stock checked again, edited lists explicitly reconfirmed, not-bought outcomes, completed summaries and starting another shop without deleting purchase history |
| Actual purchases | Existing purchase events linked to the current mission; confirmed receipt purchases recognised; an old list cannot record the same category again through Confirm purchased; separate real purchases still supported |
| Mission interface | Date/budget/note saving, read-only scroll and focus, review before shopping, individual purchase and not-bought controls, mobile field labels, no redundant self-navigation, and draft protection across tabs |
| Planning and budgets | Date forecasts, three priorities, hard product exclusions, integer pack counts, visible unmet demand, preview/cancel/Undo, budget caps and recorded stock updates |
| Storage | Database version 5 migration, validation, atomic revision checks, stale-tab conflicts, aborted writes, legacy version rejection and retained historical stock records |
| Local capture | Barcode pixels decoded by the bundled decoder; camera/photo lifecycle cases; reviewed receipt parsing and all-or-nothing purchase saving |
| Assistant preview | Supported local-rule questions, saved household evidence, no automatic purchase or model request, reviewed budget/routine actions and stale reply protection |

The suite uses Node, JSDOM and fake-indexeddb. Browser-like DOM tests do not establish physical camera compatibility, photographed-receipt accuracy or real household prediction accuracy.

## Native-browser checks completed for v0.4.0

A separate local origin with example household data was used for this release's manual workflow, leaving the earlier local origins' saved records alone.

- Confirmed the four primary entries and the secondary settings/help entries. Local-demo/model-status text is visible; receipt OCR is distinguished from the unconnected chat model.
- Started a shopping mission, accepted the three example estimates, prepared its list, reloaded the page and continued the saved ready stage.
- Started shopping, marked an item as Not bought, and finished. The result showed the planned cost, zero actual spend and one unbought item without recording a purchase.
- Started another mission, recorded the planned example detergent purchase through the explicit confirmation, and finished. The summary showed **£5.20 recorded spend** and **1,000 ml recorded** for that example purchase.
- Opened the existing receipt reader from the completed result. The photo input, Read photo locally, pasted-text review and barcode camera/photo/manual controls remain accessible. OCR recognition and physical camera permission were not repeated in this release's native-browser pass.
- Checked the default desktop viewport and a **390 px** phone viewport. Fixed an initially wide outcome table by displaying labelled item cards on the phone, with purchase/change/not-bought actions visible. The checked phone page had no page-wide horizontal overflow.
- Added a first-screen date/budget entry button and checked that it leads to the task form without writing data.
- No browser JavaScript errors were recorded during these checked flows.

These checks cover the stated paths, not every combination of settings, device, accessibility tool or input. Previous-release evidence remains available in Git history and is not relabelled as fresh verification.

## Boundaries and remaining work

- The conversation is a local rule/static demonstration. No language-model backend, cloud account, live retailer price lookup, cross-device household sharing or automatic order/payment is implemented.
- Receipt OCR runs a real bundled local model; the resulting text and purchase rows still require review. Current capture records GBP totals. Product prices are synthetic examples or dated user-reviewed snapshots.
- The mission stores the current or most recent trip. Starting the next trip replaces its task snapshot, while purchase and stock history remain. A historical trip-list interface is not implemented.
- Recorded spend includes all purchases linked to the mission; the outcome table tracks the confirmed original list. Editing a current selection does not rewrite the original plan used for comparison.
- In-app due checks run while the site is open. Calendar-app delivery and repeated `.ics` imports have not been verified here.
- No physical-camera certification, real user study, measured saving, calibrated uncertainty, held-out forecast-error study or full accessibility audit is claimed.
- Clearing browser site data removes local records. Database upgrades can require older tabs to close before continuing.
- A passing build and an uploaded branch do not prove that GitHub Pages has finished deploying. The served version and assets are checked after publication.
