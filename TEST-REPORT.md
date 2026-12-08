# NeedWise v0.4.5 verification

Date: 8 December 2026

This release removes promotional, implementation and data-management panels from the shopping flow. Brand and ingredient preferences now use catalogue-backed multi-choice dropdowns. The inventory count sits beside the actions, calendar navigation uses arrows, and due reminders can be dismissed without recording a purchase. The large welcome banner, four numbered setup steps, palette, barcode scanning and receipt OCR remain.

## Automated checks

The final production build and complete Node suite passed **194 tests with 0 failures**. Nine added cases cover catalogue-derived choices, user-added products, retained legacy values, option validation, actual exclusion matching, preference saving, reminder dismissal, changed reminder sets, calendar arrows and business-only page elements. Existing checks were updated for the removed controls and navigation; earlier test counts are not presented as current results.

| Area | Checked behaviour |
| --- | --- |
| Preference choices | Options follow the merged active product catalogue; saved choices survive product removal; case variants do not duplicate; multiple values save; unchecked choices clear; unlisted submissions are rejected; exclusions reach the real recommendation filter |
| Reminder display | Closing does not write household data or complete a purchase; the same date and task set stays hidden across navigation; a changed due set is shown again; calendar does not link to itself |
| Calendar and stock | Named previous/next arrows change and restore periods without writes; compact stock count and capture actions remain; promotional, method and data-reset controls are absent |
| Shopping mission | Four matching navigation steps, persisted stages, stock checks, missing usage protection, list review, actual purchases, unbought outcomes, completed summaries and restarting without deleting purchase history |
| Planning and storage | Date forecasts, budget and hard exclusions, integer quantities, unmet demand, edit previews/cancel/Undo, database migration, atomic revision checks, stale-tab protection and aborted writes |
| Assistant and capture | Shared conversation viewer, retained question drafts, review before saving, safe escaping and stale reply protection; real bundled barcode decoding, receipt-image OCR, reviewed receipt parsing and atomic purchase saving |

The suite uses Node, JSDOM and fake-indexeddb. These cases do not establish physical camera compatibility, photographed-receipt accuracy or household prediction accuracy.

## Native-browser checks completed for v0.4.5

Checks used a separate local example household, leaving the public website's saved household untouched.

- Desktop viewport: **1280 × 720 px**. Confirmed compact stock heading, count badge and action row; removed sidebar/footer and method entries were absent.
- Dismissed the due banner, then navigated stock → calendar → preferences. The same reminder stayed hidden, including after saving a preference. Calendar had no redundant link to itself.
- Opened the preferred-brand dropdown, selected **Everyday Home**, observed its immediate summary, saved preferences and confirmed the same selection after rendering.
- Used calendar next and previous arrows and confirmed December 2026 → January 2027 → December 2026.
- Phone viewport: **390 × 844 px**. Checked the stock action grid, preference dropdown and calendar period controls. The preference dropdown measured **301 px** wide inside the content; document width was **375 px**, within the viewport. No page-wide horizontal overflow was observed.
- Calendar arrows also worked at the phone width. The temporary viewport override was reset after testing.
- No JavaScript console errors were recorded during these flows.

This pass covers the stated paths. Physical-camera permissions and photographed-receipt OCR were not repeated for this interface release. Earlier evidence remains in Git history and is not relabelled as new verification.

## Boundaries

- Conversation replies use local rules and saved household facts. No language-model backend, live retailer prices, cloud account, cross-device sharing or automatic orders/payments are implemented.
- Receipt OCR uses a real bundled local model. Recognition results require review. Product prices remain synthetic examples or dated user-reviewed snapshots.
- Reminder dismissal is display state for the current app session and the current date/task set. Reloading starts a new session; changed tasks or a new date can produce another reminder. It never confirms a purchase.
- The removed data panel does not clear records. The current interface does not expose JSON export, reset or full data deletion. Clearing browser site data can still remove local records.
- The mission retains the current or most recent trip, while purchase and stock history remain. A historical trip-list interface is not implemented.
- No measured savings, real user study, calibrated uncertainty, physical-camera certification or full accessibility audit is claimed.
- A passing build does not prove GitHub Pages deployment. Publication is checked against the uploaded source tree and served versioned application assets after merge.
