import { money } from "./engine.js?v=0.3.1";
import { runLabExperiment } from "./lab.js?v=0.3.1";
import { escapeHtml, formatNumber, pageHeading } from "./ui.js?v=0.3.1";

function bar(label, value, maximum, displayed, kind) {
  const width = Math.max(
    0,
    Math.min(100, (value / Math.max(1, maximum)) * 100),
  );
  return `<div class="statbar"><span>${escapeHtml(label)}</span><div class="bar ${kind === "promotion" ? "orange" : ""}"><span style="width:${width}%"></span></div><strong>${escapeHtml(displayed)}</strong></div>`;
}

export function renderLabResults(result) {
  const maximumCost = Math.max(
    1,
    ...result.strategies.map((strategy) => strategy.summary.cost),
  );
  return /* HTML */ `<p class="notice">
      Experiment date ${escapeHtml(result.date)} · ${result.settings.horizon}
      days · ${formatNumber(result.settings.multiplier)}× normal consumption ·
      ${money(result.budget)} available after the monthly cap. No saved records
      are changed.
    </p>
    <div class="lab-strategy-grid">
      ${result.strategies
        .map(
          (strategy) =>
            `<section class="panel lab-strategy-card ${strategy.id}" data-lab-strategy="${strategy.id}"><span class="pill ${strategy.id === "demand" ? "" : "neutral"}">${strategy.id === "demand" ? "DEMAND FIRST" : "COMPARISON RULE"}</span><h2>${strategy.name}</h2><p class="muted">${strategy.description}</p><div class="value">${money(strategy.summary.cost)}</div><p class="field-hint">Calculated basket cost</p><dl class="comparison-facts"><div><dt>Demand coverage</dt><dd>${Math.round(strategy.summary.coverage * 100)}%</dd></div><div><dt>Unnecessary categories</dt><dd>${strategy.summary.unnecessary}</dd></div><div><dt>Categories with excess</dt><dd>${strategy.summary.extraCategories}</dd></div></dl></section>`,
        )
        .join("")}
    </div>
    <section class="panel lab-comparison">
      <h2>Same inputs. Different choices.</h2>
      <h3>Basket cost</h3>
      ${result.strategies
        .map((strategy) =>
          bar(
            strategy.name,
            strategy.summary.cost,
            maximumCost,
            money(strategy.summary.cost),
            strategy.id,
          ),
        )
        .join("")}
      <h3 class="chart-subheading">Demand coverage</h3>
      ${result.strategies
        .map((strategy) =>
          bar(
            strategy.name,
            strategy.summary.coverage,
            1,
            `${Math.round(strategy.summary.coverage * 100)}%`,
            strategy.id,
          ),
        )
        .join("")}
    </section>
    <div class="lab-trace-grid">
      ${result.strategies
        .map(
          (strategy) =>
            `<details class="panel"><summary>Follow the calculation · ${strategy.name}</summary><p class="field-hint">${strategy.id === "demand" ? "This is the selected basket allocated in inventory order after the optimiser has compared combinations. It is not a trace of the internal search." : "The rule visits essentials in inventory order, filters unaffordable or excluded products, sorts the remaining candidates, then deducts the selected pack."}</p><div class="lab-trace-scroll"><table class="lab-trace-table"><thead><tr><th>Essential / forecast gap</th><th>Choice and reason</th><th>Before</th><th>Cost</th><th>After</th></tr></thead><tbody>${strategy.trace.map((row) => `<tr><td>${escapeHtml(row.category)}<small>${formatNumber(row.need)} ${escapeHtml(row.unit)}</small></td><td><strong>${escapeHtml(row.chosen)}</strong><small>${escapeHtml(row.reason)}</small></td><td>${money(row.before)}</td><td>${money(row.cost)}</td><td>${money(row.after)}</td></tr>`).join("") || '<tr><td colspan="5">No essentials recorded. Add an essential before comparing choices.</td></tr>'}</tbody></table></div></details>`,
        )
        .join("")}
    </div>`;
}

