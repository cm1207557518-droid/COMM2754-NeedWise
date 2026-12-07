# Changelog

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
