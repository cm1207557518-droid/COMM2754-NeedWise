import { addDays, isISODate, todayISO } from "./engine.js";
import { renderTemplate, replaceContent, replaceText, field, view, optionMarkup } from "./ui.js";

// 从相机或图片读取条码
const readOptions = {
  formats: ["EAN13", "EAN8", "UPCA", "UPCE", "QRCode"],
  tryHarder: true,
  maxNumberOfSymbols: 1,
};
let decoderLoading = null;
let session = 0;
let stream = null;
let preview = null;
let nextFrame;
function resultText(result) {
  // The decoder expands UPC-E to GTIN-13. Keep the short code printed on the
  // pack so a manually entered UPC-E can find the same local product.
  if (result?.format === "UPCE" && result.extra) {
    try {
      const original = JSON.parse(result.extra).UPCE;
      if (typeof original === "string" && /^\d{8}$/.test(original)) return original;
    } catch {
      /* Fall back to the decoded value when extra data is absent. */
    }
  }
  return result?.text.trim() ?? "";
}

function loadDecoder() {
  if (decoderLoading) return decoderLoading;
  decoderLoading = new Promise((resolve, reject) => {
    const prepare = (decoder) => {
      decoder
        .prepareZXingModule({
          fireImmediately: true,
          overrides: {
            locateFile: () => new URL("./vendor/zxing_reader-3.1.8.wasm", document.baseURI).href,
          },
        })
        .then(() => resolve(decoder))
        .catch(reject);
    };
    if (window.ZXingWASM) {
      prepare(window.ZXingWASM);
      return;
    }
    const script = document.createElement("script");
    script.src = new URL("./vendor/zxing-wasm-3.1.8.js", document.baseURI).href;
    script.async = true;
    script.onload = () => {
      if (window.ZXingWASM) prepare(window.ZXingWASM);
      else {
        script.remove();
        reject(new Error("Decoder missing."));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Decoder unavailable."));
    };
    document.head.append(script);
  }).catch(() => {
    decoderLoading = null;
    window.ZXingWASM?.purgeZXingModule();
    throw new Error("The barcode reader could not load. Try again, or enter the code manually.");
  });
  return decoderLoading;
}

export function stopScanner() {
  // Invalidate permission prompts and in-progress reads as well as the timer.
  // A late camera stream is stopped before it can attach to the preview.
  session++;
  if (nextFrame !== undefined) clearTimeout(nextFrame);
  nextFrame = undefined;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  if (preview) {
    preview.pause();
    preview.srcObject = null;
  }
  preview = null;
}

function cameraError(error) {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return new Error(
      "Camera permission was not granted. Upload a barcode photo or enter the code manually.",
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new Error("No camera was found. Upload a barcode photo or enter the code manually.");
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return new Error(
      "The camera is busy or unavailable. Close other camera apps, or upload a barcode photo.",
    );
  }
  return new Error("The camera could not start. Try a barcode photo or enter the code manually.");
}

export async function startScanner(video, onResult, onStatus) {
  stopScanner();
  const ownSession = session;
  const stop = () => {
    if (session === ownSession) stopScanner();
  };
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Camera scanning is unavailable here. Use HTTPS, upload a barcode photo, or enter the code manually.",
    );
  }
  onStatus("Preparing the barcode reader…");
  const decoder = await loadDecoder();
  if (session !== ownSession) return stop;
  onStatus("Allow camera access to scan. You can also use a barcode photo.");
  try {
    const opened = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
    });
    if (session !== ownSession) {
      opened.getTracks().forEach((track) => track.stop());
      return stop;
    }
    stream = opened;
    preview = video;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = opened;
    await video.play();
  } catch (error) {
    if (session !== ownSession) return stop;
    stop();
    throw cameraError(error);
  }
  if (session !== ownSession) return stop;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    stop();
    throw new Error(
      "Camera images cannot be read in this browser. Upload a barcode photo or enter the code manually.",
    );
  }
  onStatus("Point the camera at an EAN/UPC barcode or QR code. Keep the whole code in view.");
  async function scanFrame() {
    if (session !== ownSession) return;
    if (video.readyState >= 2 && video.videoWidth > 0) {
      try {
        const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const results = await decoder.readBarcodes(pixels, readOptions);
        if (session !== ownSession) return;
        const value = resultText(results[0]);
        if (value) {
          stop();
          onResult(value);
          return;
        }
      } catch {
        if (session !== ownSession) return;
        stop();
        onStatus(
          "The camera image could not be read. Upload a clear barcode photo or enter the code manually.",
        );
        return;
      }
    }
    if (session === ownSession)
      nextFrame = setTimeout(() => {
        void scanFrame();
      }, 250);
  }
  nextFrame = setTimeout(() => {
    void scanFrame();
  }, 0);
  return stop;
}

