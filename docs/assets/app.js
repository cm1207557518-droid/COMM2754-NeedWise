import { products } from './data.js';
import { initialState, load, save } from './storage.js';
import { predict, optimise, promotionBaseline, totals, money } from './engine.js';
let state = initialState();
let page = 'dashboard';
let message = '';
let error = false;
let lookupResult = '';
let writeQueue = Promise.resolve();
const $ = (id) => document.getElementById(id);
const esc = (x) => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = (x) => Number.isFinite(x) ? Number(x.toFixed(1)).toLocaleString('en-GB') : '—';
const day = (x) => Number.isFinite(x) ? (x <= 0 ? 'Today' : new Date(Date.now() + Math.ceil(x) * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : 'Not predicted';
const labels = { dashboard: 'Overview', inventory: 'My inventory', shopping: 'Shopping plan', lookup: 'Product lookup', lab: 'Algorithm lab', settings: 'Preferences', about: 'About & methodology' };
const hero = (tag, title, subtitle) => `<section class="hero"><div class="eyebrow">${tag}</div><h1>${title}</h1><p class="muted">${subtitle}</p></section>`;
const card = (label, value, desc) => `<section class="card"><div class="label">${label}</div><div class="value">${value}</div><p class="muted">${desc}</p></section>`;
const plan = () => optimise(state.categories, products, state.prefs);
function persist(msg) { message = msg; error = false; const snapshot = structuredClone(state); writeQueue = writeQueue.catch(() => { }).then(() => save(snapshot)).catch(() => { message = 'Browser storage failed. Changes are not guaranteed to survive a reload.'; error = true; showStatus(); }); render(); }
function showStatus() { $('status').innerHTML = message ? `<div class="status ${error ? 'error' : ''}">${esc(message)}</div>` : ''; }
function dashboard() { const p = plan(), t = totals(p); const urgent = p.filter(x => x.forecast.need > 0 && x.forecast.buyIn <= 7); return hero('YOUR HOUSEHOLD AT A GLANCE', 'Buy only what you need.', 'A demand-led plan, not another sales feed. Review your inventory before purchasing.') + `<div class="cards">${card('Planning budget', money(state.prefs.budget), `For the next ${state.prefs.horizon} days`)}${card('Planned spend', money(t.cost), `${Math.round(t.coverage * 100)}% mean category demand coverage`)}${card('Due in 7 days', String(urgent.length), 'Categories needing attention')}</div><div class="grid2"><section class="panel"><h2>Inventory forecast</h2><p class="muted">Estimated time remaining, based on your usage records.</p>${p.map(({ forecast: f }) => `<div class="line"><div style="flex:1"><div class="split"><strong>${esc(f.category.name)}</strong><span class="muted">${n(f.days)} days</span></div><div class="track"><div class="fill ${f.days <= 7 ? 'low' : ''}" style="width:${Math.min(100, 100 * f.days / 30)}%"></div></div></div><span class="pill ${f.days <= 7 ? 'warn' : ''}">${f.days <= 7 ? 'Refill soon' : 'In stock'}</span></div>`).join('')}<div class="actions"><button class="secondary" data-go="inventory">Update inventory</button></div></section><section class="panel"><h2>Agent recommendations</h2>${p.map(({ forecast: f, choice: c }) => `<div class="line"><div><strong>${f.need === 0 ? 'Skip' : c.count ? 'Plan' : 'Review'} ${esc(f.category.name.toLowerCase())}</strong><div class="muted">${f.need === 0 ? 'Enough for this period.' : c.count ? `${c.count} × ${esc(c.product?.name)} · ${day(f.buyIn)}` : 'Unfunded or no matching product.'}</div></div><strong>${c.count ? money(c.cost) : '—'}</strong></div>`).join('')}<button class="primary" data-go="shopping">View full shopping plan</button></section></div><section class="panel"><h2>Recent activity</h2>${state.events.length ? state.events.slice(0, 5).map(e => `<div class="line"><span>${esc(e.message)}</span><span class="muted">${esc(e.date)}</span></div>`).join('') : '<p class="muted">No activity yet. This workspace starts with fictional household data.</p>'}</section>`; }
function inventory() { return hero('INVENTORY', 'Know what you have.', 'Record usage and purchases. The prediction updates when you record a daily usage observation.') + `<section class="panel"><div class="tablewrap"><table><thead><tr><th>Category</th><th>In stock</th><th>Estimated daily use</th><th>Days left</th><th>Actions</th></tr></thead><tbody>${state.categories.map(c => { const f = predict(c, state.prefs); return `<tr><td><strong>${esc(c.name)}</strong><div class="muted">${c.history.length ? `${c.history.length} usage observations` : 'Initial estimate'}</div></td><td>${n(c.stock)} ${esc(c.unit)}</td><td>${n(f.rate)} ${esc(c.unit)}</td><td>${n(f.days)}</td><td><button class="secondary" data-edit="${c.id}">Update</button></td></tr>`; }).join('')}</tbody></table></div></section><div class="notice">The prediction is an estimate, not a guarantee. Confirm your actual stock before shopping.</div><dialog id="inventoryDialog"><form id="inventoryForm"><h2 id="dialogTitle">Update item</h2><input type="hidden" name="id"><label>Current stock <input name="stock" type="number" min="0" max="100000" step="any" required></label><br><label>Initial daily usage <input name="daily" type="number" min="0" max="1000" step="any" required></label><br><label>Record actual daily usage (optional)<input name="observation" type="number" min="0" max="1000" step="any" placeholder="Leave blank if unknown"></label><br><label>Priority <select name="priority"><option value="1">Low</option><option value="2">Medium</option><option value="3">High</option></select></label><div class="actions"><button class="primary" type="submit">Save changes</button><button class="secondary" type="button" data-close>Cancel</button></div></form></dialog>`; }
function shopping() { const p = plan(), t = totals(p); return hero('YOUR SHOPPING PLAN', 'Plan ahead, spend less.', 'Optimised within your budget, using the fictional catalogue and your current preferences.') + `<div class="cards">${card('Basket total', money(t.cost), 'Estimated total, not live prices')}${card('Demand coverage', `${Math.round(t.coverage * 100)}%`, 'Average across categories needing stock')}${card('Budget remaining', money(state.prefs.budget - t.cost), 'For this plan')}</div><section class="panel"><div class="split"><h2>Recommended purchases</h2><button class="secondary" id="calendarExport">Export calendar (.ics)</button></div>${p.map(({ forecast: f, choice: c }) => `<article class="plan-card"><h3><span>${esc(f.category.name)}</span><span class="pill ${f.need > 0 && !c.count ? 'warn' : ''}">${f.need === 0 ? 'Skip for now' : c.count ? 'Buy by ' + day(f.buyIn) : 'Review needed'}</span></h3><p class="muted">Forecast gap: ${n(f.need)} ${esc(f.category.unit)} · Stock lasts ${n(f.days)} days</p>${c.product ? `<div class="split"><strong>${c.count} × ${esc(c.product.name)} (${c.product.pack} ${esc(f.category.unit)})</strong><strong>${money(c.cost)}</strong></div><p class="muted">${esc(c.reason)} Unit price: ${money(c.product.price / c.product.pack)} per ${esc(f.category.unit)} (rounded).</p><button class="primary" data-buy="${c.product.id}" data-count="${c.count}">Confirm purchased</button>` : `<p>${esc(f.need === 0 ? c.reason : 'No purchase selected. Budget or product constraints may leave this need unmet.')}</p>`}</article>`).join('')}</section><div class="notice">Calendar export creates reminders on your device after you import the file. This website does not run in the background or place orders.</div>`; }
function lookup() { return hero('PRODUCT INFORMATION', 'Look before you buy.', 'Enter a demo catalogue ID to view known attributes. Live camera scanning and real product lookup are not implemented in v0.1.') + `<section class="panel"><form id="lookupForm"><label>Catalogue ID<input type="text" name="barcode" required placeholder="DEMO-05" maxlength="40"></label><div class="actions"><button class="primary">Look up product</button></div></form><div id="lookupResult">${lookupResult}</div></section><section class="panel"><h2>Sample catalogue</h2><p class="muted">These are fictional items and identifiers, not real barcodes or verified ingredients.</p><div class="tablewrap"><table><thead><tr><th>Product</th><th>Demo ID</th><th>Price</th><th></th></tr></thead><tbody>${products.map(p => `<tr><td>${esc(p.name)}</td><td>${p.barcode}</td><td>${money(p.price)}</td><td><button class="secondary" data-lookup="${p.id}">Inspect</button></td></tr>`).join('')}</tbody></table></div></section>`; }
function result(id) { const p = products.find(p => p.barcode.toUpperCase() === id.toUpperCase() || p.id === id); if (!p)
    return '<div class="notice note-warn">No match in the demo catalogue. No external database was queried.</div>'; const c = state.categories.find(c => c.id === p.category); const f = predict(c, state.prefs); return `<div class="notice"><h3>${esc(p.name)}</h3><p>${money(p.price)} · ${p.pack} ${esc(c.unit)} · ${p.barcode}</p><p>Fragrance attribute: ${p.fragrance === 'no' ? 'No fragrance (demo attribute)' : p.fragrance === 'yes' ? 'Fragranced (demo attribute)' : 'Unknown'}</p><p>Example ingredient labels: ${p.ingredients.length ? esc(p.ingredients.join(', ')) : 'Not provided'}</p><p><strong>${state.prefs.fragranceFree && p.fragrance !== 'no' ? 'Does not meet your fragrance-free requirement.' : f.need === 0 ? 'You already have enough for the planning period.' : 'Potentially relevant to your current forecast gap.'}</strong></p><p class="muted">Not a product safety or allergy assessment.</p></div>`; }
function lab() { const a = totals(plan()), b = totals(promotionBaseline(state.categories, products, state.prefs)); const max = Math.max(1, a.cost, b.cost); const bar = (name, val, den, display, orange = false) => `<div class="statbar"><span>${name}</span><div class="bar ${orange ? 'orange' : ''}"><span style="width:${100 * val / den}%"></span></div><strong>${display}</strong></div>`; return hero('CRITICAL PROGRAMMING', 'What does the algorithm optimise?', 'Compare two simulated ranking policies on the same household, catalogue and budget.') + `<div class="grid2"><section class="panel"><h2>NeedWise</h2><p class="muted">Demand-led, preference-constrained, budget-aware optimisation.</p><div class="card"><div class="label">Spend</div><div class="value">${money(a.cost)}</div></div><p>Mean demand coverage: <strong>${Math.round(a.coverage * 100)}%</strong></p><p>Unnecessary categories: <strong>${a.unnecessary}</strong></p><p>Categories with excess stock: <strong>${a.extraCategories}</strong></p></section><section class="panel"><h2>Promotion-first baseline</h2><p class="muted">One highest simulated-discount item per category, in inventory order, within the same budget.</p><div class="card"><div class="label">Spend</div><div class="value">${money(b.cost)}</div></div><p>Mean demand coverage: <strong>${Math.round(b.coverage * 100)}%</strong></p><p>Unnecessary categories: <strong>${b.unnecessary}</strong></p><p>Categories with excess stock: <strong>${b.extraCategories}</strong></p></section></div><section class="panel"><h2>Compare spending</h2>${bar('NeedWise', a.cost, max, money(a.cost))}${bar('Promotion-first', b.cost, max, money(b.cost), true)}<h2 style="margin-top:20px">Compare demand coverage</h2>${bar('NeedWise', a.coverage, 1, Math.round(a.coverage * 100) + '%')}${bar('Promotion-first', b.coverage, 1, Math.round(b.coverage * 100) + '%', true)}<p class="footnote">This is a controlled toy comparison, not evidence of the behaviour of any real retailer. Category-order bias and the synthetic catalogue affect the baseline. Adjust your preferences and inventory to explore alternative outcomes.</p><button class="secondary" data-go="settings">Change algorithm weights</button></section>`; }
function settings() { const p = state.prefs; return hero('USER CONTROL', 'Your goals, your data.', 'Adjust your budget, time horizon, recommendation priorities and product constraints.') + `<section class="panel"><form id="settingsForm"><fieldset><legend>Planning</legend><div class="formgrid"><label>Planning budget (£)<input name="budget" type="number" min="0" max="200" step="0.01" value="${p.budget / 100}" required></label><label>Planning horizon (days)<input name="horizon" type="number" min="1" max="90" value="${p.horizon}" required></label><label>Reminder lead time (days)<input name="lead" type="number" min="0" max="14" value="${p.lead}" required></label><label><input type="checkbox" name="fragranceFree" ${p.fragranceFree ? 'checked' : ''}> Only products marked fragrance-free</label></div></fieldset><fieldset><legend>Recommendation weights (relative values)</legend><div class="formgrid">${[['priceWeight', 'Unit price'], ['needWeight', 'Pack fit'], ['preferenceWeight', 'Fragrance preference']].map(([k, l]) => `<label>${l}<input name="${k}" type="number" min="0" max="100" value="${p[k]}" required></label>`).join('')}</div></fieldset><button class="primary">Save preferences & recalculate</button></form></section><section class="panel"><h2>Local data controls</h2><p class="muted">IndexedDB stores your data in this browser. Export a backup or reset to the fictional starting household.</p><div class="actions"><button class="secondary" id="exportData">Export JSON</button><button class="danger" id="resetData">Reset demo data</button></div></section>`; }
function about() { return hero('METHOD & LIMITATIONS', 'Designing for user agency.', 'NeedWise is a coursework prototype exploring transparent, need-based recommendation.') + `<section class="panel method"><h2>How it works</h2><p>Forecast each category with an exponential moving average (α = 0.45). Estimate demand as max(0, daily rate × horizon − stock), rounded up to a whole category unit.</p><p>Exclude products failing the explicit fragrance constraint. Enumerate pack counts and optimise one product option per category using a multiple-choice knapsack algorithm under a budget in integer pence. Demand coverage is the main objective; price, pack fit and fragrance attribute contribute a smaller weighted score.</p><p>The algorithm cannot combine different products within one category and caps candidate counts at 100. The model does not predict seasonality, live prices, changing needs or ingredient safety.</p><h2>Critical question</h2><p>How can transparent recommendation systems support consumer autonomy instead of maximising purchases? A "do not buy" recommendation and an adjustable objective are design responses to this question.</p><h2>Reading and evaluation</h2><p>Starting points for independent reading: Mathur et al. (2019), <a href="https://doi.org/10.1145/3359183">Dark Patterns at Scale</a>; the UK Competition and Markets Authority's work on unit pricing. Course-required literature and critical reflection must be added and verified by the student.</p><h2>Prototype scope</h2><p>All catalogue data and starting stock are synthetic. No external price or ingredient data, real barcode scanning, AI model, background notifications or accounts are implemented. Personal records remain in the local browser; deleting browser site data removes them.</p><p class="muted">Version 0.1 — independent TypeScript implementation; AI-assisted draft. Review the module's academic integrity rules before submitting and document your own changes, learning and tests.</p></section>`; }
const views = { dashboard, inventory, shopping, lookup, lab, settings, about };
function render() { page = Object.hasOwn(views, page) ? page : 'dashboard'; $('crumb').textContent = labels[page]; $('content').innerHTML = views[page](); document.querySelectorAll('nav button').forEach(b => { b.classList.toggle('active', b.dataset.page === page); if (b.dataset.page === page)
    b.setAttribute('aria-current', 'page');
else
    b.removeAttribute('aria-current'); }); showStatus(); }
function go(p) { message = ''; error = false; page = p; location.hash = p; render(); $('main').focus(); window.scrollTo(0, 0); }
function event(message) { state.events.unshift({ date: new Date().toLocaleDateString('en-GB'), message }); state.events = state.events.slice(0, 200); }
function download(name, content, type) { const u = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
function calendar() { const iso = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NeedWise//Shopping plan//EN', 'CALSCALE:GREGORIAN']; for (const { forecast: f, choice: c } of plan()) {
    if (!c.product)
        continue;
    const date = new Date();
    date.setDate(date.getDate() + f.buyIn);
    date.setHours(9, 0, 0, 0);
    lines.push('BEGIN:VEVENT', `UID:${crypto.randomUUID()}@needwise.local`, `DTSTAMP:${iso(new Date())}`, `DTSTART:${iso(date)}`, `SUMMARY:Buy ${f.category.name}`, `DESCRIPTION:${c.count} x ${c.product.name} - ${money(c.cost)}`, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', `DESCRIPTION:Buy ${f.category.name}`, 'END:VALARM', 'END:VEVENT');
} lines.push('END:VCALENDAR'); download('needwise-shopping-plan.ics', lines.join('\r\n') + '\r\n', 'text/calendar'); }
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b)
    return; if (b.dataset.page || b.dataset.go) {
    go(b.dataset.page || b.dataset.go);
    return;
} if (b.dataset.edit) {
    const c = state.categories.find(c => c.id === b.dataset.edit);
    const form = $('inventoryForm');
    $('dialogTitle').textContent = 'Update ' + c.name;
    for (const [k, v] of Object.entries({ id: c.id, stock: c.stock, daily: c.daily, observation: '', priority: c.priority }))
        form.elements.namedItem(k).value = String(v);
    $('inventoryDialog').showModal();
    return;
} if ('close' in b.dataset) {
    $('inventoryDialog').close();
    return;
} if (b.dataset.buy) {
    const p = products.find(p => p.id === b.dataset.buy);
    const count = Number(b.dataset.count);
    if (!confirm(`Record ${count} × ${p.name} as purchased?`))
        return;
    const c = state.categories.find(c => c.id === p.category);
    c.stock += count * p.pack;
    event(`Purchased ${count} × ${p.name} (${money(count * p.price)})`);
    state.prefs.budget = Math.max(0, state.prefs.budget - count * p.price);
    persist('Purchase recorded. Inventory and remaining planning budget updated.');
    return;
} if (b.dataset.lookup) {
    lookupResult = result(b.dataset.lookup);
    $('lookupResult').innerHTML = lookupResult;
    window.scrollTo(0, 0);
    return;
} if (b.id === 'calendarExport')
    calendar(); if (b.id === 'exportData')
    download('needwise-data.json', JSON.stringify(state, null, 2), 'application/json'); if (b.id === 'resetData' && confirm('Reset all local NeedWise data to the demo household?')) {
    state = initialState();
    lookupResult = '';
    persist('Demo data reset.');
} });
document.addEventListener('submit', e => { const f = e.target; e.preventDefault(); const data = new FormData(f); if (f.id === 'lookupForm') {
    lookupResult = result(String(data.get('barcode')).trim());
    $('lookupResult').innerHTML = lookupResult;
    return;
} if (f.id === 'inventoryForm') {
    const c = state.categories.find(c => c.id === data.get('id'));
    if (!c)
        return;
    c.stock = Number(data.get('stock'));
    c.daily = Number(data.get('daily'));
    c.priority = Number(data.get('priority'));
    if (String(data.get('observation')).trim() !== '')
        c.history = [...c.history, Number(data.get('observation'))].slice(-30);
    event('Updated ' + c.name);
    persist('Inventory saved and forecast recalculated.');
    return;
} if (f.id === 'settingsForm') {
    const num = (k) => Number(data.get(k));
    lookupResult = '';
    state.prefs = { budget: Math.round(num('budget') * 100), horizon: num('horizon'), lead: num('lead'), priceWeight: num('priceWeight'), needWeight: num('needWeight'), preferenceWeight: num('preferenceWeight'), fragranceFree: data.has('fragranceFree') };
    persist('Preferences saved. All recommendations recalculated.');
} });
window.addEventListener('hashchange', () => { const target = location.hash.slice(1); if (Object.hasOwn(views, target) && target !== page) {
    page = target;
    message = '';
    render();
} });
try {
    state = await load();
}
catch {
    message = 'Local storage is unavailable. This session uses temporary data.';
    error = true;
}
page = location.hash.slice(1) || 'dashboard';
render();
