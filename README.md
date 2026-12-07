# NeedWise · COMM2754 prototype v0.2.0

NeedWise helps a household see when everyday supplies may run out, compare a purchase plan and decide what to buy or skip. It is a browser-only, rule-based planning prototype written in ordinary JavaScript, HTML and CSS. No household account or backend is required. The starting inventory and the six-category, 18-product catalogue are synthetic.

[Project website](https://cm1207557518-droid.github.io/COMM2754-NeedWise/)

## Try the main flow

1. Open **My inventory**. Add an essential, or update an existing one with its actual amount, unit, snapshot date, initial daily usage and safety stock. Daily usage is for the whole household.
2. Use **Record use / purchase** to record a purchase, measured use, discarded stock or a correction. A correction sets the measured total; a use event reduces recorded stock and supplies a dated consumption observation. The stock history keeps the before/after amounts and any note.
3. Open **Preferences**. Set the monthly limit and remaining planning budget, household size, planning horizon, usual shopping day and shopping interval. Add firm brand/ingredient exclusions and softer brand/packaging preferences. Save to recalculate.
4. Try a dated travel or visitor scenario. A multiplier of `0` pauses predicted use; `1.5` means 50% more use. The consumption calendar and purchase gaps update from the saved scenario.
5. Open **Shopping plan** and compare **Lowest cost**, **Preference first** and **Minimal waste**. Expand the candidate explanations, change their sort order, edit the product/count/date, postpone a purchase or skip it. A manual choice reserves budget before the remaining suggestions are recalculated.
6. Open **Consumption calendar**. Switch between day, week and month, select a date and inspect the forecast for an essential. The planned-refill view is a scenario: a planned purchase changes the simulated future, but only **Confirm purchased** changes actual records.
7. Use **Product lookup** to start the camera, upload a barcode photo or enter a code manually. `DEMO-01` is a sample local identifier. If a real code is unknown, add its product details manually and link it to an essential. Review any prefilled purchase details before saving a stock event.
8. **Preferences → Export JSON** downloads the local records. There is no JSON import screen. **Delete my local data** clears the household after confirmation; **Reset demo data** replaces it with the sample household after confirmation.

**Last recorded stock and estimated stock have different meanings.** The recorded amount is a factual snapshot. Estimated stock subtracts predicted consumption since its date; it is not a sensor reading. Check the actual amount before shopping and record a correction when needed. Unknown past stock is not presented as a measured fact.

## P0 features in this version

| Area | Behaviour |
| --- | --- |
| Household preferences | Monthly cap and remaining allowance, household size, shopping rhythm, hard exclusions, soft preferences, four normalised weights and three optimisation modes |
| Inventory | Add, edit and delete essentials; dated purchase/use/discard/correction records; safety stock; nonnegative amounts; retained stock history |
| Forecasting | Dated consumption observations and exponential smoothing; daily/weekly/monthly demand; 7/30-day purchase gaps; predicted depletion, stock status and data-confidence labels; dated routine changes |
| Local barcode recognition | Camera and uploaded-image decoding for EAN-13, EAN-8, UPC-A, UPC-E and QR, with manual-code and manual-product fallbacks |
| Purchase decisions | Integer pack counts within the available budget, visible unmet needs, candidate scores and exclusion reasons, sorting, alternative products, quantity/date edits, postponement and rejection |
| Consumption calendar | Day/week/month views, date selection, predicted remaining amounts, optional planned refills, editable tasks and due/overdue reminders while the app is open |
| Local data | Validated IndexedDB persistence, legacy-data migration, revision checks against stale tabs, JSON export and confirmed deletion/reset |

The warm yellow, green, pink and blue design, illustrations, grouped navigation and reduced-motion-aware transitions remain. There are eight main views, including the new calendar.

The **monthly cap** counts recorded purchase costs in that calendar month. The **remaining planning budget** is a separate allowance reduced when purchases are recorded; moving to a new month does not automatically refill that allowance. A purchase must fit both remaining amounts. This is a planning tool, not a complete financial accounting system.

Due tasks are checked on opening the app, returning to it and periodically while it remains visible. Closing the app stops its checks. The optional `.ics` export must be imported into a calendar app; that app controls notification delivery and repeat-import behaviour.

## Run and develop

The ready-to-serve site is committed in `docs/`. To run it without installing development dependencies:

```bash
python3 -m http.server 8000 --directory docs
```

Open `http://localhost:8000`. Serve the files over HTTP rather than opening an HTML file directly from disk. Camera access needs HTTPS or a browser-trusted localhost origin; photo upload and manual entry remain alternatives when camera access is unavailable.

To edit and verify, use Node.js 20 or later:

```bash
npm ci
npm test
```

`npm run build` checks the syntax of the ordinary JavaScript source and copies it to `docs/assets/`, adding a shared release version to module and stylesheet references. There is no TypeScript compiler or runtime framework. `npm test` runs that build and the Node regression suite. JSDOM and fake-indexeddb are development-only dependencies; their tests check behaviour rather than native browser rendering.

Commit source changes together with the regenerated `docs/assets/`. The optional barcode decoder lives in `docs/vendor/`; keep its JavaScript, WebAssembly binary and license files together. No CDN is required during scanning.

## How the code is organised

| File | Responsibility |
| --- | --- |
| `src/app.js` | Navigation, forms, safe saves, scanner lifecycle, cross-tab refresh and user actions |
| `src/engine.js` | Date-aware stock prediction, hard filters, weighted explanations and budget-constrained optimisation |
| `src/household.js` | Stock events, purchase budgets, manual plan choices and task lifecycle |
| `src/storage.js` | Validation, legacy migration and atomic IndexedDB revision checks |
| `src/views.js` and `src/ui.js` | Overview, lab, methodology and shared display helpers |
| `src/inventory-view.js`, `preferences-view.js`, `shopping-view.js`, `calendar-view.js`, `lookup-view.js` | Templates for the main planning screens |
| `src/scanner.js` | Local camera/photo decoding and camera cleanup |
| `src/calendar.js` | iCalendar dates, alarms, escaping and stable identifiers |
| `src/data.js` and `src/format.js` | Synthetic catalogue and display formatting |
| `build.mjs` and `tests/` | Syntax/copy build and automated regression checks |

The existing database name `needwise-v01`, store `state` and key `household` are retained. IndexedDB version 3 blocks old page code from writing through the previous schema. Legacy records are migrated without discarding their stock or activity; dated fields are added without inventing past consumption records. A revision comparison and the write happen inside one transaction. A stale editor keeps its draft and requires an explicit load of the latest data before saving again. Invalid stored data is left untouched until a confirmed reset.

## Publication

GitHub Pages serves `main` → `/docs` for this repository. The public URL stays the same. After pushing the source and ready-to-serve assets, check GitHub's deployment result and then verify **Version 0.2.0** in **About & methodology**. The test report records verification of the local build; deployment needs its own check. Relative asset paths support the `/COMM2754-NeedWise/` project subpath.

## Scope and evidence

The runtime agent uses explicit rules and calculations. It does not call an LLM, an external product database or retailer pricing services. The six starting categories and 18 products, brands, prices, discounts and environmental/ingredient attributes are fictional; manually added products are user-entered data. Barcode decoding is real, while catalogue matching remains local. Ingredient exclusions and `Match / Conflict / Unknown` labels do not establish allergy, medical or product-safety suitability.

There is no cloud synchronisation, automatic ordering or closed-app push notification. Browser data belongs to that browser and device; clearing site storage removes it. The optimiser considers one product per essential and at most 100 packs per product. Forecast confidence labels describe available observations, not statistically calibrated probability intervals.

[TEST-REPORT.md](TEST-REPORT.md) separates automated tests, interactive browser checks and checks not performed. No user study, measured real-world saving or held-out forecast-error report is claimed. For coursework, add your course readings, personal reflection and required AI-assistance disclosure, and test on the devices used for your demonstration.

Barcode decoding uses [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) and [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp). Sources, versions, checksums and licenses are recorded in [docs/vendor/README.md](docs/vendor/README.md). The visual-asset record is in [docs/images/README.md](docs/images/README.md). Code and some visual assets were developed with AI assistance; that does not imply an AI model runs in the app.

See [CHANGELOG.md](CHANGELOG.md) for earlier releases.
