# Changelog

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
