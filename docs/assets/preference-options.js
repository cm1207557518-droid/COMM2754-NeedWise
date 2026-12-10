import { catalogue } from "./household.js?v=0.4.35";

// Keep saved choices when a product is later removed from the catalogue.
function choiceValues(values, saved) {
  const choices = new Map();
  for (const value of [...saved, ...values]) {
    if (typeof value !== "string" || !value.trim()) continue;
    const label = value.trim();
    const key = label.toLowerCase();
    if (!choices.has(key)) choices.set(key, label);
  }
  return [...choices.values()].sort((a, b) => a.localeCompare(b));
}

export function preferenceOptions(state) {
  const products = catalogue(state);
  const brands = products.map((product) => product.brand);
  const ingredients = products.flatMap((product) => product.ingredients);
  return {
    preferredBrands: choiceValues(brands, state.prefs.preferredBrands ?? []),
    excludedBrands: choiceValues(brands, state.prefs.excludedBrands ?? []),
    excludedIngredients: choiceValues(
      ingredients,
      state.prefs.excludedIngredients ?? [],
    ),
  };
}

export function readPreferenceSelections(state, data) {
  const options = preferenceOptions(state);
  const selections = {};
  for (const name of Object.keys(options)) {
    const values = data.getAll(name);
    if (values.some((value) => !options[name].includes(value))) {
      throw new Error("Please choose brands and ingredients from the lists.");
    }
    selections[name] = [...new Set(values)];
  }
  return selections;
}