export async function scanBarcodeImage(file) {
  stopScanner();
  const ownSession = session;
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image of a barcode, such as a JPG or PNG.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 15 MB.");
  }
  const decoder = await loadDecoder();
  if (session !== ownSession) throw new Error("Scan cancelled.");
  try {
    const results = await decoder.readBarcodes(file, readOptions);
    if (session !== ownSession) throw new Error("Scan cancelled.");
    const value = resultText(results[0]);
    if (value) return value;
  } catch (error) {
    if (session !== ownSession) throw new Error("Scan cancelled.");
    // An unsupported image or a readable image without a barcode has the same
    // useful next steps. Nothing has been saved or added to the catalogue.
  }
  throw new Error(
    "No supported barcode was found. Try a sharp JPG or PNG showing the whole code, or enter it manually.",
  );
}

// 在浏览器里读取小票，核对后再记入库存
let receiptLibrary = null;
let receiptSession = null;

function receiptAbortError() {
  const error = new Error("Receipt reading cancelled.");
  error.name = "AbortError";
  return error;
}

function loadReceiptLibrary() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (receiptLibrary) return receiptLibrary;
  receiptLibrary = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("./vendor/ocr/tesseract.min.js", document.baseURI).href;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else {
        script.remove();
        reject(new Error("Receipt reader unavailable."));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Receipt reader unavailable."));
    };
    document.head.append(script);
  }).catch(() => {
    receiptLibrary = null;
    throw new Error("The local receipt reader could not load. Paste the receipt text below, or try again.");
  });
  return receiptLibrary;
}

export function stopReceiptRecognition() {
  const previous = receiptSession;
  receiptSession = null;
  if (!previous) return;
  previous.cancelled = true;
  previous.rejectCancel(receiptAbortError());
  if (previous.worker) Promise.resolve(previous.worker.terminate()).catch(() => {});
}

// OCR runs on this device. Text is only a draft until the user checks the rows.
export async function recognizeReceipt(file, onProgress = () => {}, signal) {
  if (!file || !file.type?.startsWith("image/"))
    throw new Error("Choose a JPG or PNG receipt image, or paste its text.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a receipt image smaller than 10 MB.");
  if (signal?.aborted) throw receiptAbortError();
  stopReceiptRecognition();
  let rejectCancel;
  const cancelled = new Promise((_, reject) => {
    rejectCancel = reject;
  });
  const session = { cancelled: false, worker: null, rejectCancel };
  receiptSession = session;
  const stop = () => {
    if (receiptSession === session) stopReceiptRecognition();
  };
  signal?.addEventListener("abort", stop, { once: true });
  const progress = (text) => {
    if (receiptSession === session && !session.cancelled) onProgress(text);
  };
  try {
    progress("Loading the local receipt reader…");
    const library = await Promise.race([loadReceiptLibrary(), cancelled]);
    const base = new URL("./vendor/ocr/", document.baseURI).href;
    const creating = library
      .createWorker(["eng", "chi_sim"], 1, {
        workerPath: base + "worker.min.js",
        corePath: base + "tesseract-core-lstm.wasm.js",
        langPath: base.replace(/\/$/, ""),
        workerBlobURL: false,
        cacheMethod: "none",
        gzip: true,
        logger: (event) => {
          const percent = Number.isFinite(event.progress) ? ` ${Math.round(event.progress * 100)}%` : "";
          progress(`${event.status || "Reading receipt"}${percent}`);
        },
      })
      .then(async (worker) => {
        if (session.cancelled || receiptSession !== session) {
          await worker.terminate();
          throw receiptAbortError();
        }
        session.worker = worker;
        return worker;
      });
    const worker = await Promise.race([creating, cancelled]);
    await Promise.race([
      worker.setParameters({
        tessedit_pageseg_mode: 6,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      }),
      cancelled,
    ]);
    const result = await Promise.race([worker.recognize(file), cancelled]);
    const text = result.data?.text?.trim() || "";
    if (!text) throw new Error("No readable text was found. Try a clear, upright photo or paste the text.");
    progress("Text read. Check the item names, quantities, dates and prices before saving.");
    return text;
  } catch (error) {
    if (session.cancelled || signal?.aborted || error?.name === "AbortError") throw receiptAbortError();
    throw new Error(
      error?.message?.includes("Paste") || error?.message?.includes("No readable")
        ? error.message
        : "The receipt could not be read. Try a clearer photo, or paste the text below.",
    );
  } finally {
    signal?.removeEventListener("abort", stop);
    if (receiptSession === session) receiptSession = null;
    if (session.worker) await Promise.resolve(session.worker.terminate()).catch(() => {});
  }
}

