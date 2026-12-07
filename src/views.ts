import { products } from './data.js';
import {
  money,
  optimise,
  predict,
  promotionBaseline,
  totals,
  type Category,
  type Forecast,
  type Plan,
  type Preferences,
} from './engine.js';
import { buyByLabel, unitPrice } from './format.js';
import type { State } from './storage.js';

// All page HTML lives here. app.ts handles the buttons and saved data.
export const pageLabels: Record<string, string> = {
  dashboard: 'Overview',
  inventory: 'My inventory',
  shopping: 'Shopping plan',
  lookup: 'Product lookup',
  lab: 'Algorithm lab',
  settings: 'Preferences',
  about: 'About & methodology',
};

function escapeHtml(value: unknown): string {
  const characters: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(value).replace(
    /[&<>"']/g,
    (character) => characters[character],
  );
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return Number(value.toFixed(1)).toLocaleString('en-GB');
}

function categoryImage(
  category: Category,
  className = 'category-image',
): string {
  return /* HTML */ `
    <img
      class="${className}"
      src="./images/${escapeHtml(category.id)}.svg"
      alt=""
      width="112"
      height="112"
    />
  `;
}

function pageHeading(
  label: string,
  title: string,
  description: string,
): string {
  return /* HTML */ `
    <section class="hero page-heading">
      <div class="eyebrow">${label}</div>
      <h1>${title}</h1>
      <p class="muted">${description}</p>
    </section>
  `;
}

function metricCard(label: string, value: string, description: string): string {
  return /* HTML */ `
    <section class="card metric-card">
      <div class="label">${label}</div>
      <div class="value">${value}</div>
      <p class="muted">${description}</p>
    </section>
  `;
}

function stockProgress(forecast: Forecast, horizon: number): string {
  const percentage = Number.isFinite(forecast.days)
    ? Math.max(0, Math.min(100, (forecast.days / horizon) * 100))
    : 100;
  const low = forecast.buyIn <= 7 && forecast.need > 0;
  return /* HTML */ `
    <div
      class="track"
      role="progressbar"
      aria-label="Estimated supply for ${escapeHtml(forecast.category.name)}"
      aria-valuenow="${Math.round(percentage)}"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div class="fill ${low ? 'low' : ''}" style="width:${percentage}%"></div>
    </div>
  `;
}

function stockCard(category: Category, state: State): string {
  const forecast = predict(category, state.prefs);
  const needsAttention = forecast.need > 0 && forecast.buyIn <= 7;
  const supply = Number.isFinite(forecast.days)
    ? `${formatNumber(forecast.days)} days left`
    : 'No usage recorded';
  return /* HTML */ `
    <article class="stock-card">
      <div class="stock-card-top">
        <div class="product-art ${escapeHtml(category.id)}">
          ${categoryImage(category)}
        </div>
        <span class="pill ${needsAttention ? 'warn' : ''}">
          ${needsAttention ? 'Refill soon' : 'In stock'}
        </span>
      </div>
      <h3>${escapeHtml(category.name)}</h3>
      <p class="stock-amount">
        ${formatNumber(category.stock)}
        <span>${escapeHtml(category.unit)}</span>
      </p>
      ${stockProgress(forecast, state.prefs.horizon)}
      <div class="stock-card-bottom">
        <span class="muted">${supply}</span>
        <button
          class="text-button"
          data-edit="${escapeHtml(category.id)}"
          aria-label="Update ${escapeHtml(category.name)}"
        >
          Update
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </article>
  `;
}

function planningSteps(activePage: string): string {
  const steps = [
    { page: 'inventory', label: 'Check your stock' },
    { page: 'settings', label: 'Set your budget' },
    { page: 'shopping', label: 'Review your plan' },
  ];
  return /* HTML */ `
    <ol class="workflow-steps" aria-label="Your household planning steps">
      ${steps
        .map(
          (step, index) => /* HTML */ `
            <li>
              <button
                class="${step.page === activePage ? 'current' : ''}"
                data-go="${step.page}"
                ${step.page === activePage ? 'aria-current="step"' : ''}
              >
                <span class="step-index">${index + 1}</span>
                <span>${step.label}</span>
                <span class="step-arrow" aria-hidden="true">→</span>
              </button>
            </li>
          `,
        )
        .join('')}
    </ol>
  `;
}

function renderOverview(state: State): string {
  const shoppingPlan = optimise(state.categories, products, state.prefs);
  const summary = totals(shoppingPlan);
  const urgent = shoppingPlan.filter(
    (item) => item.forecast.need > 0 && item.forecast.buyIn <= 7,
  );
  const nextPurchases = shoppingPlan
    .filter((item) => item.choice.count > 0)
    .sort((first, second) => first.forecast.buyIn - second.forecast.buyIn)
    .slice(0, 3);
  const budgetPercent =
    state.prefs.budget > 0
      ? Math.min(100, Math.round((summary.cost / state.prefs.budget) * 100))
      : 0;

  return /* HTML */ `
    <section class="welcome-banner">
      <div class="welcome-copy">
        <div class="eyebrow">A LITTLE PLANNING. A LIGHTER BASKET.</div>
        <h1>
          Good for your home.
          <br />
          Better for your budget.
        </h1>
        <p>
          See what is running low, plan your next shop, and leave the extras on
          the shelf.
        </p>
        <div class="actions">
          <button class="primary" data-go="shopping">
            Review shopping plan
            <span aria-hidden="true">→</span>
          </button>
          <button class="secondary" data-go="inventory">
            Update inventory
          </button>
        </div>
        <span class="banner-note">
          Your ${state.prefs.horizon}-day household plan · Demo catalogue
        </span>
      </div>
      <div class="welcome-art">
        <img
          src="./images/household-hero.png"
          alt="An illustrated shopping basket with everyday household essentials"
          width="640"
          height="440"
          fetchpriority="high"
        />
      </div>
    </section>

    <div class="cards">
      ${metricCard(
        'Planning budget',
        money(state.prefs.budget),
        `For the next ${state.prefs.horizon} days`,
      )}
      ${metricCard(
        'Planned spend',
        money(summary.cost),
        `${Math.round(summary.coverage * 100)}% of forecast demand covered`,
      )}
      ${metricCard(
        'Due in 7 days',
        String(urgent.length),
        'Categories to check before your next shop',
      )}
    </div>

    <section class="essentials-section">
      <div class="section-heading">
        <div>
          <div class="eyebrow">A QUICK STOCK CHECK</div>
          <h2>Your everyday essentials</h2>
        </div>
        <button class="text-button" data-go="inventory">
          See all inventory
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <div class="stock-grid">
        ${state.categories
          .map((category) => stockCard(category, state))
          .join('')}
      </div>
    </section>

    <div class="grid2">
      <section class="panel">
        <div class="section-heading compact">
          <h2>Next on your list</h2>
          <span class="small-label">BUY-BY DATE</span>
        </div>
        ${nextPurchases.length
          ? nextPurchases
              .map(
                (item) => /* HTML */ `
                  <div class="recommendation-row">
                    <div class="product-art mini">
                      ${categoryImage(item.forecast.category)}
                    </div>
                    <div class="recommendation-copy">
                      <strong>
                        ${escapeHtml(item.forecast.category.name)}
                      </strong>
                      <span class="muted">
                        ${item.choice.count} ×
                        ${escapeHtml(item.choice.product?.name)}
                      </span>
                    </div>
                    <div class="recommendation-price">
                      <strong>${money(item.choice.cost)}</strong>
                      <span class="muted">
                        ${buyByLabel(item.forecast.buyIn)}
                      </span>
                    </div>
                  </div>
                `,
              )
              .join('')
          : '<div class="empty-state small"><span class="empty-check" aria-hidden="true">✓</span><h3>Your list is clear</h3><p class="muted">No purchases are selected for the current stock and budget.</p></div>'}
        <button class="secondary full-width" data-go="shopping">
          Open shopping plan
          <span aria-hidden="true">→</span>
        </button>
      </section>
      <section class="panel budget-panel">
        <h2>A little room to spare</h2>
        <div class="budget-chart-row">
          <div
            class="budget-ring"
            style="--spent:${budgetPercent}%"
            role="img"
            aria-label="${budgetPercent}% of the planning budget is allocated"
          >
            <div>
              <strong>${budgetPercent}%</strong>
              <span>allocated</span>
            </div>
          </div>
          <div class="budget-legend">
            <div>
              <span class="legend-dot"></span>
              <span>
                Planned spend
                <strong>${money(summary.cost)}</strong>
              </span>
            </div>
            <div>
              <span class="legend-dot pale"></span>
              <span>
                Still available
                <strong>${money(state.prefs.budget - summary.cost)}</strong>
              </span>
            </div>
          </div>
        </div>
        <button class="secondary full-width" data-go="settings">
          Adjust your budget
          <span aria-hidden="true">→</span>
        </button>
      </section>
    </div>

    <details class="panel activity-panel">
      <summary>
        Recent activity
        <span class="muted">
          ${state.events.length
            ? `${state.events.length} recorded updates`
            : 'Your updates will appear here'}
        </span>
      </summary>
      ${state.events.length
        ? state.events
            .slice(0, 5)
            .map(
              (event) => /* HTML */ `
                <div class="line">
                  <span>${escapeHtml(event.message)}</span>
                  <span class="muted">${escapeHtml(event.date)}</span>
                </div>
              `,
            )
            .join('')
        : '<p class="muted">No activity yet. The starting household is fictional; update the stock to make it your own.</p>'}
    </details>
  `;
}

function renderInventory(state: State): string {
  return /* HTML */ `
    ${pageHeading(
      'MY INVENTORY',
      'A home for your essentials.',
      'Check your actual stock, then update a category. Your plan recalculates after saving.',
    )}
    ${planningSteps('inventory')}
    <section class="panel inventory-panel">
      <div class="section-heading compact">
        <h2>What is in your cupboard?</h2>
        <span class="pill neutral">${state.categories.length} categories</span>
      </div>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>In stock</th>
              <th>Estimated daily use</th>
              <th>Days left</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.categories
              .map((category) => {
                const forecast = predict(category, state.prefs);
                return /* HTML */ `
                  <tr>
                    <td>
                      <div class="table-product">
                        <div class="product-art mini">
                          ${categoryImage(category)}
                        </div>
                        <div>
                          <strong>${escapeHtml(category.name)}</strong>
                          <div class="muted">
                            ${category.history.length
                              ? `${category.history.length} usage observations`
                              : 'Initial estimate'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      ${formatNumber(category.stock)}
                      ${escapeHtml(category.unit)}
                    </td>
                    <td>
                      ${formatNumber(forecast.rate)}
                      ${escapeHtml(category.unit)}
                    </td>
                    <td>
                      <strong>${formatNumber(forecast.days)}</strong>
                      ${stockProgress(forecast, state.prefs.horizon)}
                    </td>
                    <td>
                      <button
                        class="secondary"
                        data-edit="${escapeHtml(category.id)}"
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
    <div class="notice">
      Stock is a manual snapshot. Check the real amount before shopping; it does
      not decrease automatically as time passes.
    </div>
    <dialog id="inventoryDialog" aria-labelledby="dialogTitle">
      <form id="inventoryForm">
        <div class="eyebrow">A QUICK STOCK UPDATE</div>
        <h2 id="dialogTitle">Update item</h2>
        <p id="inventoryUnits" class="muted"></p>
        <div
          id="inventorySaveStatus"
          role="status"
          aria-live="polite"
          hidden
        ></div>
        <input type="hidden" name="categoryId" />
        <label>
          Current stock
          <input
            name="stock"
            type="number"
            min="0"
            max="100000"
            step="any"
            required
          />
        </label>
        <label>
          Initial daily usage
          <input
            name="daily"
            type="number"
            min="0"
            max="1000"
            step="any"
            required
          />
        </label>
        <label>
          Record actual daily usage (optional)
          <input
            name="observation"
            type="number"
            min="0"
            max="1000"
            step="any"
            placeholder="Leave blank if unknown"
          />
        </label>
        <label>
          Priority
          <select name="priority">
            <option value="1">Low</option>
            <option value="2">Medium</option>
            <option value="3">High</option>
          </select>
        </label>
        <div class="actions">
          <button class="primary" type="submit">Save changes</button>
          <button class="secondary" type="button" data-close>Cancel</button>
        </div>
      </form>
    </dialog>
  `;
}

function purchaseCard(item: Plan[number]): string {
  const category = item.forecast.category;
  const forecast = item.forecast;
  const choice = item.choice;
  const label =
    forecast.need === 0
      ? 'Skip for now'
      : choice.count
        ? `Buy by ${buyByLabel(forecast.buyIn)}`
        : 'Review needed';
  return /* HTML */ `
    <article class="plan-card">
      <div class="plan-card-top">
        <div class="product-art">${categoryImage(category)}</div>
        <span class="pill ${forecast.need > 0 && !choice.count ? 'warn' : ''}">
          ${label}
        </span>
      </div>
      <h3>${escapeHtml(category.name)}</h3>
      <p class="muted">
        Stock lasts ${formatNumber(forecast.days)} days · Gap:
        ${formatNumber(forecast.need)} ${escapeHtml(category.unit)}
      </p>
      ${choice.product
        ? `
        <div class="plan-product-name">${choice.count} × ${escapeHtml(choice.product.name)}</div>
        <div class="split price-row"><strong class="plan-price">${money(choice.cost)}</strong><span class="muted">${choice.product.pack} ${escapeHtml(category.unit)} per pack</span></div>
        <p class="unit-price">${escapeHtml(unitPrice(choice.product, category.unit))}</p>
        <details class="reason-details"><summary>Why this choice?</summary><p>${escapeHtml(choice.reason)}</p></details>
        <button class="primary full-width" data-buy="${escapeHtml(choice.product.id)}" data-count="${choice.count}">Confirm purchased</button>
      `
        : `
        <div class="empty-plan"><span aria-hidden="true">${forecast.need === 0 ? '✓' : '↗'}</span><p>${escapeHtml(forecast.need === 0 ? choice.reason : 'No purchase selected. Check your budget or product preferences.')}</p></div>
        <button class="secondary full-width" data-go="${forecast.need === 0 ? 'inventory' : 'settings'}">${forecast.need === 0 ? 'Review stock' : 'Review preferences'}</button>
      `}
    </article>
  `;
}

function renderShopping(state: State): string {
  const shoppingPlan = optimise(state.categories, products, state.prefs);
  const summary = totals(shoppingPlan);
  return /* HTML */ `
    ${pageHeading(
      'SHOPPING PLAN',
      'A thoughtful little shopping list.',
      'A plan based on your stock, your budget, and the things you actually need.',
    )}
    ${planningSteps('shopping')}
    <div class="cards">
      ${metricCard(
        'Basket total',
        money(summary.cost),
        'Estimated total from the demo catalogue',
      )}
      ${metricCard(
        'Demand coverage',
        `${Math.round(summary.coverage * 100)}%`,
        'Average across categories needing stock',
      )}
      ${metricCard(
        'Budget remaining',
        money(state.prefs.budget - summary.cost),
        'Available after these planned purchases',
      )}
    </div>
    <section class="shopping-section">
      <div class="section-heading">
        <div>
          <div class="eyebrow">PLANNED FOR YOUR HOME</div>
          <h2>Recommended purchases</h2>
        </div>
        <button class="secondary" id="calendarExport">
          Export calendar (.ics)
          <span aria-hidden="true">↓</span>
        </button>
      </div>
      <div class="plan-grid">${shoppingPlan.map(purchaseCard).join('')}</div>
    </section>
    <div class="notice">
      Confirm purchased records something you have already bought. It adds the
      supplies to inventory and deducts the cost from your planning budget; it
      does not place an order.
    </div>
    <details class="panel help-details">
      <summary>How calendar reminders work</summary>
      <p>
        Import the exported .ics file into your calendar app. Your calendar
        controls the reminders; this website does not run in the background.
      </p>
    </details>
  `;
}

export function renderLookupResult(id: string, state: State): string {
  const product = products.find(
    (item) => item.barcode.toUpperCase() === id.toUpperCase() || item.id === id,
  );
  if (!product)
    return '<div class="notice note-warn">No match in the demo catalogue. No external database was queried.</div>';
  const category = state.categories.find(
    (item) => item.id === product.category,
  );
  if (!category)
    return '<div class="notice note-warn">This category could not be loaded. Please reload your saved inventory.</div>';
  const forecast = predict(category, state.prefs);
  let recommendation = 'Potentially relevant to your current forecast gap.';
  if (state.prefs.fragranceFree && product.fragrance !== 'no')
    recommendation = 'Does not meet your fragrance-free requirement.';
  else if (forecast.need === 0)
    recommendation = 'You already have enough for the planning period.';
  const fragrance =
    product.fragrance === 'no'
      ? 'No fragrance (demo attribute)'
      : product.fragrance === 'yes'
        ? 'Fragranced (demo attribute)'
        : 'Unknown';
  return /* HTML */ `
    <article class="lookup-product">
      <div class="lookup-product-head">
        <div class="product-art large">${categoryImage(category)}</div>
        <div>
          <span class="eyebrow">${escapeHtml(product.barcode)}</span>
          <h3>${escapeHtml(product.name)}</h3>
          <p class="lookup-price">
            ${money(product.price)}
            <span class="muted">
              / ${product.pack} ${escapeHtml(category.unit)}
            </span>
          </p>
        </div>
      </div>
      <div class="notice"><strong>${recommendation}</strong></div>
      <dl class="product-facts">
        <div>
          <dt>Comparable price</dt>
          <dd>${escapeHtml(unitPrice(product, category.unit))}</dd>
        </div>
        <div>
          <dt>Fragrance attribute</dt>
          <dd>${fragrance}</dd>
        </div>
      </dl>
      <details class="reason-details">
        <summary>Example ingredients & limitations</summary>
        <p>
          Example ingredient labels:
          ${product.ingredients.length
            ? escapeHtml(product.ingredients.join(', '))
            : 'Not provided'}.
        </p>
        <p class="muted">
          These are fictional attributes, not a product safety or allergy
          assessment.
        </p>
      </details>
    </article>
  `;
}

function renderLookup(state: State, lookupId: string | null): string {
  return /* HTML */ `
    ${pageHeading(
      'PRODUCT LOOKUP',
      'A closer look before you buy.',
      'Explore a sample product, compare its unit price, and see how it fits your current stock.',
    )}
    <div class="lookup-layout">
      <section class="panel lookup-form-panel">
        <div class="product-art large lookup-illustration">
          <img src="./images/laundry.svg" alt="" width="112" height="112" />
        </div>
        <h2>Find a demo product</h2>
        <p class="muted">Try DEMO-05, or inspect an item below.</p>
        <form id="lookupForm">
          <label>
            Catalogue ID
            <input
              type="text"
              name="barcode"
              required
              placeholder="DEMO-05"
              maxlength="40"
              value="${escapeHtml(lookupId ?? '')}"
            />
          </label>
          <div class="actions">
            <button class="primary" type="submit">
              Look up product
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </form>
        <p class="footnote">
          Sample identifiers only. Live product lookup and camera scanning are
          not available.
        </p>
      </section>
      <section class="panel lookup-result-panel">
        <h2>Product details</h2>
        <div id="lookupResult" aria-live="polite">
          ${lookupId === null ? '' : renderLookupResult(lookupId, state)}
        </div>
        ${lookupId === null
          ? '<div class="lookup-placeholder"><span aria-hidden="true">⌕</span><h3>Start with a little curiosity.</h3><p class="muted">Choose a sample to see its details here.</p></div>'
          : ''}
      </section>
    </div>
    <section class="catalogue-section">
      <div class="section-heading">
        <div>
          <div class="eyebrow">FICTIONAL PRODUCTS · EXAMPLE PRICES</div>
          <h2>Browse the sample catalogue</h2>
        </div>
        <span class="small-label">${products.length} DEMO ITEMS</span>
      </div>
      <div class="catalogue-grid">
        ${products
          .map((product) => {
            const category = state.categories.find(
              (item) => item.id === product.category,
            )!;
            return /* HTML */ `
              <article class="catalogue-card">
                <div class="product-art">${categoryImage(category)}</div>
                <div class="catalogue-copy">
                  <span class="small-label">
                    ${escapeHtml(product.barcode)}
                  </span>
                  <h3>${escapeHtml(product.name)}</h3>
                  <p class="muted">
                    ${product.pack} ${escapeHtml(category.unit)}
                  </p>
                </div>
                <div class="catalogue-card-bottom">
                  <strong>${money(product.price)}</strong>
                  <button
                    class="secondary"
                    data-lookup="${escapeHtml(product.id)}"
                  >
                    Inspect
                    <span aria-hidden="true">↗</span>
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function comparisonBar(
  label: string,
  value: number,
  maximum: number,
  displayed: string,
  baseline = false,
): string {
  return /* HTML */ `
    <div class="statbar">
      <span>${label}</span>
      <div class="bar ${baseline ? 'orange' : ''}">
        <span style="width:${Math.min(100, (value / maximum) * 100)}%"></span>
      </div>
      <strong>${displayed}</strong>
    </div>
  `;
}

function renderLab(state: State): string {
  const needWise = totals(optimise(state.categories, products, state.prefs));
  const baseline = totals(
    promotionBaseline(state.categories, products, state.prefs),
  );
  const maximumCost = Math.max(1, needWise.cost, baseline.cost);
  return /* HTML */ `
    ${pageHeading(
      'ALGORITHM LAB',
      'Different goals. Different baskets.',
      'Compare two rules on the same household, catalogue, and budget. Change your preferences to explore the result.',
    )}
    <div class="grid2 comparison-grid">
      <section class="panel comparison-card">
        <span class="pill">DEMAND FIRST</span>
        <h2>NeedWise</h2>
        <p class="muted">Uses stock, forecast demand, and your preferences.</p>
        <div class="card">
          <div class="label">Planned spend</div>
          <div class="value">${money(needWise.cost)}</div>
        </div>
        <dl class="comparison-facts">
          <div>
            <dt>Demand coverage</dt>
            <dd>${Math.round(needWise.coverage * 100)}%</dd>
          </div>
          <div>
            <dt>Unnecessary categories</dt>
            <dd>${needWise.unnecessary}</dd>
          </div>
          <div>
            <dt>Categories with excess stock</dt>
            <dd>${needWise.extraCategories}</dd>
          </div>
        </dl>
      </section>
      <section class="panel comparison-card">
        <span class="pill neutral">DISCOUNT FIRST</span>
        <h2>Promotion-first baseline</h2>
        <p class="muted">Chooses one highest-discount item per category.</p>
        <div class="card">
          <div class="label">Planned spend</div>
          <div class="value">${money(baseline.cost)}</div>
        </div>
        <dl class="comparison-facts">
          <div>
            <dt>Demand coverage</dt>
            <dd>${Math.round(baseline.coverage * 100)}%</dd>
          </div>
          <div>
            <dt>Unnecessary categories</dt>
            <dd>${baseline.unnecessary}</dd>
          </div>
          <div>
            <dt>Categories with excess stock</dt>
            <dd>${baseline.extraCategories}</dd>
          </div>
        </dl>
      </section>
    </div>
    <section class="panel">
      <div class="section-heading compact">
        <h2>See the difference</h2>
        <button class="secondary" data-go="settings">
          Adjust recommendation weights
        </button>
      </div>
      <h3>Planned spending</h3>
      ${comparisonBar(
        'NeedWise',
        needWise.cost,
        maximumCost,
        money(needWise.cost),
      )}${comparisonBar(
        'Promotion-first',
        baseline.cost,
        maximumCost,
        money(baseline.cost),
        true,
      )}
      <h3 class="chart-subheading">Demand coverage</h3>
      ${comparisonBar(
        'NeedWise',
        needWise.coverage,
        1,
        `${Math.round(needWise.coverage * 100)}%`,
      )}${comparisonBar(
        'Promotion-first',
        baseline.coverage,
        1,
        `${Math.round(baseline.coverage * 100)}%`,
        true,
      )}
    </section>
    <details class="panel help-details">
      <summary>What this comparison can tell you</summary>
      <p>
        This is a controlled toy comparison, not evidence about a real retailer
        or real savings. The baseline uses inventory order, which affects its
        results. All prices, discounts, and products are fictional.
      </p>
    </details>
  `;
}

function renderPreferences(state: State): string {
  const preferences = state.prefs;
  const weights: [keyof Preferences, string, string][] = [
    ['priceWeight', 'Unit price', 'Give better value more influence.'],
    ['needWeight', 'Pack fit', 'Prefer a pack size closer to the gap.'],
    [
      'preferenceWeight',
      'Fragrance preference',
      'Give fragrance attributes more influence.',
    ],
  ];
  return /* HTML */ `
    ${pageHeading(
      'PREFERENCES',
      'Make room for what matters.',
      'Set a realistic budget, choose your planning window, and decide what a good recommendation means to you.',
    )}
    ${planningSteps('settings')}
    <section class="panel preferences-panel">
      <form id="settingsForm">
        <fieldset>
          <legend>
            <span class="step-number">01</span>
            Your planning essentials
          </legend>
          <div class="formgrid">
            <label>
              Planning budget (£)
              <input
                name="budget"
                type="number"
                min="0"
                max="200"
                step="0.01"
                value="${preferences.budget / 100}"
                required
              />
              <span class="field-hint">
                Your remaining budget for this plan.
              </span>
            </label>
            <label>
              Planning horizon (days)
              <input
                name="horizon"
                type="number"
                min="1"
                max="90"
                value="${preferences.horizon}"
                required
              />
              <span class="field-hint">Look ahead between 1 and 90 days.</span>
            </label>
            <label>
              Reminder lead time (days)
              <input
                name="lead"
                type="number"
                min="0"
                max="14"
                value="${preferences.lead}"
                required
              />
              <span class="field-hint">
                How early you want to plan a refill.
              </span>
            </label>
            <label class="checkbox-field">
              <input
                type="checkbox"
                name="fragranceFree"
                ${preferences.fragranceFree ? 'checked' : ''}
              />
              <span>
                Only products marked fragrance-free
                <small>This is a fictional catalogue attribute.</small>
              </span>
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>
            <span class="step-number">02</span>
            What should the plan prioritise?
          </legend>
          <p class="muted">
            Relative weights from 0 to 100. Forecast demand remains the main
            objective.
          </p>
          <div class="weight-grid">
            ${weights
              .map(
                ([key, label, hint]) => /* HTML */ `
                  <label class="weight-card">
                    <span class="weight-title">
                      <span>${label}</span>
                      <output id="${key}Value" for="${key}">
                        ${preferences[key]}
                      </output>
                    </span>
                    <input
                      id="${key}"
                      name="${key}"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value="${preferences[key]}"
                    />
                    <span class="field-hint">${hint}</span>
                  </label>
                `,
              )
              .join('')}
          </div>
        </fieldset>
        <button class="primary" type="submit">
          Save preferences & recalculate
        </button>
      </form>
    </section>
    <section class="panel">
      <div class="section-heading compact">
        <div>
          <h2>Your data, in your hands</h2>
          <p class="muted">
            Saved in this browser. Export a backup, or start again with the demo
            household.
          </p>
        </div>
      </div>
      <div class="actions">
        <button class="secondary" id="exportData">
          Export JSON
          <span aria-hidden="true">↓</span>
        </button>
        <button class="danger" id="resetData">Reset demo data</button>
      </div>
    </section>
  `;
}

function renderAbout(): string {
  return /* HTML */ `
    ${pageHeading(
      'ABOUT & METHODOLOGY',
      'A more intentional way to shop.',
      'A coursework prototype exploring transparent recommendations and consumer agency.',
    )}
    <div class="method-grid">
      <section class="panel method-step">
        <span class="step-number">01</span>
        <h2>Start with need</h2>
        <p>
          Use recorded stock and daily usage to estimate what your household
          will need.
        </p>
      </section>
      <section class="panel method-step">
        <span class="step-number">02</span>
        <h2>Respect the budget</h2>
        <p>
          Compare pack sizes and prices within your remaining planning budget.
        </p>
      </section>
      <section class="panel method-step">
        <span class="step-number">03</span>
        <h2>Keep you in control</h2>
        <p>
          Review every recommendation. Record a purchase only after you have
          made it.
        </p>
      </section>
    </div>
    <section class="panel method">
      <h2>Why a “do not buy” recommendation matters</h2>
      <p>
        How can a recommendation system support consumer autonomy instead of
        maximising purchases? Showing when your stock is sufficient, and letting
        you adjust the objective, are design responses to this question.
      </p>
    </section>
    <details class="panel method">
      <summary>The forecasting and optimisation method</summary>
      <p>
        Each category uses an exponential moving average with α = 0.45. Forecast
        demand is max(0, daily rate × horizon − stock), rounded up to a whole
        category unit.
      </p>
      <p>
        Products that fail the explicit fragrance constraint are excluded. A
        multiple-choice knapsack algorithm compares pack counts using a budget
        in integer pence. Demand coverage is the main objective; price, pack
        fit, and fragrance attribute contribute smaller weighted scores.
      </p>
      <p>
        At most one product per category and 100 packs per product are
        considered. The model does not predict seasonality, live prices,
        changing needs, or ingredient safety.
      </p>
    </details>
    <details class="panel method">
      <summary>Prototype scope and data</summary>
      <p>
        All catalogue data, prices, identifiers, and starting stock are
        synthetic. No live product database, camera barcode scanning, AI
        language model, cloud account, automatic ordering, or background
        notifications are implemented.
      </p>
      <p>
        Personal records stay in this browser. Clearing site data removes them.
        Stock is manually updated and does not decrease automatically.
      </p>
    </details>
    <details class="panel method">
      <summary>Reading and critical evaluation</summary>
      <p>
        Starting points for independent reading: Mathur et al. (2019),
        <a href="https://doi.org/10.1145/3359183">Dark Patterns at Scale</a>
        , and the UK Competition and Markets Authority’s work on unit pricing.
        Course-required literature and your own critical reflection must be
        added and verified.
      </p>
      <p>
        Synthetic algorithm comparisons do not establish real-world savings or
        retailer behaviour.
      </p>
    </details>
    <p class="version-note">
      Version 0.1.3 · Independent TypeScript implementation · AI-assisted draft.
      Review your module’s academic integrity rules and document your own
      changes, learning, and tests.
    </p>
  `;
}

export function renderPage(
  page: string,
  state: State,
  lookupId: string | null,
): string {
  switch (page) {
    case 'inventory':
      return renderInventory(state);
    case 'shopping':
      return renderShopping(state);
    case 'lookup':
      return renderLookup(state, lookupId);
    case 'lab':
      return renderLab(state);
    case 'settings':
      return renderPreferences(state);
    case 'about':
      return renderAbout();
    default:
      return renderOverview(state);
  }
}
