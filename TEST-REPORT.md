# NeedWise v0.1.3 verification

Date: 7 December 2026

This release updates the palette to warm yellow, leaf green, pink and blue. Layouts, planning behaviour and multi-tab protections are retained.

- `npm test`: **47 passed, 0 failed**, including the TypeScript build and existing storage, concurrency and UI regression coverage.
- Native-browser visual review: warm yellow page and hero backgrounds; green primary actions and selected navigation; yellow, pink and blue metric cards; stronger text contrast.
- All seven views checked at 375 px width: no full-page horizontal overflow.
- No browser JavaScript errors during the checked navigation.

The earlier native-browser interaction and migration checks for V0.1.2 are recorded below; they were not repeated as new manual tests for this colour-only update.

## V0.1.2 verification record

Date: 7 December 2026

## Automated checks

`npm test` runs the TypeScript build and Node tests against the generated website modules.

Result: **47 tests passed, 0 failed**.

The suite covers demand forecasts, budget constraints, optimisation, unit prices, calendar dates and exports, storage failures, inventory and preference forms, purchases, and data controls.

New coverage includes:

- Two stale pages saving the same revision: exactly one write commits.
- A stale preference edit cannot replace another page's newer inventory or activity.
- Cancelling a latest-data reload keeps the form draft. Confirming it loads current data; a later edit preserves the other page's changes.
- An idle page refreshes on focus, while an open editor keeps its draft and blocks a stale save.
- Version-1 saved records are preserved during the database upgrade. Old version-1 page code cannot reopen the upgraded database to write unchecked data.
- Normal resets check revisions. An explicit invalid-data reset cannot bypass checks on a newer, valid record.
- Overview category buttons open and save the matching inventory item.
- Preference sliders show their current value and persist only on form submission.

Storage and DOM tests use fake-indexeddb and JSDOM. They verify behaviour rather than native browser rendering.

## Native-browser checks

The built website was served locally under `/COMM2754-NeedWise/` and checked in the browser.

- Opened all seven views at widths of **375 px and 320 px**. No full-page horizontal overflow or missing category images was found. The inventory table and compact navigation have their own horizontal scrolling where needed.
- Checked the desktop dashboard, household hero image, category illustrations, card alignment and grouped navigation.
- Opened the inventory editor directly from a dashboard category card and saved a stock change.
- Used two tabs sharing native IndexedDB. One tab kept an unsaved budget draft while the other saved inventory. The draft remained visible, an explanatory conflict message appeared, and saving was blocked until loading the latest data. A subsequent budget save retained the other tab's inventory change.
- Used a preference slider with the keyboard and observed its displayed value update.
- Looked up `DEMO-05`, checked product details, and expanded the method explanation.
- No browser JavaScript errors were reported during the checked interactions.

The included Python/Playwright script was not rerun for this release. The native checks above were interactive checks, not a claim that every browser or device was tested.

## Remaining scope

The prototype uses fictional catalogue data and a rule-based optimiser. It has no live retailer integration, camera barcode decoder, cloud synchronisation, automatic ordering or background reminders. Browser data remains local to that browser and device. Reload old open pages after updating to v0.1.2.
