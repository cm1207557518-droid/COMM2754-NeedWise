# NeedWise v0.4.3 verification

Date: 8 December 2026

This release aligns the sidebar with the homepage's four manual steps: household preferences, stock, shop setup, and shopping. The homepage/assistant is a separate starting entry, while the calendar, product/receipt reader and methods form a tools group. Each route highlights its own entry, including shop setup. The large welcome banner and illustration are restored. The two setup routes, task workflow, local barcode decoder and receipt OCR remain. Deployment is checked separately after publication.

## Automated checks

The production assets were rebuilt, then the final complete Node suite passed **183 tests with 0 failures**. The total includes 12 mission-model checks, 7 mission-interface checks, 10 assistant-model checks and 11 assistant-interface checks, alongside the retained forecasting, planning, capture, storage and barcode regression suite. The added navigation case checks sidebar/homepage order, tool separation, four routes, one current-page marker and the homepage's setup link without changing household records. The retained assisted-setup cases cover editable review, cancellation, explicit saving, invalid fields, active-trip protection and stale drafts. Test counts describe automated cases, not participants in a user study.

| Area | Checked behaviour |
| --- | --- |
| Shopping mission | Saved stages, reopening progress, up to three priority stock checks, missing usage blocked, changed stock checked again, edited lists explicitly reconfirmed, not-bought outcomes, completed summaries and starting another shop without deleting purchase history |
| Actual purchases | Existing purchase events linked to the current mission; confirmed receipt purchases recognised; an old list cannot record the same category again through Confirm purchased; separate real purchases still supported |
| Mission interface | Matching sidebar/homepage steps, exact current-page highlighting, tools separate from steps, four manual-page links without writes, read-only manual-path shortcuts that retain question drafts, date/budget/note saving, stock checks, review before shopping, purchase controls and conflict protection |
| Planning and budgets | Date forecasts, three priorities, hard product exclusions, integer pack counts, visible unmet demand, preview/cancel/Undo, budget caps and recorded stock updates |
| Storage | Database version 5 migration, validation, atomic revision checks, stale-tab conflicts, aborted writes, legacy version rejection and retained historical stock records |
| Local capture | Barcode pixels decoded by the bundled decoder; camera/photo lifecycle cases; reviewed receipt parsing and all-or-nothing purchase saving |
| Assistant preview | Visible input, supported local-rule questions, saved household evidence, editable setup review before starting a trip, active-trip protection, no automatic purchase or model request, reviewed budget/routine actions and stale reply protection |

The suite uses Node, JSDOM and fake-indexeddb. Browser-like DOM tests do not establish physical camera compatibility, photographed-receipt accuracy or real household prediction accuracy.

## Native-browser checks completed for v0.4.3

A separate local origin with example household data was used, leaving the public website's saved household untouched.

- Opened each of the four numbered sidebar entries. The route, breadcrumb title and unique current-page marker matched settings, inventory, shop setup and shopping respectively.
- Returned to the homepage and opened its third path card. The sidebar highlighted Plan this shop rather than Review & shop.
- Opened the calendar, product/receipt and methods tool entries and confirmed their corresponding routes.
- Confirmed the restored desktop banner: **293 px** overall height, **38 px** title and **245 px** illustration at the checked default viewport.
- At **390 × 844 px**, confirmed sidebar steps **1/2 on the first row and 3/4 on the next**, correct setup-page highlighting, and a single-column welcome banner with a **170 px** illustration. The page width was **375 px within a 390 px viewport**, without page-wide horizontal overflow. The temporary viewport override was reset after testing.
- No browser JavaScript errors were recorded during these checked flows.

These checks cover the stated paths, not every combination of settings, device, accessibility tool or input. The v0.4.2 browser pass covered assisted setup review/cancel/save, manual-page return/next navigation, stock confirmation and list preparation. The v0.4.0 pass covered the complete mission lifecycle, actual purchase outcomes and receipt-reader entry. Earlier evidence remains in Git history and is not relabelled as fresh v0.4.3 verification. Physical-camera permission and photographed-receipt OCR were not repeated for this navigation release.

## Boundaries and remaining work

- The conversation is a local rule/static demonstration. No language-model backend, cloud account, live retailer price lookup, cross-device household sharing or automatic order/payment is implemented.
- Receipt OCR runs a real bundled local model; the resulting text and purchase rows still require review. Current capture records GBP totals. Product prices are synthetic examples or dated user-reviewed snapshots.
- The mission stores the current or most recent trip. Starting the next trip replaces its task snapshot, while purchase and stock history remain. A historical trip-list interface is not implemented.
- Recorded spend includes all purchases linked to the mission; the outcome table tracks the confirmed original list. Editing a current selection does not rewrite the original plan used for comparison.
- In-app due checks run while the site is open. Calendar-app delivery and repeated `.ics` imports have not been verified here.
- No physical-camera certification, real user study, measured saving, calibrated uncertainty, held-out forecast-error study or full accessibility audit is claimed.
- Clearing browser site data removes local records. Database upgrades can require older tabs to close before continuing.
- A passing build and an uploaded branch do not prove that GitHub Pages has finished deploying. The served version and assets are checked after publication.
