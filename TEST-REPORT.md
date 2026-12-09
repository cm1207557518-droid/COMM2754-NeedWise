# NeedWise v0.4.14 verification

Date: 9 December 2026

## Current release scope

v0.4.14 applies targeted review-report fixes: capture planning focus before controls are disabled and restore it after saving, show the confirmed shopping date read-only while shopping, reject stale date-form submissions, and preview the candidate list using the same calculation as confirmation. The three clickable tabs were already present in the v0.4.13 published assets and remain intact. The three new fixes passed source-and-diff semantic recheck; the tab finding was confirmed already resolved. Nine regression cases were added but not executed. This review-driven repair did not run tests, compilation or lint commands. Release assets are copied from source with the release import version; this packaging step is not a test result.

## Previous release evidence

The results below belong to v0.4.13 or older releases, not to the new v0.4.14 fixes.

This release turns the planning tracker into three clickable, in-page tabs. Only the selected panel is visible, with the existing green highlight indicating selection and separate ticks indicating completed steps. Tabs support clicks, arrow keys, Home and End; switching does not save household data or destroy unsaved date, budget or note inputs. The date form is available in the first tab, all stock checks are grouped in the second, and the saved list, active purchases or completed result appear in the third. Opening the review tab cannot bypass unfinished checks. The complete Node suite passed **207 tests with 0 failures and 0 skipped**.

The 13 mission UI cases include five new tab regressions and expanded saved-stage/conflict assertions. They cover ARIA tab/panel relationships, a single visible panel, keyboard focus, draft preservation across clicks and saves, selection independent of completion, invalidated stock checks and updated-list confirmation. The GUI testing entry was loaded, but the current runtime does not expose the execution agent required by that workflow. No real-browser visual or mobile-layout pass is claimed for v0.4.13; the checks below remain historical evidence only.

The earlier v0.4.7 release removed the two redundant Household stock and Shopping list buttons from the bottom of Plan this shop, together with their unused divider styling. Sidebar and shared-header navigation remain.

The retained v0.4.6 interface has one main stock table with one Update button per essential. The duplicate stock-card grid and three external action shortcuts are removed. Update opens a card-style editor whose action dropdown selects purchase, low-stock estimate or recount; advanced settings, use/disposal and deletion sit inside More options. Scan a product and Record a receipt open native dialogs over the current page. The Product & receipt hub has two clear launch cards and a catalogue. The essential editor and both capture dialogs have a top-right close control. Business pages use one shared title and compact step navigation instead of repeated headings and dividing lines. The homepage's large illustrated welcome area, palette, planning rules, barcode decoder and receipt OCR remain.

## Automated checks

The final production build and complete Node suite passed **207 tests with 0 failures and 0 skipped**. The seven cases introduced in v0.4.6 continue to cover capture dialogs, resource cleanup, draft preservation and shared page headings. The retained stock-update case also checks one table, one row action, the card summary, internal mode switching and correct purchase/recount writes. Existing capture/navigation cases remain in the suite.

| Area | Checked behaviour |
| --- | --- |
| Planning tabs | Click and keyboard selection, one visible panel, separate completion status, retained form drafts, blocked premature preparation/shopping and saved-date reconfirmation |
| Capture dialogs | Opening scanner/receipt keeps the current route and writes nothing; closing/reopening keeps edited receipt rows; lookup, photo and manual fallbacks remain |
| Resource lifecycle | Close and Escape stop fake camera tracks and OCR workers; late recognition results cannot change retained text or product details |
| Save and drafts | Reviewed receipts save atomically; unsent assistant questions remain; changed background preference fields, checkboxes, draft budget and range/output values survive refresh without being applied as saved preferences |
| Conflict and closing | Another tab's save preserves the open receipt draft and blocks stale purchase writes; essential editor's X remains usable during a conflict; closing does not change committed data |
| Inventory overview | One visible stock table, no duplicate grid, one Update per row, correct selected card, three internal action modes and non-stacked advanced editors |
| Header | Six business pages have one shared h1; manual navigation belongs to that header; the essential editor closes from its top-right control without saving |
| Retained functionality | Catalogue dropdown matching, forecasts, budgets, shopping mission stages, review before saving, actual purchases, calendar navigation/export, atomic database revisions, barcode pixels and real bundled receipt OCR |

