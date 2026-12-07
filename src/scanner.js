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
      if (typeof original === "string" && /^\d{8}$/.test(original))
        return original;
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
            locateFile: () =>
              new URL("./vendor/zxing_reader-3.1.8.wasm", document.baseURI)
                .href,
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
    throw new Error(
      "The barcode reader could not load. Try again, or enter the code manually.",
    );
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
  const name =
    error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return new Error(
      "Camera permission was not granted. Upload a barcode photo or enter the code manually.",
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new Error(
      "No camera was found. Upload a barcode photo or enter the code manually.",
    );
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return new Error(
      "The camera is busy or unavailable. Close other camera apps, or upload a barcode photo.",
    );
  }
  return new Error(
    "The camera could not start. Try a barcode photo or enter the code manually.",
  );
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
  onStatus(
    "Point the camera at an EAN/UPC barcode or QR code. Keep the whole code in view.",
  );
  async function scanFrame() {
    if (session !== ownSession) return;
    if (video.readyState >= 2 && video.videoWidth > 0) {
      try {
        const scale = Math.min(
          1,
          1280 / Math.max(video.videoWidth, video.videoHeight),
        );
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
