# Local receipt OCR assets

NeedWise loads these files only when the user requests receipt-photo reading. Image pixels and recognised text stay on the user's device. There is no runtime CDN, OCR service, API key or uploaded receipt endpoint. Text extraction can be wrong, so the app requires a review before recording purchases.

## Sources and versions

- Tesseract.js **6.0.1**, `dist/tesseract.min.js` and `dist/worker.min.js`, from the [official npm package](https://www.npmjs.com/package/tesseract.js/v/6.0.1). Apache-2.0 license and upstream distribution notices are included.
- Tesseract.js-core **6.0.0**, `tesseract-core-lstm.wasm.js`, from the [official core package](https://www.npmjs.com/package/tesseract.js-core/v/6.0.0). Apache-2.0 license is included. This is the universal LSTM build with embedded WebAssembly; it does not require SIMD. The app pins this supported explicit core-file path to keep the download smaller, accepting lower performance than a SIMD build.
- English and Simplified Chinese integer LSTM models from **@tesseract.js-data/eng 1.0.0** and **@tesseract.js-data/chi_sim 1.0.0**, each `4.0.0_best_int/<language>.traineddata.gz`. These are the language packages used by [Tesseract.js](https://github.com/naptha/tesseract.js). Package metadata identifies MIT for the distribution; upstream [Tesseract models](https://github.com/tesseract-ocr/tessdata_best) are Apache-2.0. The upstream tessdata repository also identifies Apache-2.0; a complete model license is included as TESSDATA-MODELS-LICENSE.txt. No package-level JavaScript wrapper from those language packages is used.

Downloaded language files:

- `https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz`
- `https://cdn.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0_best_int/chi_sim.traineddata.gz`

These download URLs are build-time provenance, not runtime dependencies. The gzip files were decompressed successfully, and the bundled core with both models read the generated `tests/fixtures/receipt-sample.png` without a network call. This test is not a claim about every real receipt, handwriting or phone.

## SHA-256

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `TESSDATA-MODELS-LICENSE.txt` | 11358 | `c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08` |
| `TESSERACT-CORE-LICENSE.txt` | 11358 | `c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08` |
| `TESSERACT-JS-LICENSE.txt` | 11357 | `b40930bbcf80744c86c46a12bc9da056641d722716c378f5659b9e555ef833e1` |
| `chi_sim.traineddata.gz` | 1718768 | `b8a23f10c7de500891eb458a8adc9cc58ab7f242f08b7d149f5e9aea4ad5db7c` |
| `eng.traineddata.gz` | 2952873 | `45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91` |
| `tesseract-core-lstm.wasm.js` | 3954181 | `775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687` |
| `tesseract.min.js` | 62961 | `10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b` |
| `tesseract.min.js.LICENSE.txt` | 149 | `cdf963ced7d25a0f98901a547647b4d6e2dbe0197fd78c87a059a87b0e542fe2` |
| `worker.min.js` | 111162 | `38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842` |
| `worker.min.js.LICENSE.txt` | 466 | `45f54171aeaa1d10c0c1a66f374b7bba1f02472b1487fbe892eec04f840002ac` |
