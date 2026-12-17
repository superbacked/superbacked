import decodeQR from "qr/decode.js"

/**
 * Read the QR code an image holds
 * @param imageData image, from a camera frame or a file
 * @returns text of the QR code, or `null` when the image holds none
 */
export const decodeQrCode = async (
  imageData: ImageData
): Promise<null | string> => {
  if (typeof BarcodeDetector !== "undefined") {
    // Use BarcodeDetector when available (currently macOS-only, see https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector)
    const barcodeDetector = new BarcodeDetector({ formats: ["qr_code"] })
    const detectedBarcodes = await barcodeDetector.detect(imageData)
    return detectedBarcodes[0]?.rawValue ?? null
  }
  // Use qr as fallback (see https://github.com/paulmillr/qr)
  try {
    return decodeQR(imageData)
  } catch {
    // QR code not found
    return null
  }
}
