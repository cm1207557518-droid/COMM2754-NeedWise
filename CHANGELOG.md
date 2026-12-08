# Changelog

## 0.3.0 — 2026-12-08

### Easier household planning

- Add a lightweight setup flow for a small set of essentials, pack sizes, full/half/quarter/low remaining stock, household size, budgets and the next shopping date. Preserve existing amounts by default; merge selected essentials or explicitly confirm replacement while retaining stock history.
- Make the homepage a weekly refill decision list: buy at the next shop, wait until later, or skip while sufficient stock remains. Changing the shopping date and budget updates the groups and comparison.
- Add quick Bought, Running low and Recount actions. Label approximate snapshots separately from measured recounts; actual purchases update stock and budgets through the event ledger. Keep the detailed editor available for precise records.
- Preview product, quantity, date, skip, postpone and restore changes before applying them. Compare cost, demand coverage, extra stock and possible shortfall; block invalid plans and allow the latest saved plan edit to be undone.
- Add short usage guidance to each page and retain the warm yellow, green, pink and blue visual theme.

### Local capture and data protection

- Bundle a real local OCR model for receipt-photo recognition and provide editable receipt-text entry. Review selected items, pack units, counts, dates and GBP totals before saving all selected purchases together. Unknown items need manual completion; unknown ingredient, fragrance and packaging attributes remain unknown.
- Optionally remember reviewed receipt items as local product choices. A validation error, insufficient budget or storage conflict leaves the previous household records unchanged.
- Add a rule-based sentence shortcut for supported routine changes, such as travel or visitors. It fills editable scenario fields and saves only after confirmation; it uses no LLM or cloud service.
- Upgrade the local database to version 4 while retaining existing records. Extend stale-tab protection and draft preservation to setup, quick stock, weekly planning, receipt text/review and plan previews.

### Verification

- Pass **143 automated tests, 0 failed**, with `npm test` on 8 December 2026, including the new experience flows and retained planning, storage, barcode and multi-tab regression coverage.
- Complete targeted native-browser checks for weekly grouping, a detergent date-change preview with increased shortfall, Save plan and Undo, setup cancellation, and the inventory page/quick dialog at 375 px. Keep older full-page and barcode browser checks as historical evidence in TEST-REPORT.md; a new full eight-page or hardware-camera pass is not claimed.
- Recognise the generated two-item receipt fixture in the native browser and show editable review rows at 375 px; keep real receipt-photo accuracy and physical-camera testing separate from this check.

## 0.2.0 — 2026-12-07

### P0 planning features

- Add arbitrary household essentials with units, safety stock, dates, priority and dated usage observations; retain a before/after ledger for purchases, use, discard, corrections and deletion.
- Separate actual recorded stock from date-based estimated stock; include safety stock, data-confidence labels, 7/30-day purchase gaps, daily/weekly/monthly demand and travel/visitor multipliers.
- Add household size, monthly and remaining budgets, regular shopping days/intervals, preferred/excluded brands, ingredient exclusions, packaging preferences and four normalised weights with an all-zero fallback.
- Add Lowest cost, Preference first and Minimal waste modes while retaining budget, demand and urgency constraints.
- Show candidate rankings, scores, weighted contributions and Match/Conflict/Unknown reasons. Add sort controls and the ability to change products, quantities and dates or reject and restore suggestions.
- Add a day/week/month consumption calendar with date selection, estimated remaining stock, optional planned-refill scenarios and editable/postponed/cancelled/completed purchase tasks.
- Check due and overdue tasks when the app opens, regains focus and while it stays visible. Export the edited task dates to iCalendar; no closed-app push delivery is claimed.
- Decode EAN-13, EAN-8, UPC-A, UPC-E and QR from camera frames and uploaded images with a locally bundled ZXing-C++ WebAssembly decoder. Add manual product entry for unknown codes and reviewable purchase recording.
- Keep the warm yellow, green, pink and blue palette and expand navigation to eight views.

### Persistence and development

- Upgrade the existing IndexedDB database to version 3, migrate older records, support an empty inventory and preserve atomic revision checks and unsaved-draft conflict handling.
- Add JSON export and confirmed deletion of local household data alongside the demo reset.
- Convert the source to ordinary JavaScript modules and remove the TypeScript dependency/configuration. The build checks syntax and copies versioned modules for GitHub Pages.
- Expand the automated suite and interactive browser checks. Record the completed checks and limitations in TEST-REPORT.md; keep real hardware-camera testing and user studies separate from simulated tests.
- Bundle decoder versions, source references and MIT/Apache-2.0 license files locally.

## 0.1.3 — 2026-12-07

- Refresh the colour palette with warm yellow, leaf green, pink and blue.
- Strengthen text, card borders and selected-state contrast.
- Keep existing layouts, interactions and multi-tab protections.

## 0.1.2 — 2026-12-07

- Prevent stale tabs from replacing newer inventory, preferences or activity using a revision check and write in one IndexedDB transaction.
- Preserve an interrupted form draft, offer an explicit latest-data action, and confirm before replacing unsaved entries.
- Notify other tabs after successful saves; check again on focus and visibility changes.
- Upgrade the database to version 2 without deleting old records, preventing old version-1 page code from bypassing the protection.
- Replace the dense green layout with aligned blue-grey cards, category illustrations, a household hero image, grouped navigation and a three-step planning flow.
- Add live preference slider values, direct inventory-card editing, expandable explanations and reduced-motion-aware page transitions.
- Split page templates from actions and format the TypeScript and CSS for easier reading.
- Add regression coverage for concurrent tabs, legacy records and the new controls.

## 0.1.1

Stability update for the existing browser-only prototype.

### Fixed

- **Inventory save:** renamed the hidden category identifier and dispatches form submissions using the HTML `id` attribute, avoiding named-field property shadowing.
- **Persistence feedback:** waits for the IndexedDB transaction to complete before updating visible state or showing success. Failed writes retain the previously saved state and the edited form for retry.
- **Interaction during saving:** temporarily disables conflicting controls and protects the inventory dialog from escape or hash-navigation changes during a write.
- **Stored-data recovery:** rejects malformed existing records without overwriting them. An explicit, confirmed reset is required before replacing unreadable records.
- **Product lookup:** stores the selected product identifier and derives explanations from the latest inventory and preferences rather than cached HTML.
- **Responsive layout:** constrains the mobile grid and allows purchase headings and action rows to wrap.
- **Unit prices:** compares liquids per 100 ml and countable supplies per roll/bag, with a meaningful display for sub-penny values.
- **Buy-by dates:** rounds down to avoid recommending a day after supplies run out and uses local calendar-day arithmetic across daylight-saving changes.
- **Calendar exports:** avoids empty downloads, schedules same-day alarms in the future, preserves stable category/date event identifiers, and escapes and folds calendar content correctly.

### Development and documentation

- Added a pinned dependency lockfile and made `npm test` compile before running the regression suite.
- Added calendar, formatting, storage and DOM tests plus an optional native-browser regression script.
- Updated the usage guide, publication instructions and verification report to reflect the actual implementation.

### Compatibility

- Keeps the existing database `needwise-v01`, object store `state`, key `household`, and the static GitHub Pages `docs/` directory.
- Adds no runtime dependencies, backend services, credentials or automatic orders.
- Calendar import behaviour remains dependent on the chosen calendar app.