The suite uses Node, JSDOM and fake-indexeddb. Camera/OCR cancellation cases use controlled fakes; actual decoder and bundled OCR fixture tests also remain. Passing these cases does not certify physical camera compatibility, photographed-receipt accuracy or prediction accuracy.

## Native-browser checks completed for v0.4.7

On the separate local example household, the bottom `.mission-setup-links` container and its two button labels were absent. The inventory/shopping sidebar entries and Step 3 / Next: Review & shop header navigation remained. The active trip's existing ready-state controls were retained. The actual module URL used `?v=0.4.7`, and no browser JavaScript errors were recorded. No household save, purchase or reset was performed.

The earlier detailed interface checks below were performed for v0.4.6 and are retained as historical evidence; they were not repeated or relabelled for this small release.

## Native-browser checks completed for v0.4.6

Checks used a separate local example household. No public household records were modified.

- At **1280 × 720 px**, inventory showed one main table with six rows and exactly one Update per row, with no duplicate stock grid. The compact shared header contained title, back link, step and next action in one header area. Duplicate opening headings and the extra divider were absent.
- Row Update opened the correct illustrated stock card (Toothpaste: 35 ml and about 11 days). Its internal purchase mode showed pack count/price and hid remaining-stock fields; low/recount switched within the same popup. More options → Edit essential settings closed the stock popup before opening precise editing. Closing used no Save.
- Inventory Scan a product opened the scanner dialog without changing `#inventory`. Manual lookup of `DEMO-01` displayed the matching product inside it. Closing returned to the same stock page.
- Record a receipt opened its own dialog on the same route. Pasted receipt text produced review rows; Escape and reopening retained the text and draft rows. No purchase confirmation was used in this browser check.
- The essential editor's top-right X closed an unfinished item without changing the route or recording it.
- At **390 × 844 px**, the scanner dialog measured **343 × 812 px**, within the viewport. Its top-right close control was visible and measured **40 × 40 px**. Document width was **375 px**, with no page-wide horizontal overflow.
- The phone stock table was **740 px** wide inside a **337 px** horizontal scrolling wrapper; the page itself did not overflow. Its stock-update dialog measured **343 × 812 px**, with a visible **40 × 40 px** close control and no internal horizontal overflow.
- The phone tool hub displayed the two separate launch cards and one shared heading. The temporary viewport override was reset after checking.
- No browser JavaScript errors were recorded during these checked flows.

These checks describe the stated paths, not every browser, device or input. Physical-camera permissions and photographed-receipt OCR were not repeated for this interface release. Earlier evidence remains in Git history and is not relabelled as fresh verification.

## Boundaries

- Opening and closing capture stays on the current page. From another page, Record this purchase can still enter the inventory purchase editor; the existing unsaved-form confirmation protects background edits.
- Capture draft retention lasts while that page's DOM remains. Confirming navigation away can discard unsaved capture drafts. Recognition alone never records a purchase.
- Conversation replies remain local rules/static demonstrations. There is no language-model backend, live retailer price lookup, cloud household sharing or automatic ordering/payment.
- Receipt OCR uses a real bundled local model. Recognition rows, units, dates and GBP amounts require review. Product prices remain synthetic examples or dated user-reviewed snapshots.
- Existing storage, budget and mission limits remain. Clearing browser site data can remove records; cross-device sync and historical trip-list UI are not implemented.
- No measured saving, real user study, physical-camera certification or full accessibility audit is claimed.
- Publication is verified against the checked source tree and the actual served versioned assets after merge. A local build or upload alone does not prove GitHub Pages is current.
