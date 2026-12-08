# NeedWise v0.4.4 verification

Date: 8 December 2026

This release tightens the space below reminders, keeps sidebar step labels on one line, and gives both homepage paths matching headings and labels. Assistant examples are in English. The inline conversation has a larger framed area, and Open conversation displays the same history in a native dialog. Closing it retains the unsent question; proposal actions still enter the existing review flow. The large welcome banner, numbered navigation, task workflow, barcode decoder and receipt OCR remain.

## Automated checks

The production assets were rebuilt, then the final complete Node suite passed **185 tests with 0 failures**. The total includes 12 mission-model checks, 7 mission-interface checks, 10 assistant-model checks and 13 assistant-interface checks, alongside the retained forecasting, planning, capture, storage and barcode regression suite. Two new viewer cases check shared history, open/close/reopen, retained question drafts, budget review/cancel, escaping and conflict safety. Existing setup, navigation, atomic-save and capture checks remain. Test counts describe automated cases, not participants in a user study.

| Area | Checked behaviour |
| --- | --- |
| Shopping mission | Saved stages, reopening progress, up to three priority stock checks, missing usage blocked, changed stock checked again, edited lists explicitly reconfirmed, not-bought outcomes, completed summaries and starting another shop without deleting purchase history |
| Actual purchases | Existing purchase events linked to the current mission; confirmed receipt purchases recognised; an old list cannot record the same category again through Confirm purchased; separate real purchases still supported |
| Mission interface | Matching sidebar/homepage steps, exact current-page highlighting, tools separate from steps, four manual-page links without writes, read-only manual-path shortcuts that retain question drafts, date/budget/note saving, stock checks, review before shopping, purchase controls and conflict protection |
| Planning and budgets | Date forecasts, three priorities, hard product exclusions, integer pack counts, visible unmet demand, preview/cancel/Undo, budget caps and recorded stock updates |
| Storage | Database version 5 migration, validation, atomic revision checks, stale-tab conflicts, aborted writes, legacy version rejection and retained historical stock records |
| Local capture | Barcode pixels decoded by the bundled decoder; camera/photo lifecycle cases; reviewed receipt parsing and all-or-nothing purchase saving |
| Assistant preview | English examples, visible input, shared inline/full history, read-only conversation viewing with retained drafts, safe proposal review/cancel, editable setup, active-trip protection, escaping, no automatic purchase/model request and stale reply protection |

The suite uses Node, JSDOM and fake-indexeddb. Browser-like DOM tests do not establish physical camera compatibility, photographed-receipt accuracy or real household prediction accuracy.

## Native-browser checks completed for v0.4.4

A separate local origin with example household data was used, leaving the public website's saved household untouched.

- Measured matching path titles: both **24 px**, **30 px line height**, and weight **650**. Both path labels had the same green background, **10 px** text and **24 px** height.
- Confirmed sidebar step labels on one line, including the active first step, with text remaining inside its button.
- On the setup page, measured **12 px** between the reminder banner and the following navigation, replacing the accumulated margins and padding.
- Confirmed the English placeholder and the English budget example in the conversation. The checked inline reply area was approximately **416 px** high.
- Opened the full Conversation dialog: **1080 × 648 px** within the checked **720 px**-high desktop viewport. The same complete reply and proposal actions were displayed.
- Entered an unsent question, opened/closed/reopened the dialog, and used **Esc**. The question remained. The viewer's budget action closed the viewer and opened the existing review dialog; cancelling retained the question draft. No Save action was used during this check.
- At **390 × 844 px**, the dialog measured approximately **358 × 760 px**, and the page width was **375 px within a 390 px viewport**, without page-wide horizontal overflow. Sidebar step labels remained single-line, using a vertical arrangement on this narrow phone width. The temporary viewport override was reset after testing.
- No browser JavaScript errors were recorded during these checked flows.

These checks cover the stated paths, not every combination of settings, device, accessibility tool or input. The v0.4.3 browser pass covered the numbered sidebar, routes, tools and large banner; v0.4.2 covered assisted setup review/cancel/save, manual-page navigation, stock confirmation and list preparation; v0.4.0 covered the complete mission lifecycle, actual purchase outcomes and receipt-reader entry. Earlier evidence remains in Git history and is not relabelled as fresh v0.4.4 verification. Physical-camera permission and photographed-receipt OCR were not repeated for this presentation release.

## Boundaries and remaining work

- The conversation is a local rule/static demonstration. No language-model backend, cloud account, live retailer price lookup, cross-device household sharing or automatic order/payment is implemented.
- Receipt OCR runs a real bundled local model; the resulting text and purchase rows still require review. Current capture records GBP totals. Product prices are synthetic examples or dated user-reviewed snapshots.
- The mission stores the current or most recent trip. Starting the next trip replaces its task snapshot, while purchase and stock history remain. A historical trip-list interface is not implemented.
- Recorded spend includes all purchases linked to the mission; the outcome table tracks the confirmed original list. Editing a current selection does not rewrite the original plan used for comparison.
- In-app due checks run while the site is open. Calendar-app delivery and repeated `.ics` imports have not been verified here.
- No physical-camera certification, real user study, measured saving, calibrated uncertainty, held-out forecast-error study or full accessibility audit is claimed.
- Clearing browser site data removes local records. Database upgrades can require older tabs to close before continuing.
- A passing build and an uploaded branch do not prove that GitHub Pages has finished deploying. The served version and assets are checked after publication.