function normalisedLabel(value) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function receiptDate(text, referenceDate) {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  const british = !iso && text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\b/);
  const date = iso
    ? `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`
    : british
      ? `${british[3]}-${british[2].padStart(2, "0")}-${british[1].padStart(2, "0")}`
      : null;
  return date && isISODate(date) ? { date, supplied: true } : { date: referenceDate, supplied: false };
}

function receiptCategory(text, categories) {
  const aliases = {
    toothpaste: /tooth\s*paste|牙膏/i,
    laundry: /laundry|detergent|washing liquid|洗衣/i,
    shampoo: /shampoo|洗发|洗髮/i,
    soap: /hand\s*wash|hand\s*soap|洗手/i,
    paper: /toilet\s*(?:paper|roll)|tissue|卫生纸|厕纸|卷纸/i,
    bags: /bin\s*bag|trash\s*bag|garbage\s*bag|垃圾袋/i,
  };
  const label = normalisedLabel(text);
  return categories.find(
    (category) => label.includes(normalisedLabel(category.name)) || aliases[category.id]?.test(text),
  );
}

// A deliberately conservative receipt parser. A price is a candidate total,
// and missing pack sizes/categories stay missing instead of becoming stock.
export function parseReceiptText(text, knownProducts = [], categories = [], referenceDate = todayISO()) {
  if (!isISODate(referenceDate)) throw new Error("Choose a valid receipt date.");
  if (typeof text !== "string" || !text.trim()) throw new Error("Paste or read some receipt text first.");
  if (text.length > 30000) throw new Error("Use one receipt at a time, up to 30,000 characters.");
  const normal = text.normalize("NFKC").replace(/\r/g, "");
  const foundDate = receiptDate(normal, referenceDate);
  const rows = [];
  for (const rawline of normal
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)) {
    if (
      /^(?:sub\s*total|grand\s*total|total|cash|change|visa|mastercard|payment|vat|tax|balance|合计|总计|实付|应付|找零|现金|收款|优惠|折扣|税额)[\s:：£¥￥\d.,+*%\-/]*$/i.test(
        rawline,
      )
    )
      continue;
    if (
      /^[-–—]/.test(rawline) ||
      /[-−]\s*[£¥￥]?\s*\d+[.,]\d{2}\s*$/.test(rawline) ||
      /\b(?:refund|returned|return)\b|退货|退款/i.test(rawline) ||
      /(?:discount|saving|coupon|优惠|折扣)\s*[:：-]?\s*[£¥￥]?\s*\d/i.test(rawline)
    )
      continue;
    const price =
      rawline.match(/(?:£\s*|GBP\s*|[¥￥]\s*)?(\d{1,4}(?:[.,]\d{2}))\s*(?:[A-Z])?$/i) ||
      rawline.match(/(?:£\s*|GBP\s*|[¥￥]\s*)(\d{1,4})\s*$/i);
    const label = normalisedLabel(rawline);
    const exactProduct = knownProducts
      .filter((product) => {
        const name = normalisedLabel(product.name);
        return name.length >= 4 && label.includes(name);
      })
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (!price && !exactProduct) continue;
    const needsReview = ["Review the recognised name, amount and price against the receipt."];
    const category = exactProduct
      ? categories.find((item) => item.id === exactProduct.category)
      : receiptCategory(rawline, categories);
    let name = (price ? rawline.slice(0, price.index) : rawline)
      .replace(/^\d+\s*[x×]\s*/i, "")
      .replace(/\s+[x×]\s*\d+\s*$/i, "")
      .trim();
    if (!name || !/[\p{L}]/u.test(name)) continue;
    const quantity =
      rawline.match(/^\s*(\d{1,3})\s*[x×]\s*/i) ||
      rawline.match(/\b(?:qty\s*[:=]?\s*)(\d{1,3})\b/i) ||
      rawline.match(/\s[x×]\s*(\d{1,3})\b/i);
    const count = quantity ? Number(quantity[1]) : 1;
    if (!quantity) needsReview.push("Pack count assumed to be 1.");
    if (quantity && count > 1)
      needsReview.push("The final price is treated as this line's total, not each pack's price; check it.");
    const packMatch =
      rawline.match(
        /(\d+(?:\.\d+)?)\s*(ml|millilitres?|litres?|l|rolls?|bags?|tablets?|pcs?|毫升|升|卷|袋|片)\b/i,
      ) || rawline.match(/(\d+(?:\.\d+)?)\s*(毫升|升|卷|袋|片)/);
    let pack = exactProduct?.pack;
    if (packMatch) {
      const unit = packMatch[2].toLowerCase();
      const receiptUnit = /^(?:l|litre|litres|升)$/.test(unit)
        ? "ml"
        : /^(?:ml|millilitre|millilitres|毫升)$/.test(unit)
          ? "ml"
          : /^(?:roll|rolls|卷)$/.test(unit)
            ? "rolls"
            : /^(?:bag|bags|袋)$/.test(unit)
              ? "bags"
              : /^(?:tablet|tablets|片)$/.test(unit)
                ? "tablets"
                : unit;
      const converted = Number(packMatch[1]) * (/^(?:l|litre|litres|升)$/.test(unit) ? 1000 : 1);
      if (category && receiptUnit === category.unit) pack = converted;
      else {
        pack = undefined;
        needsReview.push("Check the amount per pack in the selected essential's unit.");
      }
    }
    if (!pack) needsReview.push("Enter the amount per pack; it could not be established.");
    if (!category) needsReview.push("Choose the household essential this purchase belongs to.");
    const foreignCurrency = /[¥￥]/.test(rawline);
    let totalCost =
      price && !foreignCurrency ? Math.round(Number(price[1].replace(",", ".")) * 100) : undefined;
    if (foreignCurrency)
      needsReview.push("This line uses a non-GBP currency. Enter the total in GBP manually.");
    if (!Number.isSafeInteger(totalCost) || totalCost <= 0 || totalCost > 20000) {
      totalCost = undefined;
      needsReview.push("Enter a valid total price in GBP.");
    }
    if (foundDate.date > referenceDate)
      needsReview.push("The recognised date is in the future; correct it before saving.");
    if (!foundDate.supplied)
      needsReview.push("No receipt date found; today's date is prefilled for review.");
    const productId =
      exactProduct && (!packMatch || pack === exactProduct.pack) ? exactProduct.id : undefined;
    if (exactProduct && packMatch && pack !== exactProduct.pack)
      needsReview.push("The pack amount differs from the saved product; check it.");
    rows.push({
      id: "receipt-" + (rows.length + 1),
      name: name.slice(0, 120),
      categoryId: category?.id || "",
      ...(productId ? { productId } : {}),
      ...(pack ? { pack } : {}),
      count,
      ...(totalCost !== undefined
        ? {
            totalCost,
            unitPrice: totalCost % count === 0 ? totalCost / count : undefined,
          }
        : {}),
      date: foundDate.date,
      needsReview,
      rawline,
    });
    if (rows.length > 40)
      throw new Error("Use up to 40 product lines at a time. Split this receipt text into smaller parts.");
  }
  if (!rows.length)
    throw new Error(
      "No product lines were identified. Try a line such as ‘Hand wash 250 ml £2.50’, or add the product manually.",
    );
  return rows;
}

