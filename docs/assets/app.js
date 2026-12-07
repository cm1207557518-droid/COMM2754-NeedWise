import { buildShoppingCalendar } from './calendar.js?v=0.1.2';
import { products } from './data.js?v=0.1.2';
import { money, optimise } from './engine.js?v=0.1.2';
import { initialState, load, save, StorageConflictError, } from './storage.js?v=0.1.2';
import { pageLabels, renderPage, renderLookupResult } from './views.js?v=0.1.2';
let state = initialState();
let page = 'dashboard';
let message = '';
let error = false;
let lookupId = null;
let savePending = false;
let storageReady = false;
let startupWarning = '';
let conflictPending = false;
let formDirty = false;
let refreshPending = false;
let updateChannel = null;
try {
    if (typeof BroadcastChannel === 'function') {
        updateChannel = new BroadcastChannel('needwise-updates');
    }
}
catch {
    // Returning to the page still checks for updates if messaging is unavailable.
}
function getElement(id) {
    return document.getElementById(id);
}
function escapeStatus(value) {
    const element = document.createElement('span');
    element.textContent = value;
    return element.innerHTML;
}
function plan() {
    return optimise(state.categories, products, state.prefs);
}
function hasOpenEditor() {
    const dialog = document.getElementById('inventoryDialog');
    return Boolean(dialog?.open) || formDirty;
}
function markConflict() {
    conflictPending = true;
    error = true;
    message =
        'Another tab saved newer changes. Your entries are still here, but have not been saved. Load the latest data before editing again.';
    showStatus();
}
function showStatus() {
    const reloadButton = conflictPending
        ? '<button class="secondary" type="button" data-reload-latest>Load latest data</button>'
        : '';
    const statusMessage = message
        ? `<div class="status ${error ? 'error' : ''}"><span>${escapeStatus(message)}</span>${reloadButton}</div>`
        : '';
    getElement('status').innerHTML =
        (startupWarning
            ? `<div class="status error">${escapeStatus(startupWarning)}</div>`
            : '') + statusMessage;
    const dialogStatus = document.getElementById('inventorySaveStatus');
    if (dialogStatus) {
        dialogStatus.innerHTML = `<span>${escapeStatus(message)}</span>${reloadButton}`;
        dialogStatus.hidden = !message;
        dialogStatus.className = `status ${error ? 'error' : ''}`;
    }
    getElement('content').setAttribute('aria-busy', String(savePending));
    document.querySelectorAll('button').forEach((button) => {
        const formId = button.closest('form')?.getAttribute('id');
        const submitsData = button.type === 'submit' &&
            (formId === 'inventoryForm' || formId === 'settingsForm');
        const changesData = button.hasAttribute('data-edit') ||
            button.hasAttribute('data-buy') ||
            submitsData;
        button.disabled =
            savePending ||
                (changesData && !storageReady) ||
                (conflictPending && (changesData || button.id === 'resetData'));
    });
    const fields = '#inventoryForm input, #inventoryForm select, #settingsForm input, #settingsForm select';
    document
        .querySelectorAll(fields)
        .forEach((input) => {
        input.disabled = savePending || !storageReady || conflictPending;
    });
}
function render(animatePage = false) {
    if (!Object.hasOwn(pageLabels, page))
        page = 'dashboard';
    getElement('crumb').textContent = pageLabels[page];
    const content = getElement('content');
    content.innerHTML = renderPage(page, state, lookupId);
    formDirty = false;
    document
        .querySelectorAll('nav button[data-page]')
        .forEach((button) => {
        const active = button.dataset.page === page;
        button.classList.toggle('active', active);
        if (active)
            button.setAttribute('aria-current', 'page');
        else
            button.removeAttribute('aria-current');
    });
    showStatus();
    const reduceMotion = typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animatePage && typeof content.animate === 'function' && !reduceMotion) {
        content.animate([
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 180, easing: 'ease-out' });
    }
}
function go(nextPage) {
    if (savePending)
        return;
    if (!conflictPending) {
        message = '';
        error = false;
    }
    page = nextPage;
    location.hash = nextPage;
    render(true);
    getElement('main').focus();
    window.scrollTo(0, 0);
}
// Wait for a committed transaction before showing a successful save.
async function persist(next, successMessage, explicitReset = false) {
    if (savePending || conflictPending || (!storageReady && !explicitReset))
        return;
    const expectedRevision = state.revision ?? 0;
    const replaceInvalidData = explicitReset && !storageReady;
    savePending = true;
    message = 'Saving changes…';
    error = false;
    showStatus();
    try {
        state = await save(next, expectedRevision, { replaceInvalidData });
        storageReady = true;
        startupWarning = '';
        savePending = false;
        message = successMessage;
        const dialog = document.getElementById('inventoryDialog');
        if (dialog?.open)
            dialog.close();
        render();
        try {
            updateChannel?.postMessage({ revision: state.revision });
        }
        catch {
            // The save has committed; a missing notification must not report failure.
        }
    }
    catch (saveError) {
        savePending = false;
        if (saveError instanceof StorageConflictError) {
            markConflict();
            return;
        }
        message =
            'Save failed. Your previous saved data is unchanged. Please try again; your form entries are still here.';
        error = true;
        showStatus();
    }
}
// Refresh a quiet page immediately; keep an open form's unsaved entries.
async function refreshFromOtherTab() {
    if (!storageReady || savePending || refreshPending || conflictPending)
        return;
    refreshPending = true;
    try {
        const latest = await load();
        if ((latest.revision ?? 0) === (state.revision ?? 0))
            return;
        if (hasOpenEditor()) {
            markConflict();
            return;
        }
        state = latest;
        message = 'Updated with changes saved in another tab.';
        error = false;
        render();
    }
    catch {
        message =
            'Newer saved data could not be loaded. Reload this page before making more changes.';
        storageReady = false;
        error = true;
        showStatus();
    }
    finally {
        refreshPending = false;
    }
}
async function reloadLatestData() {
    if (savePending)
        return;
    if (hasOpenEditor() &&
        !confirm('Load the latest saved data? Your unsaved form entries will be replaced.'))
        return;
    savePending = true;
    message = 'Loading the latest data…';
    showStatus();
    try {
        state = await load();
        savePending = false;
        storageReady = true;
        conflictPending = false;
        startupWarning = '';
        message = 'Latest saved data loaded. You can continue editing.';
        error = false;
        render();
    }
    catch {
        savePending = false;
        error = true;
        message =
            'The latest data could not be loaded. Your saved data and form entries have not been changed. Please try again.';
        showStatus();
    }
}
function recordEvent(next, text) {
    next.events.unshift({
        date: new Date().toLocaleDateString('en-GB'),
        message: text,
    });
    next.events = next.events.slice(0, 200);
}
function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function calendar() {
    const exported = buildShoppingCalendar(plan());
    error = false;
    if (!exported.content) {
        message =
            'There are no planned purchases to export. Review your stock, budget and preferences.';
        showStatus();
        return;
    }
    download('needwise-shopping-plan.ics', exported.content, 'text/calendar;charset=utf-8');
    message = `Calendar prepared with ${exported.eventCount} reminders. Import the file into your calendar; reminders have not been scheduled by this website.`;
    showStatus();
}
function showLookup(id) {
    lookupId = id.trim();
    getElement('lookupResult').innerHTML = renderLookupResult(lookupId, state);
    const field = document.querySelector('#lookupForm input[name="barcode"]');
    if (field)
        field.value = lookupId;
}
function showError(text) {
    message = text;
    error = true;
    showStatus();
}
// A named form field can shadow DOM properties. Always use the HTML attribute.
document.addEventListener('submit', (e) => {
    if (!(e.target instanceof HTMLFormElement))
        return;
    const form = e.target;
    const formId = form.getAttribute('id');
    if (!['inventoryForm', 'settingsForm', 'lookupForm'].includes(formId ?? ''))
        return;
    e.preventDefault();
    if (savePending || !form.reportValidity())
        return;
    const data = new FormData(form);
    if (formId === 'lookupForm') {
        showLookup(String(data.get('barcode') ?? ''));
        return;
    }
    if (!storageReady || conflictPending)
        return;
    const next = structuredClone(state);
    const value = (key) => Number(data.get(key));
    if (formId === 'inventoryForm') {
        const category = next.categories.find((c) => c.id === data.get('categoryId'));
        if (!category) {
            showError('This inventory item was not found. Please reopen it and try again.');
            return;
        }
        const stock = value('stock');
        const daily = value('daily');
        const priority = value('priority');
        const observation = String(data.get('observation') ?? '').trim();
        if (!Number.isFinite(stock) ||
            stock < 0 ||
            stock > 100000 ||
            !Number.isFinite(daily) ||
            daily < 0 ||
            daily > 1000 ||
            ![1, 2, 3].includes(priority) ||
            (observation !== '' &&
                (!Number.isFinite(Number(observation)) ||
                    Number(observation) < 0 ||
                    Number(observation) > 1000))) {
            showError('Please enter valid, non-negative stock and usage values.');
            return;
        }
        category.stock = stock;
        category.daily = daily;
        category.priority = priority;
        if (observation !== '')
            category.history = [...category.history, Number(observation)].slice(-30);
        recordEvent(next, 'Updated ' + category.name);
        void persist(next, 'Inventory saved and forecast recalculated.');
        return;
    }
    const budget = Math.round(value('budget') * 100);
    const horizon = value('horizon');
    const lead = value('lead');
    const weights = [
        value('priceWeight'),
        value('needWeight'),
        value('preferenceWeight'),
    ];
    if (!Number.isInteger(budget) ||
        budget < 0 ||
        budget > 20000 ||
        !Number.isInteger(horizon) ||
        horizon < 1 ||
        horizon > 90 ||
        !Number.isInteger(lead) ||
        lead < 0 ||
        lead > 14 ||
        weights.some((w) => !Number.isInteger(w) || w < 0 || w > 100)) {
        showError('Please check the budget, planning days and recommendation weights.');
        return;
    }
    next.prefs = {
        budget,
        horizon,
        lead,
        priceWeight: weights[0],
        needWeight: weights[1],
        preferenceWeight: weights[2],
        fragranceFree: data.has('fragranceFree'),
    };
    void persist(next, 'Preferences saved. All recommendations recalculated.');
});
document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element))
        return;
    const button = e.target.closest('button');
    if (savePending) {
        if (button || e.target.closest('a[href^="#"]'))
            e.preventDefault();
        return;
    }
    if (!button || button.disabled)
        return;
    if (button.hasAttribute('data-reload-latest')) {
        void reloadLatestData();
        return;
    }
    if (button.dataset.page || button.dataset.go) {
        go(button.dataset.page || button.dataset.go);
        return;
    }
    if (button.dataset.edit) {
        if (!storageReady || conflictPending)
            return;
        if (page !== 'inventory')
            go('inventory');
        const category = state.categories.find((c) => c.id === button.dataset.edit);
        if (!category)
            return;
        const form = getElement('inventoryForm');
        getElement('dialogTitle').textContent = 'Update ' + category.name;
        getElement('inventoryUnits').textContent =
            `Stock is measured in ${category.unit}; usage is ${category.unit} per day.`;
        message = '';
        error = false;
        for (const [key, fieldValue] of Object.entries({
            categoryId: category.id,
            stock: category.stock,
            daily: category.daily,
            observation: '',
            priority: category.priority,
        })) {
            form.elements.namedItem(key).value = String(fieldValue);
        }
        const dialog = getElement('inventoryDialog');
        dialog.oncancel = (event) => {
            if (savePending)
                event.preventDefault();
        };
        showStatus();
        dialog.showModal();
        return;
    }
    if ('close' in button.dataset) {
        getElement('inventoryDialog').close();
        return;
    }
    if (button.dataset.buy) {
        if (!storageReady || conflictPending)
            return;
        const item = plan().find((line) => line.choice.product?.id === button.dataset.buy);
        const count = Number(button.dataset.count);
        if (!item?.choice.product ||
            !Number.isInteger(count) ||
            count <= 0 ||
            count !== item.choice.count ||
            item.choice.cost > state.prefs.budget) {
            showError('This purchase plan changed. Please review the latest recommendation.');
            return;
        }
        const product = item.choice.product;
        if (!confirm(`Record ${count} × ${product.name} as purchased?`))
            return;
        const next = structuredClone(state);
        const category = next.categories.find((c) => c.id === product.category);
        category.stock += count * product.pack;
        next.prefs.budget -= item.choice.cost;
        recordEvent(next, `Purchased ${count} × ${product.name} (${money(item.choice.cost)})`);
        void persist(next, 'Purchase recorded. Inventory and remaining planning budget updated.');
        return;
    }
    if (button.dataset.lookup) {
        showLookup(button.dataset.lookup);
        window.scrollTo(0, 0);
        return;
    }
    if (button.id === 'calendarExport') {
        calendar();
        return;
    }
    if (button.id === 'exportData') {
        download('needwise-data.json', JSON.stringify(state, null, 2), 'application/json');
        return;
    }
    if (button.id === 'resetData' &&
        confirm('Reset all local NeedWise data to the demo household?')) {
        void persist(initialState(), 'Demo data reset.', true);
    }
});
function watchFormChanges(event) {
    if (!(event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement))
        return;
    if (event.target.closest('#inventoryForm, #settingsForm'))
        formDirty = true;
    if (event.target instanceof HTMLInputElement &&
        event.target.type === 'range') {
        const output = document.getElementById(event.target.name + 'Value');
        if (output)
            output.textContent = event.target.value;
    }
}
document.addEventListener('input', watchFormChanges);
document.addEventListener('change', watchFormChanges);
if (updateChannel)
    updateChannel.onmessage = () => {
        void refreshFromOtherTab();
    };
window.addEventListener('focus', () => {
    void refreshFromOtherTab();
});
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible')
        void refreshFromOtherTab();
});
window.addEventListener('hashchange', () => {
    if (savePending) {
        history.replaceState(null, '', `#${page}`);
        return;
    }
    const target = location.hash.slice(1);
    if (Object.hasOwn(pageLabels, target) && target !== page) {
        page = target;
        if (!conflictPending) {
            message = '';
            error = false;
        }
        render(true);
    }
});
try {
    state = await load();
    storageReady = true;
}
catch {
    startupWarning =
        'Saved data could not be loaded. Demo data is shown for review only. Reload to retry; use Reset demo data only if you intend to replace your saved data.';
}
page = location.hash.slice(1) || 'dashboard';
render();
