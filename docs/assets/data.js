export const seedCategories = [
  {
    id: "toothpaste",
    name: "Toothpaste",
    unit: "ml",
    stock: 35,
    daily: 3,
    priority: 3,
    history: [],
  },
  {
    id: "laundry",
    name: "Laundry detergent",
    unit: "ml",
    stock: 240,
    daily: 35,
    priority: 3,
    history: [],
  },
  {
    id: "shampoo",
    name: "Shampoo",
    unit: "ml",
    stock: 400,
    daily: 8,
    priority: 2,
    history: [],
  },
  {
    id: "soap",
    name: "Hand wash",
    unit: "ml",
    stock: 120,
    daily: 9,
    priority: 2,
    history: [],
  },
  {
    id: "paper",
    name: "Toilet paper",
    unit: "rolls",
    stock: 4,
    daily: 0.3,
    priority: 3,
    history: [],
  },
  {
    id: "bags",
    name: "Bin bags",
    unit: "bags",
    stock: 15,
    daily: 0.5,
    priority: 1,
    history: [],
  },
];
// Entire catalogue is synthetic. Barcodes are internal demo identifiers, not real GTINs.
const row = (
  id,
  category,
  name,
  pack,
  price,
  fragrance,
  discount,
  ingredients = [],
) => ({
  id,
  category,
  name,
  pack,
  price,
  fragrance,
  discount,
  ingredients,
  barcode: `DEMO-${id}`,
  brand:
    name.startsWith("Family") || name.startsWith("Bulk")
      ? "Family Home"
      : ["Simple", "Sensitive", "Gentle", "Plain"].some((word) =>
            name.startsWith(word),
          )
        ? "Gentle Home"
        : "Everyday Home",
  eco: ["05", "08", "11", "12", "13", "16", "17"].includes(id)
    ? "yes"
    : ["03", "06", "09", "15", "18"].includes(id)
      ? "no"
      : "unknown",
  ingredientsKnown: true,
  source: "NeedWise synthetic teaching dataset; attributes are illustrative",
  priceDate: "2026-12-07",
  priceType: "demo",
});
export const products = [
  row("01", "toothpaste", "Everyday Mint", 75, 190, "yes", 10, ["Flavour"]),
  row("02", "toothpaste", "Simple Paste", 100, 310, "no", 5),
  row("03", "toothpaste", "Family Mint", 150, 420, "yes", 25, ["Flavour"]),
  row("04", "laundry", "Everyday Wash", 750, 360, "yes", 8, ["Fragrance"]),
  row("05", "laundry", "Sensitive Wash", 1000, 520, "no", 5),
  row("06", "laundry", "Family Wash", 2000, 790, "yes", 35, ["Fragrance"]),
  row("07", "shampoo", "Daily Shampoo", 250, 250, "yes", 12, ["Fragrance"]),
  row("08", "shampoo", "Gentle Shampoo", 300, 430, "no", 5),
  row("09", "shampoo", "Family Shampoo", 750, 650, "yes", 40, ["Fragrance"]),
  row("10", "soap", "Fresh Hand Wash", 250, 145, "yes", 10, ["Fragrance"]),
  row("11", "soap", "Plain Hand Wash", 300, 250, "no", 0),
  row("12", "soap", "Refill Pouch", 500, 320, "no", 30),
  row("13", "paper", "Essential Rolls", 4, 220, "no", 5),
  row("14", "paper", "Soft Rolls", 6, 380, "no", 15),
  row("15", "paper", "Bulk Rolls", 12, 650, "no", 35),
  row("16", "bags", "Small Pack", 15, 150, "no", 0),
  row("17", "bags", "Standard Pack", 30, 270, "no", 10),
  row("18", "bags", "Bulk Pack", 60, 490, "no", 30),
];