function scenarioDates(text, referenceDate) {
  const isoDates = text.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || [];
  const duration = text.match(/(?:for\s*)?(\d{1,2})\s*(?:days?\b|天)/i);
  const chineseDuration = text.match(/([一二三四五六七八九十两]+)天/);
  const digits = {
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  const words = chineseDuration?.[1];
  const chineseLength = words
    ? words.includes("十")
      ? (digits[words.split("十")[0]] || 1) * 10 + (digits[words.split("十")[1]] || 0)
      : digits[words]
    : null;
  const length = duration ? Number(duration[1]) : chineseLength;
  if (/几天|a few days|some days/i.test(text))
    throw new Error("Please give a specific duration or an explicit start and end date.");
  if (length !== null && (length < 1 || length > 90))
    throw new Error("Choose a duration between 1 and 90 days.");
  let start, end;
  if (isoDates.length > 2) throw new Error("Use one date range at a time.");
  if (isoDates.length) {
    start = isoDates[0];
    end = isoDates[1];
    if (!end && length) end = addDays(start, length - 1);
  } else {
    const chinese = text.match(
      /(?:(20\d{2})年)?(\d{1,2})月(\d{1,2})(?:日|号)?\s*(?:到|至|—|–|-|~)\s*(?:(\d{1,2})月)?(\d{1,2})(?:日|号)?/,
    );
    if (chinese) {
      const year = Number(chinese[1] || referenceDate.slice(0, 4));
      const firstMonth = Number(chinese[2]);
      const lastMonth = Number(chinese[4] || firstMonth);
      start = `${year}-${String(firstMonth).padStart(2, "0")}-${chinese[3].padStart(2, "0")}`;
      end = `${year + (lastMonth < firstMonth ? 1 : 0)}-${String(lastMonth).padStart(2, "0")}-${chinese[5].padStart(2, "0")}`;
    } else if (/next\s+week|下周|下星期/i.test(text)) {
      const weekday = (new Date(referenceDate + "T12:00:00").getDay() + 6) % 7;
      start = addDays(referenceDate, 7 - weekday);
      end = addDays(start, (length || 7) - 1);
    } else if (/this\s+weekend|本周末|这个周末/i.test(text)) {
      const weekday = new Date(referenceDate + "T12:00:00").getDay();
      start = addDays(referenceDate, (6 - weekday + 7) % 7);
      end = length ? addDays(start, length - 1) : addDays(start, 1);
    } else if (/tomorrow|明天/i.test(text)) {
      start = addDays(referenceDate, 1);
      if (length) end = addDays(start, length - 1);
    } else if (/\btoday\b|今天/i.test(text)) {
      start = referenceDate;
      if (length) end = addDays(start, length - 1);
    }
  }
  if (!start || !end)
    throw new Error(
      "Include a clear date range, such as '2026-12-14 to 2026-12-20' or 'away next week for 7 days'. You can also fill the dates manually.",
    );
  if (!isISODate(start) || !isISODate(end) || start > end)
    throw new Error("The date range is invalid. Please enter the start and end dates manually.");
  if (Math.round((Date.parse(end) - Date.parse(start)) / 86400000) > 89)
    throw new Error("Use a routine adjustment of at most 90 days.");
  return { start, end };
}

// A supported-language shortcut, not a general language model. It only drafts
// a routine change; the existing editable form is the confirmation step.
export function parseRoutineSentence(text, referenceDate = todayISO()) {
  if (typeof text !== "string" || !text.trim() || text.length > 500)
    throw new Error("Enter one short travel or visitor sentence, up to 500 characters.");
  if (!isISODate(referenceDate)) throw new Error("A valid reference date is needed.");
  const sentence = text.normalize("NFKC").trim();
  const travel = /\b(?:travel|away|holiday|vacation)\b|out of town|出门|出差|旅行|旅游|不在家/i.test(
    sentence,
  );
  const guests = /\b(?:guests?|visitors?)\b|来客|客人|访客|朋友.*来/i.test(sentence);
  const multiplierMatch =
    sentence.match(/(?:[x×]\s*)(\d+(?:\.\d+)?)/i) || sentence.match(/(\d+(?:\.\d+)?)\s*(?:[x×]|倍)/i);
  const percent = sentence.match(/(\d{1,3})\s*%\s*more|(?:多用|增加)\s*(\d{1,3})\s*%/i);
  let multiplier = multiplierMatch
    ? Number(multiplierMatch[1])
    : percent
      ? 1 + Number(percent[1] || percent[2]) / 100
      : travel
        ? 0
        : null;
  if (!travel && !guests && multiplier === null)
    throw new Error("Use a travel or visitor routine, or include a clear multiplier such as 1.5x.");
  if (multiplier === null)
    throw new Error(
      "For visitors, include how much usage changes, for example ‘guests next week, 1.5x usage’. You can choose the multiplier manually.",
    );
  if (!Number.isFinite(multiplier) || multiplier < 0 || multiplier > 5)
    throw new Error("The consumption multiplier must be between 0 and 5.");
  const dates = scenarioDates(sentence, referenceDate);
  return {
    label: travel ? "Travel / away" : guests ? "Visitors" : "Routine change",
    scenarioType: travel && multiplier === 0 ? "away" : guests && !travel ? "visitors" : "custom",
    ...dates,
    multiplier,
    reason:
      travel && !multiplierMatch && !percent
        ? "Travel shortcut proposes paused household usage. Check that everyone is away, then review the dates and multiplier before saving."
        : "Local rules extracted the date range and multiplier. Review the editable fields before saving.",
  };
}

// 小票核对表单
export function renderReceiptPanel(state) {
  return renderTemplate("receipt-panel", (root) => {
    replaceContent(root, "receipt-panel", !state.categories.length ? renderTemplate("receipt-notice") : "");
  });
}

export function renderReceiptReview(rows, state) {
  if (!rows.length) return "";
  return renderTemplate("receipt-review", (root) => {
    replaceContent(
      root,
      "receipt-review-list",
      rows
        .map((row) =>
          renderTemplate("receipt-row", (root) => {
            view(root, "selected").setAttribute("value", row.id);
            view(root, "selected").toggleAttribute(
              "checked",
              row.categoryId && row.pack && row.totalCost !== undefined,
            );
            view(root, "category-select").setAttribute("name", "category-" + row.id);
            replaceText(root, "rawline", row.rawline);
            replaceContent(
              root,
              "name-field",
              field("Item name", "name-" + row.id, row.name, {
                type: "text",
                maxlength: "120",
              }),
            );
            replaceContent(
              root,
              "category-options",
              state.categories
                .map((category) =>
                  optionMarkup(
                    category.id,
                    category.name + " (" + category.unit + ")",
                    category.id === row.categoryId,
                  ),
                )
                .join(""),
            );
            replaceContent(
              root,
              "pack-field",
              field("Amount per pack (selected unit)", "pack-" + row.id, row.pack ?? "", {
                type: "number",
                min: "0.01",
                max: "100000",
                step: "any",
              }),
            );
            replaceContent(
              root,
              "count-field",
              field("Packs bought", "count-" + row.id, row.count ?? 1, {
                type: "number",
                min: "1",
                max: "100",
                step: "1",
              }),
            );
            replaceContent(
              root,
              "cost-field",
              field(
                "Total paid for this line (£)",
                "cost-" + row.id,
                row.totalCost === undefined ? "" : (row.totalCost / 100).toFixed(2),
                { type: "number", min: "0", max: "200", step: "0.01" },
              ),
            );
            replaceContent(
              root,
              "date-field",
              field("Purchase date", "date-" + row.id, row.date || todayISO(), {
                type: "date",
                max: todayISO(),
              }),
            );
            replaceText(root, "field-hint", row.needsReview.join(" "));
          }),
        )
        .join(""),
    );
  });
}
