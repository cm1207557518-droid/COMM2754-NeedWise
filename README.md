# NeedWise · COMM2754 prototype v0.3.0

NeedWise turns a household stock check into a small, explainable shopping decision: **what needs a refill this time, what can wait, and what is already enough**. It is written in ordinary JavaScript, HTML and CSS and runs in the browser. No household account, backend or paid AI key is needed.

[Open the website](https://cm1207557518-droid.github.io/COMM2754-NeedWise/) · [中文逐页使用说明](START-HERE-ZH.md) · [PRD V1.1](PRD-V1.1.md) · [PRD PDF](output/pdf/NeedWise_COMM2754_PRD_V1.1.pdf)

The six starting essentials and 18 catalogue products, prices and discounts are synthetic. Your own stock, purchases and reviewed receipt products are stored separately in the current browser. The site does not fetch live retailer prices.

## What changed in v0.3.0

- **A useful starting point:** set up a few essentials using a pack size and a rough remaining proportion. The weekly home page groups decisions around the next shopping visit, with a quick date and budget check.
- **Less inventory maintenance:** “I bought some”, “Running low” and “Check what is left” handle common updates. Precise editing, dated consumption records and stock history remain available under expandable details.
- **Consequences before commitment:** changing a product, pack count, date, postponement or skipped purchase shows the current and proposed cost, demand coverage, extra stock and predicted shortage days. Cancel keeps the saved plan. The latest saved task edit offers Undo until another save invalidates it.
- **Purchases without retyping every field:** camera/photo barcode decoding and an optional English/Simplified Chinese receipt OCR assistant run locally. Pasted receipt text also works. Review the selected rows, units, dates and GBP line totals before saving them together. Reviewed, evenly priced products can optionally be remembered as local catalogue options.
- **Routine changes in fewer steps:** supported Chinese and English phrases prefill a dated travel/visitor scenario. This is a local rule shortcut, followed by review and **Add scenario**, rather than a language model conversation.

The warm yellow, green, pink and blue layout uses illustrations, cards and grouped navigation across eight views. See the Chinese guide for each page's controls and a complete example.

## Eight views and their jobs

| View | Main use |
| --- | --- |
| Your week | Set up the household; check the next shopping date and allowance; review “refill this shop / can wait / already enough” groups |
| My inventory | Make a quick stock update; add an essential; open precise records and purchase/use/discard/correction history |
| Shopping plan | Compare Lowest cost, Preference first and Minimal waste; inspect candidates; preview edits, postpone or skip; confirm an already-made purchase |
| Consumption calendar | Select a day, week or month; compare recorded facts with forecasts and optional planned refills; inspect predicted shortage risk and tasks |
| Product & receipt | Scan a code or photo; enter an unknown product manually; read a receipt photo or paste text, review rows, and record selected purchases |
| Algorithm lab | Compare the NeedWise and promotion-first rules on the same inputs using spending, coverage, unnecessary purchases and excess stock |
| Preferences | Set household rhythm, budgets, hard exclusions, soft preferences and weights; save routine changes; export or delete local data |
| About & methodology | Read the purpose, calculation method, data sources and limitations |

## Records, predictions and budgets

A **recorded snapshot** is what was entered through a measurement or stock event. A rough proportion is explicitly labelled approximate. **Estimated today** subtracts predicted use since the snapshot date. Planned purchases affect a scenario until confirmed; they are not recorded stock. Predicted shortage days include partial shortages within the selected planning period and are not observed missed-use events.

The **monthly budget limit** counts recorded purchase costs in that calendar month. The **remaining planning budget** is a separate allowance reduced by recorded purchases. Moving into a new month does not refill that allowance automatically. A purchase must fit both applicable limits. Purchases are saved with stock and budget changes together; invalid or conflicting edits do not partially update the household. Dates earlier than an essential's latest stock event are blocked to prevent an old receipt from rewriting a newer stock snapshot.

Hard brand, fragrance and ingredient exclusions are applied before ranking. Unknown ingredient or fragrance data cannot establish a match. Preference scores and `Match / Conflict / Unknown` labels are not allergy, medical or product-safety advice.

## Local recognition and privacy

The receipt assistant uses an actual **Tesseract.js OCR model**, with English and Simplified Chinese data hosted alongside the site. It recognises image text; a small parser then prepares candidate purchase lines. It can misread names, prices, dates and quantities. It neither queries an external catalogue nor supplies missing pack sizes as established facts. Unresolved fields need manual review, unrelated lines can be deselected, and a confirmation checkbox is required. All selected rows are validated on a draft and written once; one invalid row prevents the entire receipt save. The optional local-product checkbox remembers eligible reviewed unit prices, not live prices.

Photo reading can be cancelled and stops when its page is left. If the model cannot load or a photo is unclear, paste or edit the text and continue manually. The language shortcut recognises explicit supported dates/durations and multipliers; ambiguous phrases require clarification in the form. Neither feature automatically saves household data.

Images are processed on the device, without a cloud OCR or LLM request. The first recognition loads model assets from this site's host. Barcode matching uses only the bundled and user-entered local catalogue. Camera access requires permission and HTTPS or a trusted localhost origin; image upload and manual entry are alternatives. No new app is needed.

Records belong to this browser and device. JSON export is available; there is no JSON import interface or cross-device sync. Clearing browser site data removes local records. A stale tab keeps its editing draft and requires an explicit load of the latest data before another save; revision validation and the write happen in one IndexedDB transaction.

## Run and develop

The ready-to-serve site is in `docs/`. To open it locally without development dependencies:

```bash
python3 -m http.server 8000 --directory docs
```

Visit `http://localhost:8000`. Serve over HTTP instead of opening the HTML file directly. For editing and verification, use Node.js 20 or later:

```bash
npm ci
npm test
```

`npm run build` checks plain JavaScript syntax and copies source modules into `docs/assets/`, with a shared release version on module and stylesheet references. There is no TypeScript compiler or runtime framework. `npm test` runs the build and Node regression suite; JSDOM and fake-indexeddb are development-only tools. Tests of browser-like behaviour do not establish physical camera compatibility or phone OCR speed.

| Source | Responsibility |
| --- | --- |
| `src/app.js`, `src/experience.js` | Navigation, forms, recognition lifecycle, drafts, safe saves, previews and Undo |
| `src/engine.js`, `src/planning.js` | Dated forecasts, filters, scores, budget optimisation, weekly grouping and task-impact calculations |
| `src/household.js`, `src/quick-entry.js` | Stock events, purchase budgets, task lifecycle, setup and quick stock changes |
| `src/storage.js` | Validation, migration and atomic IndexedDB revision checks |
| `src/*-view.js`, `src/views.js`, `src/ui.js` | Page templates and shared display helpers |
| `src/scanner.js`, `src/capture.js`, `src/calendar.js` | Local barcode decoding, receipt OCR/rule parsing and iCalendar export |
| `src/data.js`, `src/format.js` | Synthetic catalogue and number/price formatting |
| `build.mjs`, `tests/`, `docs/` | Build, regression checks and published assets |

Commit source changes together with regenerated `docs/assets/`. Keep the barcode and OCR assets with their licenses in `docs/vendor/`. Their runtime does not require a third-party CDN. Existing local records are migrated; a migration does not invent historical consumption observations.

## Publication and scope

GitHub Pages serves `main` → `/docs`. After publishing, check GitHub's deployment result and **Version 0.3.0** in **About & methodology**. A local build or uploaded file is not evidence that the public deployment has completed. Relative asset paths support the `/COMM2754-NeedWise/` project subpath.

Due tasks are checked when opening or returning to the app and periodically while it stays visible. Closing the page stops those checks. `.ics` export downloads current purchase tasks for manual import into an existing calendar; that calendar controls reminders and repeat imports.

This is a coursework planning prototype. It does not order products, run closed-page push notifications, fetch external product/ingredient databases, provide PWA offline installation or use an LLM agent. The optimiser considers at most one product per essential and 100 packs per product. The Algorithm lab has **two** strategies; it is a controlled synthetic comparison, not evidence of retailer behaviour or real savings. Forecast confidence labels describe available observations rather than calibrated probability intervals.

[TEST-REPORT.md](TEST-REPORT.md) separates automated, interactive and unperformed checks. No user study, measured household saving or held-out forecast-error result is claimed. [PRD-V1.1.md](PRD-V1.1.md) traces the implemented changes to the original PRD and retains unfinished P1/P2 work. Add the course readings, personal reflection and required AI-assistance disclosure for your submission.

Barcode recognition uses [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) / [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp); receipt recognition uses [Tesseract.js](https://github.com/naptha/tesseract.js). Local versions, provenance and licenses are in [docs/vendor/README.md](docs/vendor/README.md) and [docs/vendor/ocr/README.md](docs/vendor/ocr/README.md). The visual record is in [docs/images/README.md](docs/images/README.md). Source code and some visuals were developed with AI assistance.

See [CHANGELOG.md](CHANGELOG.md) for release history.
