# NeedWise · COMM2754 prototype v0.1.3

NeedWise is an original, AI-assisted TypeScript prototype for planning household purchases from current stock, recorded usage, a budget and product preferences. It runs entirely in the browser, with no backend, API keys or runtime framework. The starting inventory, catalogue, prices, discount percentages, attributes and identifiers are fictional.

[Open NeedWise](https://cm1207557518-droid.github.io/COMM2754-NeedWise/)

## Quick start

1. Open **My inventory**, choose **Update**, and enter the actual stock and daily usage for a category. The dialog shows the measurement units. **Save changes** updates the forecast after the browser has saved the record.
2. Open **Preferences** to set the remaining planning budget, planning period, reminder lead time and fragrance preference. Save to recalculate the plan.
3. Open **Shopping plan** to see the proposed quantities, cost and buy-by dates. **Confirm purchased** records a purchase you have already made, adds the supplies to inventory and deducts their cost from the planning budget. It does not place an order.
4. Use **Product lookup** with a sample identifier such as `DEMO-05`, or select **Inspect** in the sample catalogue. Recommendations use the latest saved inventory and preferences.
5. Use **Export calendar (.ics)** in the shopping plan, then import the downloaded file into your calendar app. An empty plan produces an explanation instead of an empty file. Calendar notifications depend on your calendar app and its settings.
6. **Preferences → Export JSON** downloads a copy of the current data. This version does not have a JSON import screen. **Reset demo data** replaces local records only after confirmation.

Stock is a manually maintained snapshot; it is not automatically reduced as time passes. Record a new daily usage observation and update the actual stock as needed. Browser site data is local to that browser and device, and clearing it removes the records.

## V0.1.3: a warmer colour palette

- Warm yellow page and hero backgrounds, leaf-green primary actions, and distinct pink and blue cards make the dashboard more colourful.
- Text, selected states and borders use stronger contrast so the interface stays readable.
- The planning flow and safe multi-tab editing introduced in V0.1.2 are retained.

## V0.1.2: clearer screens and safer editing

- A calmer blue-grey palette, aligned card grids, a household illustration and six category illustrations give each screen a clear focus.
- The navigation groups planning, exploration and preferences. The stock → budget → plan steps are clickable, and page changes have a short transition that respects reduced-motion settings.
- Overview stock cards open the correct inventory editor. Preference sliders show their value before saving; detailed explanations are expandable.
- Multiple tabs can no longer silently replace newer saved changes. A stale form keeps its entries and asks you to load the latest data before continuing. Loading over a draft asks for confirmation.
- Idle tabs update when another tab saves. Returning to a tab also checks for changes, including browsers without cross-tab messaging.
- Existing V0.1/V0.1.1 records are retained. The database is upgraded in place to version 2, and older open pages cannot write through the previous storage code. Reload old pages after this update.
- Page templates live in `src/views.ts`, and actions live in `src/app.ts`. Source and styles use ordinary, readable formatting.

## V0.1.1 fixes

- Inventory submission no longer fails because a hidden field shadows the form's `id` property.
- Save success is shown only after the IndexedDB transaction commits. Failed saves keep the previous state and the entered form values for retry; controls and in-app navigation are paused during saving.
- Product lookup recalculates its explanation after inventory, preference, purchase and reset changes.
- Small-screen grid sizing is constrained, and purchase headings can wrap.
- Liquid unit prices use **per 100 ml**; counts use **per roll** or **per bag**, avoiding misleading prices rounded to £0.00.
- Buy-by dates round conservatively and use local calendar-day arithmetic across daylight-saving changes.
- Calendar export omits empty plans, keeps reminder alarms in the future, uses stable category/date identifiers and correctly escapes and folds calendar text.
- Invalid saved data is reported without silently overwriting it. The existing V0.1 database, store and record key are preserved.

See [CHANGELOG.md](CHANGELOG.md) and [TEST-REPORT.md](TEST-REPORT.md) for scope and verification.

## Run and develop

The compiled site is committed in `docs/`. To run it without installing development dependencies:

```bash
python -m http.server 8000 --directory docs
```

Open `http://localhost:8000`. Serve the files over HTTP; ES modules do not work reliably when opened directly from disk.

To edit and verify the TypeScript source, use Node.js 20 or later:

```bash
npm ci
npm test
```

`npm test` first runs strict TypeScript compilation, then the algorithm, formatting, calendar, storage and DOM integration tests. `npm run build` rebuilds without running tests. Commit the regenerated `docs/assets/` along with source changes, because Pages serves those compiled files.

TypeScript, JSDOM and fake-indexeddb are development dependencies only. JSDOM tests exercise DOM interactions and transaction behaviour with a simulated IndexedDB implementation; they do not verify native browser layout or calendar-app imports.

An additional native-browser regression script is included for an environment with Python, Playwright and Chromium available:

```bash
python -m pip install playwright==1.62.0
python -m playwright install chromium --only-shell
npm run build
npm run test:browser
```

The script uses an isolated browser profile and a local HTTP server under a repository-style subpath. It covers the seven views, form interactions, native IndexedDB failures and narrow viewport widths. `NEEDWISE_BROWSER_EXECUTABLE` can point to an existing compatible Chromium installation. See the test report for what was actually executed for this release.

## GitHub Pages publication

This repository includes the ready-to-serve site in `docs/`. The branch-based configuration is:

**Settings → Pages → Build and deployment → Deploy from a branch → main → /docs → Save**

Push the source and regenerated `docs/assets/` to `main`, then check GitHub's Pages deployment status. There is no custom deployment workflow in this repository. All application assets use relative paths so the site can run under `/COMM2754-NeedWise/`.

After deployment, **About & methodology** should display **Version 0.1.3**. If the browser is still displaying an older version, reload the page after the deployment has completed.

## Implementation

| File | Responsibility |
| --- | --- |
| `src/app.ts` | Forms, navigation, confirmed purchases, safe saves, cross-tab refresh and exports |
| `src/views.ts` | Readable HTML templates for the seven views |
| `build.mjs` | Compile TypeScript and give published files a shared release version |
| `src/engine.ts` | Exponentially smoothed demand forecasting, candidate generation, budget-constrained optimisation and the promotion baseline |
| `src/storage.ts` | Validated IndexedDB reads and writes that wait for transaction completion |
| `src/calendar.ts` | Calendar event dates, stable identifiers, alarms and iCalendar serialisation |
| `src/format.ts` | Comparable unit prices and local buy-by date labels |
| `src/data.ts` | Fictional catalogue and initial household |
| `tests/` | Algorithm, formatting, calendar, storage, DOM and optional browser regression checks |

The persistent database remains `needwise-v01`, object store `state`, key `household`. V0.1.2 upgrades its IndexedDB version to 2 without clearing existing records. Each saved state has a revision checked inside the same read/write transaction; a missing revision in an older record is treated as zero. Both normal updates and resets check the current revision. If saved data cannot be read or validated, the app shows the demo household for review with a warning and disables editing until a reload succeeds or the user explicitly confirms a reset.

## Scope and limitations

The agent is a transparent, rule-based optimiser, not an LLM. It does not provide camera barcode decoding, real product lookup, live retailer prices, cloud accounts, background reminders or automatic ordering. Calendar files must be imported by the user. Repeated exports use stable identifiers for the same category and planned date, but each calendar app determines whether imports update events or create duplicates.

The budget is the remaining planning budget, not a complete monthly accounting ledger. Forecasts are estimates. At most one SKU per category and 100 packs per SKU are considered. The product ingredients and attributes are fictional and do not provide a health or safety assessment. Algorithm comparisons use synthetic data and do not establish real-world savings or retailer behaviour.

For coursework, review and adapt the implementation, add the required course readings and your own critical reflection, test on the devices used for the demonstration, and disclose AI assistance according to the module's rules. Keep claims aligned with the implemented features and recorded test results.
