const MINUTE = 60_000;
const alarmLead = 30 * MINUTE;
const encoder = new TextEncoder();
function utcStamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function escapeText(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}
// iCalendar folds content lines at 75 UTF-8 octets, without splitting a code point.
function foldLine(line) {
  const folded = [];
  let current = "";
  let octets = 0;
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (octets + length > 75) {
      folded.push(current);
      current = " ";
      octets = 1;
    }
    current += character;
    octets += length;
  }
  folded.push(current);
  return folded.join("\r\n");
}

/** Export the dates the user actually chose, including postponed purchases. */
export function buildTaskCalendar(tasks, products, categories, now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid calendar export time.");
  const lines = [];
  let eventCount = 0;
  for (const task of tasks) {
    if (
      !["planned", "postponed"].includes(task.status) ||
      task.issue ||
      !Number.isInteger(task.count) ||
      task.count < 1
    )
      continue;
    const product = products.find((item) => item.id === task.productId);
    const category = categories.find((item) => item.id === task.categoryId);
    if (!product || !category || !/^\d{4}-\d{2}-\d{2}$/.test(task.date)) continue;
    let start = new Date(task.date + "T09:00:00");
    if (!Number.isFinite(start.getTime())) continue;
    if (start.getTime() - alarmLead <= now.getTime()) {
      start = new Date(now.getTime() + 60 * MINUTE);
      start.setSeconds(0, 0);
    }
    const end = new Date(start.getTime() + 30 * MINUTE);
    lines.push(
      "BEGIN:VEVENT",
      `UID:needwise-task-${encodeURIComponent(task.id)}@needwise.local`,
      `DTSTAMP:${utcStamp(now)}`,
      `LAST-MODIFIED:${utcStamp(now)}`,
      `DTSTART:${utcStamp(start)}`,
      `DTEND:${utcStamp(end)}`,
      `SUMMARY:${escapeText(`Buy ${category.name}`)}`,
      `DESCRIPTION:${escapeText(`${task.count} x ${product.name} - £${((task.count * product.price) / 100).toFixed(2)}\nChosen shopping date: ${task.date}. Catalogue estimate; check your actual stock and current store price.`)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "TRIGGER:-PT30M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(`Buy ${category.name}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
    eventCount++;
  }
  if (!eventCount) return { content: null, eventCount: 0 };
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NeedWise//Shopping tasks//EN",
    "CALSCALE:GREGORIAN",
    ...lines,
    "END:VCALENDAR",
  ];
  return { content: calendar.map(foldLine).join("\r\n") + "\r\n", eventCount };
}
