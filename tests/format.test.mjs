import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitPrice, buyByLabel } from '../docs/assets/format.js';
import { execFileSync } from 'node:child_process';
import { products } from '../docs/assets/data.js';

test('liquid unit prices retain meaningful penny values per 100 ml', () => {
  assert.equal(unitPrice(products.find(p => p.id === '04'), 'ml'), '£0.48 per 100 ml');
  assert.equal(unitPrice(products.find(p => p.id === '10'), 'ml'), '£0.58 per 100 ml');
});

test('countable supplies use singular per-item labels', () => {
  assert.equal(unitPrice(products.find(p => p.id === '13'), 'rolls'), '£0.55 per roll');
  assert.equal(unitPrice(products.find(p => p.id === '16'), 'bags'), '£0.10 per bag');
});

test('very small prices do not become a misleading zero', () => {
  assert.equal(unitPrice({ price: 1, pack: 1000 }, 'bags'), 'less than £0.01 per bag');
  assert.equal(unitPrice({ price: 100, pack: 0 }, 'ml'), 'Not available');
});

test('buy-by labels stay on the same local calendar date across a DST boundary', () => {
  const moduleUrl = new URL('../docs/assets/format.js', import.meta.url).href;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import {buyByLabel} from ${JSON.stringify(moduleUrl)}; console.log(buyByLabel(2,new Date(2026,9,24,0,30)));`],
    { env: { ...process.env, TZ: 'Europe/London' }, encoding: 'utf8' });
  assert.equal(output.trim(), '26 Oct');
  assert.equal(buyByLabel(0), 'Today');
  assert.equal(buyByLabel(Infinity), 'Not predicted');
});
