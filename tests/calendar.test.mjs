import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { buildShoppingCalendar } from '../docs/assets/calendar.js';

function plan(buyIn = 0) {
  const category = { id: 'soap', name: 'Hand wash', unit: 'ml', stock: 10, daily: 9, priority: 2, history: [] };
  const product = { id: '10', category: 'soap', name: 'Fresh Hand Wash', pack: 250, price: 145, fragrance: 'yes', barcode: 'DEMO-10', ingredients: [], discount: 10 };
  return [{
    forecast: { category, rate: 9, days: 10 / 9, need: 260, buyIn },
    choice: { product, count: 2, cost: 290, coverage: 1, extra: 240, score: 10, reason: 'Demo' },
  }];
}

function property(content, name) {
  const unfolded = content.replace(/\r\n[ \t]/g, '');
  return unfolded.split('\r\n').find(line => line.startsWith(`${name}:`))?.slice(name.length + 1);
}

function stampDate(stamp) {
  return new Date(stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'));
}

test('empty plans and unfunded or unnecessary purchases do not produce an empty calendar download', () => {
  assert.deepEqual(buildShoppingCalendar([]), { content: null, eventCount: 0 });
  const unfunded = plan();
  unfunded[0].choice = { ...unfunded[0].choice, product: null, count: 0 };
  assert.deepEqual(buildShoppingCalendar(unfunded), { content: null, eventCount: 0 });
  const unnecessary = plan();
  unnecessary[0].forecast.need = 0;
  assert.deepEqual(buildShoppingCalendar(unnecessary), { content: null, eventCount: 0 });
});

test('repeat exports keep the category/date UID while refreshing the export timestamp', () => {
  const now = new Date(2026, 11, 7, 15, 0, 0);
  const first = buildShoppingCalendar(plan(), now);
  const second = buildShoppingCalendar(plan(), new Date(now.getTime() + 5 * 60_000));
  assert.equal(first.eventCount, 1);
  assert.equal(property(first.content, 'UID'), property(second.content, 'UID'));
  assert.notEqual(property(first.content, 'DTSTAMP'), property(second.content, 'DTSTAMP'));
  assert.match(property(first.content, 'UID'), /^needwise-soap-20261207@needwise\.local$/);
});

test('today and overdue exports schedule their advance alarm in the future', () => {
  for (const [hour, minute] of [[8, 30], [9, 0], [15, 45], [23, 50]]) {
    const now = new Date(2026, 11, 7, hour, minute, 12);
    for (const buyIn of [0, -2]) {
      const { content } = buildShoppingCalendar(plan(buyIn), now);
      const start = stampDate(property(content, 'DTSTART'));
      assert.ok(start.getTime() - 30 * 60_000 > now.getTime());
      assert.equal(stampDate(property(content, 'DTEND')).getTime() - start.getTime(), 30 * 60_000);
    }
  }
});

test('future purchases keep 09:00 on the planned local calendar day', () => {
  const now = new Date(2026, 11, 7, 15, 45, 0);
  const { content } = buildShoppingCalendar(plan(2), now);
  const start = stampDate(property(content, 'DTSTART'));
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 11);
  assert.equal(start.getDate(), 9);
  assert.equal(start.getHours(), 9);
  assert.equal(start.getMinutes(), 0);
});

test('local 09:00 survives both UK daylight-saving transitions', () => {
  const moduleUrl = new URL('../docs/assets/calendar.js', import.meta.url).href;
  const body = `import {buildShoppingCalendar} from ${JSON.stringify(moduleUrl)};
    const makePlan = ${plan.toString()};
    const readProperty = ${property.toString()};
    const readDate = ${stampDate.toString()};
    const results = [[2026,2,28],[2026,9,24]].map(([year,month,day]) => {
      const now = new Date(year,month,day,15,0,0);
      const start = readDate(readProperty(buildShoppingCalendar(makePlan(1),now).content,'DTSTART'));
      return [start.getHours(), start.getDate(), start.getTimezoneOffset()];
    });
    console.log(JSON.stringify(results));`;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', body], {
    env: { ...process.env, TZ: 'Europe/London' }, encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(output), [[9, 29, -60], [9, 25, 0]]);
});

test('calendar text escapes delimiters and folds UTF-8 lines without corrupting names', () => {
  const input = plan(1);
  input[0].forecast.category.name = 'Soap, refill; cabinet\\shelf\nline';
  input[0].choice.product.name = '洗手液'.repeat(40);
  const { content } = buildShoppingCalendar(input, new Date(2026, 11, 7, 8));
  assert.ok(content.endsWith('END:VCALENDAR\r\n'));
  assert.ok(content.split('\r\n').every(line => Buffer.byteLength(line, 'utf8') <= 75));
  assert.equal(property(content, 'SUMMARY'), 'Buy Soap\\, refill\\; cabinet\\\\shelf\\nline');
  assert.ok(property(content, 'DESCRIPTION').includes('洗手液'.repeat(40)));
  assert.match(property(content, 'DESCRIPTION'), /£2\.90/);
});

test('editable tasks export their chosen date and stable identity; completed and cancelled tasks are excluded', async () => {
  const { buildTaskCalendar } = await import('../docs/assets/calendar.js');
  const input = plan()[0];
  const task = { id: 'auto-soap-0', categoryId: 'soap', productId: '10', count: 2, date: '2026-12-12', status: 'postponed', manual: true, updatedAt: '2026-12-07T12:00:00Z' };
  const now = new Date(2026, 11, 7, 12);
  const first = buildTaskCalendar([task, { ...task, id: 'done', status: 'completed' }, { ...task, id: 'cancelled', status: 'cancelled' }], [input.choice.product], [input.forecast.category], now);
  assert.equal(first.eventCount, 1);
  assert.equal(stampDate(property(first.content, 'DTSTART')).getDate(), 12);
  const changed = buildTaskCalendar([{ ...task, date: '2026-12-15' }], [input.choice.product], [input.forecast.category], now);
  assert.equal(property(first.content, 'UID'), property(changed.content, 'UID'));
  assert.equal(stampDate(property(changed.content, 'DTSTART')).getDate(), 15);
  assert.match(property(changed.content, 'DESCRIPTION'), /2 x Fresh Hand Wash - £2\.90/);
});
