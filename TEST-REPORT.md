# Verification — V0.1.1

This report covers the stability update based on repository commit `044b603b002f3cc88d5db44f79436fcf9f15b504`. It distinguishes executed checks from additional browser verification that still needs a supported environment.

## Executed checks

Command: `npm test` (strict TypeScript compilation followed by Node's test runner).

**Result: 34 tests passed, 0 failed, 0 skipped.**

| Area | Tests | Verified behaviour |
| --- | ---: | --- |
| Forecast and optimisation | 6 | Conservative buy-by rounding, smoothed usage, sufficient stock, budget and explicit product constraints, zero usage, agreement with exhaustive search |
| Calendar serialisation | 6 | Empty/unfunded plans, stable category/date identifiers, future alarms for same-day exports, local 09:00 for future days, both UK daylight-saving transitions, text escaping and UTF-8 line folding |
| Display formatting | 4 | Liquid prices per 100 ml, singular count units, sub-penny display, local calendar dates across daylight-saving changes |
| Persistence | 9 | Existing V0.1 database compatibility, commit-before-success, abort after a successful request, failed reads, malformed data preservation, synchronous errors, blocked opens and invalid write rejection |
| DOM integration | 9 | Inventory save/reload/cancel/validation, lookup refresh, preference and reset changes, purchase confirmation/cancellation, delayed and aborted saves with retry, hash navigation during saving, read-only recovery, JSON and calendar downloads |

The DOM checks execute the compiled application code with JSDOM and fake-indexeddb. They use the actual application storage handlers; only browser APIs that JSDOM does not implement, such as dialog display and file-download navigation, are shimmed. Save timing and failure tests hold or abort transactions after a successful `put` request. They verify that success is not shown early and a failed transaction preserves the last committed data and form input.

Compiled publication files are rebuilt in `docs/assets/` by the test command.

## Native browser verification

`tests/browser_smoke.py` contains 11 native-browser checks covering form actions, reload persistence, seven routes, JSON/calendar downloads, viewport widths of 1280, 768, 375 and 320 pixels, and delayed/aborted native IndexedDB transactions in isolated browser contexts.

**These browser checks were not executed successfully in this work environment.** The environment had no usable Chromium binary; the official Playwright browser download returned HTTP 403. The separate cloud browser could not reach the local development server. The Python test file was syntax-checked, but that is not a browser pass.

Mobile overflow corrections are implemented, but visual rendering on actual desktop/mobile browsers, keyboard focus behaviour, and imports into real calendar apps remain manual verification items. Stable event identifiers do not guarantee that every calendar app will deduplicate repeated imports.

## Release checks

After pushing and after the GitHub Pages deployment finishes:

1. Open the published site and check **About & methodology → Version 0.1.1**.
2. Update one inventory category, save and reload. Confirm the value remains stored.
3. Inspect a demo product, change the related inventory or fragrance preference, then return to lookup and confirm the explanation updates.
4. Review shopping at a narrow viewport; navigation and wide tables may scroll internally while the page should fit the viewport.
5. Export a nonempty calendar and import it into the intended calendar app. Confirm its event dates and alert settings.

Publication and live-site checks must be confirmed from the actual deployment; local tests alone are not evidence that Pages has updated.
