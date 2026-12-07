import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const scannerSource = (await readFile(new URL('../docs/assets/scanner.js', import.meta.url), 'utf8'))
  .replace(/^export (?=(?:async )?function)/gm, '');
const vendorSource = await readFile(new URL('../docs/vendor/zxing-wasm-3.1.8.js', import.meta.url), 'utf8');
const wasm = await readFile(new URL('../docs/vendor/zxing_reader-3.1.8.wasm', import.meta.url));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 100; i++) { if (check()) return; await wait(5); }
  assert.fail('Scanner did not reach the expected state.');
}

function mount(t, decoder = {}) {
  const dom = new JSDOM('<!doctype html><video></video>', {
    url: 'https://needwise.test/COMM2754-NeedWise/#lookup', runScripts: 'outside-only',
  });
  const { window } = dom;
  const video = window.document.querySelector('video');
  Object.defineProperties(video, { readyState: { value: 2 }, videoWidth: { value: 4 }, videoHeight: { value: 2 } });
  video.play = async () => {};
  video.pause = () => {};
  window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(32), width: 4, height: 2 }),
  });
  let stops = 0;
  const stream = { getTracks: () => [{ stop: () => { stops++; } }] };
  Object.defineProperty(window.navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
  window.ZXingWASM = {
    prepareZXingModule: async () => {}, purgeZXingModule() {},
    readBarcodes: async () => [], ...decoder,
  };
  window.eval(`${scannerSource}\nwindow.scanner = {startScanner, stopScanner, scanBarcodeImage};`);
  const api = window.scanner;
  t.after(() => { api.stopScanner(); dom.window.close(); });
  return { api, window, video, stream, stopped: () => stops };
}

test('photo scan uses the local decoder and explicitly locates the local wasm', async t => {
  let located, formats;
  const page = mount(t, {
    prepareZXingModule: async options => { located = options.overrides.locateFile('zxing_reader.wasm', 'https://cdn.example/'); },
    readBarcodes: async (_file, options) => { formats = options.formats; return [{ text: ' DEMO-01 ' }]; },
  });
  const file = new page.window.File(['image pixels'], 'qr.png', { type: 'image/png' });
  assert.equal(await page.api.scanBarcodeImage(file), 'DEMO-01');
  assert.equal(located, 'https://needwise.test/COMM2754-NeedWise/vendor/zxing_reader-3.1.8.wasm');
  assert.deepEqual([...formats], ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'QRCode']);
  assert.equal(page.stopped(), 0);
});

test('photo scan preserves the original UPC-E and rejects no-code or invalid files', async t => {
  let results = [{ text: '0042100005264', format: 'UPCE', extra: '{"UPCE":"04252614"}' }];
  const page = mount(t, { readBarcodes: async () => results });
  const file = new page.window.File(['pixels'], 'barcode.jpg', { type: 'image/jpeg' });
  assert.equal(await page.api.scanBarcodeImage(file), '04252614');
  results = [];
  await assert.rejects(page.api.scanBarcodeImage(file), /No supported barcode/);
  await assert.rejects(page.api.scanBarcodeImage(new page.window.File(['text'], 'note.txt', { type: 'text/plain' })), /Choose an image/);
});

test('a successful camera scan delivers once and stops its tracks and preview', async t => {
  const results = [], statuses = [];
  const page = mount(t, { readBarcodes: async () => [{ text: '5901234123457' }] });
  await page.api.startScanner(page.video, text => results.push(text), text => statuses.push(text));
  await until(() => results.length > 0);
  assert.deepEqual(results, ['5901234123457']);
  assert.equal(page.stopped(), 1);
  assert.equal(page.video.srcObject, null);
  assert.match(statuses.at(-1), /EAN\/UPC/);
  await wait(30);
  assert.equal(results.length, 1);
});

test('stopping while camera permission is pending stops the late stream', async t => {
  const page = mount(t);
  let grant, requested = false;
  page.window.navigator.mediaDevices.getUserMedia = () => {
    requested = true; return new Promise(resolve => { grant = resolve; });
  };
  const results = [];
  const starting = page.api.startScanner(page.video, value => results.push(value), () => {});
  await until(() => requested);
  page.api.stopScanner();
  grant(page.stream);
  await starting;
  assert.equal(page.stopped(), 1);
  assert.equal(page.video.srcObject ?? null, null);
  assert.deepEqual(results, []);
});

test('stopping during an in-flight decode ignores its late result', async t => {
  let finish, reading = false;
  const page = mount(t, { readBarcodes: () => {
    reading = true; return new Promise(resolve => { finish = resolve; });
  } });
  const results = [];
  await page.api.startScanner(page.video, value => results.push(value), () => {});
  await until(() => reading);
  page.api.stopScanner();
  finish([{ text: 'DEMO-01' }]);
  await wait(20);
  assert.deepEqual(results, []);
  assert.equal(page.stopped(), 1);
});

test('denied camera access gives photo/manual alternatives and no live stream', async t => {
  const page = mount(t);
  page.window.navigator.mediaDevices.getUserMedia = async () => { throw new page.window.DOMException('Denied', 'NotAllowedError'); };
  await assert.rejects(page.api.startScanner(page.video, () => {}, () => {}), /permission.*barcode photo.*manually/);
  assert.equal(page.stopped(), 0);
  assert.equal(page.video.srcObject ?? null, null);
});