export function renderLab(state) {
  return /* HTML */ `${pageHeading(
      "ALGORITHM LAB",
      "Change an input. Follow the calculation.",
      "Try a controlled experiment with the same household, product catalogue and firm exclusions under three rules.",
    )}
    <form class="panel lab-controls" id="labExperimentForm">
      <div class="formgrid">
        <label
          >Experiment allowance (£)<input
            name="budget"
            type="number"
            min="0"
            max="200"
            step="0.01"
            value="${state.prefs.budget / 100}"
            required /></label
        ><label
          >Planning period (days)<input
            name="horizon"
            type="number"
            min="1"
            max="90"
            step="1"
            value="${state.prefs.horizon}"
            required /></label
        ><label
          >Consumption scenario<select name="multiplier">
            <option value="0">No consumption</option>
            <option value="0.5">Half the normal use</option>
            <option value="1" selected>Normal use</option>
            <option value="1.5">50% more use</option>
            <option value="2">Twice the normal use</option>
            <option value="3">Three times the normal use</option>
          </select></label
        >
      </div>
      <div class="lab-experiment-actions">
        <button type="submit" class="primary">Run experiment</button
        ><span class="field-hint"
          >Valid input changes recalculate immediately. This experiment never
          saves to your household.</span
        >
      </div>
      <p id="labStatus" role="status" aria-live="polite">
        Ready to compare three strategies.
      </p>
    </form>
    <div id="labResults" aria-live="polite">
      ${renderLabResults(runLabExperiment(state))}
    </div>
    <details class="panel">
      <summary>Where the programming happens</summary>
      <p>
        Inputs become a temporary copy. A loop filters and sorts candidates;
        conditions decide whether a pack fits. NeedWise compares combinations
        before producing a basket. Each result is recalculated with the entered
        numbers.
      </p>
      <pre class="lab-code-example"><code>for each essential:
  keep products passing firm filters and remaining budget
  sort by the strategy's rule
  select a pack, or skip when none fits
  remaining budget = remaining budget - pack cost</code></pre>
      <p class="field-hint">
        See
        <a
          href="https://github.com/cm1207557518-droid/COMM2754-NeedWise/blob/main/src/lab.js"
          target="_blank"
          rel="noreferrer"
          >lab.js</a
        >
        for the experiment and
        <a
          href="https://github.com/cm1207557518-droid/COMM2754-NeedWise/blob/main/src/engine.js"
          target="_blank"
          rel="noreferrer"
          >engine.js</a
        >
        for forecasts and combination optimisation.
      </p>
    </details>
    <details class="panel help-details">
      <summary>What this experiment can and cannot show</summary>
      <p>
        All three rules receive the same dated stock, temporary consumption
        multiplier, planning days, monthly cap and firm filters. The extra
        multiplier combines with existing routine scenarios. NeedWise uses your
        selected ${escapeHtml(state.prefs.mode)} priority after demand and
        urgency. These are fresh comparison baskets, so saved manual task
        overrides are not applied.
      </p>
      <p>
        The two simple comparison rules buy at most one pack per essential and
        use inventory order, which affects their results. NeedWise can choose
        multiple packs and can skip sufficient stock. These different rules
        illustrate trade-offs, not a controlled user study or guaranteed
        superiority. Starting prices and discounts are synthetic; user-entered
        prices are dated records. No live price or real-world savings claim is
        made.
      </p>
    </details>`;
}

export function installLab(app) {
  function recalculate(reportInvalid = false) {
    const form = document.getElementById("labExperimentForm");
    if (!form || !app.canUse()) return;
    const status = document.getElementById("labStatus");
    if (!form.checkValidity()) {
      status.textContent =
        "Check the allowance and whole number of days; previous results are unchanged.";
      if (reportInvalid) form.reportValidity();
      return;
    }
    const fields = new FormData(form);
    try {
      const result = runLabExperiment(app.getState(), {
        budget: Math.round(Number(fields.get("budget")) * 100),
        horizon: Number(fields.get("horizon")),
        multiplier: Number(fields.get("multiplier")),
      });
      document.getElementById("labResults").innerHTML =
        renderLabResults(result);
      status.textContent =
        "Experiment recalculated. Your saved stock, budget and purchases are unchanged.";
    } catch (error) {
      status.textContent = error.message || "Check the experiment inputs.";
    }
  }
  document.addEventListener("submit", (event) => {
    if (
      !(event.target instanceof HTMLFormElement) ||
      event.target.id !== "labExperimentForm"
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    recalculate(true);
  });
  const changed = (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest("#labExperimentForm")
    )
      recalculate();
  };
  document.addEventListener("input", changed);
  document.addEventListener("change", changed);
}
