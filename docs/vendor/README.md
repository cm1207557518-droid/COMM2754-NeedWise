# Local barcode decoder

- Wrapper: `zxing-wasm` **3.1.8** (MIT, `ZXING-WASM-LICENSE.txt`).
- Source: https://github.com/Sec-ant/zxing-wasm
- npm release: https://www.npmjs.com/package/zxing-wasm/v/3.1.8
- Decoder core: ZXing-C++ (Apache-2.0, `ZXING-CPP-LICENSE.txt`).
- Core source: https://github.com/zxing-cpp/zxing-cpp
- Assets copied unchanged from the published npm package:
  - `dist/iife/reader/index.js` → `zxing-wasm-3.1.8.js`
  - `dist/reader/zxing_reader.wasm` → `zxing_reader-3.1.8.wasm`

Both files are served from this repository. `src/scanner` explicitly overrides
`locateFile` to use the local `.wasm`; no runtime CDN or product service is used.
Camera frames and image files stay in the browser. Supported scanner formats:
EAN-13, EAN-8, UPC-A, UPC-E and QR. A decoded value is looked up only in the
local catalogue; an unknown value can be linked to a manually entered product.

SHA-256:
- `zxing-wasm-3.1.8.js`: `7eae17ea3809796ea13b63d175a404dcea1e2f737697e90656fb374b16583758`
- `zxing_reader-3.1.8.wasm`: `8451d7fe72f3d8e9ced56c7b6805e8bab88a0c218bfcd25c47c0a999e8188f3d`
