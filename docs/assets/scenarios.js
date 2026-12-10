import { escapeHtml, field } from "./ui.js?v=0.4.29";

const types = ["visitors", "away", "custom"];

function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
}

function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function scenarioType(item) {
  return types.includes(item?.scenarioType) ? item.scenarioType : "custom";
}

function multiplierFor(item) {
  const type = scenarioType(item);
  if (type === "away") return 0;
  return item.multiplier ?? (type === "visitors" ? 4 : NaN);
}

export function scenariosOn(prefs, date) {
  if (!validDate(date) || !Array.isArray(prefs?.adjustments)) return [];
  return prefs.adjustments.filter((item) => {
    if (!item || typeof item !== "object") return false;
    const multiplier = multiplierFor(item);
    return (
      validDate(item.start) &&
      validDate(item.end) &&
      item.start <= item.end &&
      date >= item.start &&
      date <= item.end &&
      Number.isFinite(multiplier) &&
      multiplier >= 0 &&
      multiplier <= 5
    );
  });
}

export function scenarioMultiplier(prefs, date) {
  const active = scenariosOn(prefs, date);
  // A pause remains zero even if many other overlapping factors overflow.
  if (active.some((item) => multiplierFor(item) === 0)) return 0;
  return active.reduce((value, item) => value * multiplierFor(item), 1);
}

export function readScenario(values) {
  if (
    !values ||
    typeof values !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(values))
  )
    throw new Error("Review the scenario fields before saving.");
  const type = values.scenarioType ?? "custom";
  if (!types.includes(type))
    throw new Error("Choose visitors, away or custom for the scenario type.");
  const id = values.scenarioId ?? values.id ?? "";
  if (typeof id !== "string")
    throw new Error("The scenario identifier is invalid.");
  const label = typeof values.label === "string" ? values.label.trim() : "";
  if (!label || label.length > 60)
    throw new Error("Enter a scenario name of at most 60 characters.");
  if (
    !validDate(values.start) ||
    !validDate(values.end) ||
    values.start > values.end
  )
    throw new Error("Choose valid start and end dates, with the end on or after the start.");
  const missing = values.multiplier === undefined || values.multiplier === null ||
    (typeof values.multiplier === "string" && !values.multiplier.trim());
  const multiplier = type === "away" ? 0 :
    missing && type === "visitors" ? 4 :
      !missing && ["string", "number"].includes(typeof values.multiplier)
        ? Number(values.multiplier) : NaN;
  if (!Number.isFinite(multiplier) || multiplier < 0 || multiplier > 5)
    throw new Error("The consumption multiplier must be between 0 and 5.");
  return {
    id,
    scenarioType: type,
    label,
    start: values.start,
    end: values.end,
    multiplier,
  };
}

export function renderScenarioFields(item = {}) {
  const type = scenarioType(item);
  const multiplier = type === "away" ? 0 : item.multiplier ?? (type === "visitors" ? 4 : 1);
  const start = item.start || localToday();
  return /* HTML */ `<input type="hidden" name="scenarioId" value="${escapeHtml(item.id || "")}" />
    <label>Scenario type<select name="scenarioType" required>
      ${[["visitors", "Visitors"], ["away", "Away"], ["custom", "Custom"]]
        .map(([value, label]) => `<option value="${value}" ${type === value ? "selected" : ""}>${label}</option>`)
        .join("")}
    </select></label>
    ${field("Scenario name", "label", item.label || "",
      'type="text" maxlength="60" placeholder="Holiday / guests" required')}
    ${field("Start date", "start", start, 'type="date" required')}
    ${field("End date", "end", item.end || start, 'type="date" required')}
    ${field("Consumption multiplier", "multiplier", multiplier,
      `type="number" min="0" max="5" step="any" required ${type === "away" ? 'readonly aria-readonly="true"' : ""}`)}`;
}