test('a missing decoder script fails visibly and a subsequent photo scan can retry', async t => {
  const page = mount(t);
  delete page.window.ZXingWASM;
  const file = new page.window.File(['pixels'], 'barcode.png', { type: 'image/png' });
  const failed = page.api.scanBarcodeImage(file);
  const first = page.window.document.querySelector('script');
  assert.equal(first.src, 'https://needwise.test/COMM2754-NeedWise/vendor/zxing-wasm-3.1.8.js');
  first.onerror();
  await assert.rejects(failed, /could not load.*manually/);
  page.window.ZXingWASM = { prepareZXingModule: async () => {}, purgeZXingModule() {}, readBarcodes: async () => [{ text: 'DEMO-02' }] };
  assert.equal(await page.api.scanBarcodeImage(file), 'DEMO-02');
});

// Decode real generated pixels with the bundled WebAssembly, without network
// access. Camera lifecycle tests above deliberately use a mocked media device.
const context = { WebAssembly, TextDecoder, TextEncoder, Uint8Array, Uint8ClampedArray, ArrayBuffer, Blob, console };
vm.runInNewContext(vendorSource, context);
const decoder = context.ZXingWASM;
await decoder.prepareZXingModule({ fireImmediately: true, overrides: { wasmBinary: wasm } });
const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const right = left.map(bits => bits.replace(/[01]/g, digit => digit === '0' ? '1' : '0'));
const even = left.map(bits => bits.split('').reverse().map(digit => digit === '0' ? '1' : '0').join(''));
const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function ean13(code) {
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (parity[Number(code[0])][i - 1] === 'L' ? left : even)[Number(code[i])];
  bits += '01010';
  for (let i = 7; i < 13; i++) bits += right[Number(code[i])];
  return bits + '101';
}
function linearPixels(code) {
  const bits = '000000000000' + code + '000000000000';
  const width = bits.length * 3, height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 10; y < height - 10; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4, value = bits[Math.floor(x / 3)] === '1' ? 0 : 255;
    data[offset] = data[offset + 1] = data[offset + 2] = value;
  }
  return { data, width, height };
}
const options = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'QRCode'], tryHarder: true };
test('bundled decoder reads EAN-13, EAN-8, UPC-A and UPC-E pixels and rejects a bad checksum', async () => {
  const ean8 = '101' + '9638'.split('').map(digit => left[Number(digit)]).join('') + '01010' + '5074'.split('').map(digit => right[Number(digit)]).join('') + '101';
  const upceParity = 0x2C; // Number system 0, check digit 4.
  const upce = '101' + '425261'.split('').map((digit, i) => (upceParity & (1 << (5 - i)) ? even : left)[Number(digit)]).join('') + '010101';
  const cases = [
    [ean13('5901234123457'), '5901234123457', 'EAN13'],
    [ean8, '96385074', 'EAN8'],
    [ean13('0036000291452'), '0036000291452', 'EAN13'],
    [upce, '0042100005264', 'UPCE'],
  ];
  for (const [bits, expected, format] of cases) {
    const result = await decoder.readBarcodes(linearPixels(bits), options);
    assert.equal(result[0]?.text, expected);
    assert.equal(result[0]?.format, format);
  }
  const result = await decoder.readBarcodes(linearPixels(ean13('5901234123458')), options);
  assert.equal(result.length, 0, 'An incorrect check digit must not become a product code.');
});

test('bundled decoder reads a QR fixture containing the local DEMO-01 identifier', async () => {
  // QR version 1, including its four-module quiet zone.
  const rows = [
    '00000000000000000000000000000', '00000000000000000000000000000',
    '00000000000000000000000000000', '00000000000000000000000000000',
    '00001111111000111011111110000', '00001000001011101010000010000',
    '00001011101000111010111010000', '00001011101011001010111010000',
    '00001011101001001010111010000', '00001000001010010010000010000',
    '00001111111010101011111110000', '00000000000001000000000000000',
    '00001111101110010101010100000', '00000011010111011110011110000',
    '00001101101000101011010100000', '00000101000110111110010100000',
    '00001010011100101001000100000', '00000000000010001001010010000',
    '00001111111011010100111010000', '00001000001001100001110110000',
    '00001011101011010100101000000', '00001011101011011111010000000',
    '00001011101010001011011000000', '00001000001011011110011010000',
    '00001111111011001001001000000', '00000000000000000000000000000',
    '00000000000000000000000000000', '00000000000000000000000000000',
    '00000000000000000000000000000',
  ];
  const width = 116, height = 116, data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    const value = rows[Math.floor(y / 4)][Math.floor(x / 4)] === '1' ? 0 : 255;
    data[offset] = data[offset + 1] = data[offset + 2] = value;
  }
  const result = await decoder.readBarcodes({ data, width, height }, options);
  assert.equal(result[0]?.text, 'DEMO-01');
  assert.equal(result[0]?.format, 'QRCode');
});
