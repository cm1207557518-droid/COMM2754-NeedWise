# NeedWise · COMM2754 prototype v0.1

An original, AI-assisted, local-first TypeScript prototype for need-driven household purchasing. This first milestone has no runtime framework or dependencies, no backend and no secret API keys. All starting inventory, prices, discount percentages, product attributes and identifiers are fictional. No real-world savings or safety claims are made.

## Run and develop

The compiled site is committed in `docs/`. Serve it via HTTP (for example `python -m http.server 8000 --directory docs` and open `http://localhost:8000`). Do not open it via file:// because browser modules require HTTP. Use `npm install` and `npm run build` to rebuild from `src/`; run `npm test` to test the compiled algorithm. Commit the updated `docs/assets/` after editing TypeScript. 

## Publish on GitHub Pages

Create an independent public repository named `COMM2754-NeedWise`. Upload the contents of this folder, not the enclosing folder. Two alternatives:

- Simple: Settings → Pages → Deploy from a branch → `main` → `/docs` → Save. This requires no Actions workflow or npm install; the compiled site is ready.
- CI: ensure `.github/workflows/deploy.yml` is committed. Settings → Pages → Source: GitHub Actions. Actions → Publish NeedWise → Run workflow. The workflow runs tests and deploys `docs/`.

Use only one publishing source. All assets use relative paths, so the site works under a repository subpath. The actual published URL can be found in Settings → Pages after deployment.

## Implementation

- `src/engine.ts`: exponentially smoothed demand forecasting, candidate generation, budget-constrained multiple-choice knapsack, promotion baseline and evaluation.
- `src/storage.ts`: IndexedDB persistence (memory fallback if unavailable).
- `src/data.ts`: fictional catalogue and initial household.
- `src/app.ts`: interactive views, preference/inventory editing, purchase confirmation, algorithm comparison, manual demo product lookup, calendar export, local data reset and export.
- `tests/`: budget/constraint, edge-case, and exhaustive-search agreement tests.

## Limitations and next milestones

No actual camera barcode decoding, public product API, live retailer prices, cloud account, background reminders, React/Vite or real-user study in this version. The rule-based agent is not an LLM. Shopping plans are advisory, and purchases must be confirmed manually. Budget is a remaining planning budget, not a complete monthly accounting ledger. Forecasts are estimates. A maximum of one SKU per category and 100 packs per SKU is considered. Ingredient labels are fictional and do not constitute health or safety advice. The comparison is between simulated algorithms only. 

Before coursework submission, independently review and adapt code, test on target devices, check required readings, include your own critical reflection, and disclose AI assistance as required by your institution. Do not submit fabricated results or imply features have been implemented when they have not.
