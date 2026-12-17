import { readFileSync } from "fs"

import { decode as decodeJpeg } from "jpeg-js"
import decodeQR from "qr/decode.js"

// Shared fixture plumbing for suites that consume the golden assets
// (see tests/fixtures/README.md) — JPGs are decoded to pixels and QR
// payloads exactly like a drag and dropped block

export interface ReferencePayload {
  data: string
  headers?: string
  iv?: string
  metadata: { label?: string }
  salt: string
}

// The text the QR code of a block JPG holds, as scanned — what the
// block’s hash is computed from (see src/handlers/blockHashes.ts)
export const decodeBlockPayloadText = (path: string): string => {
  const image = decodeJpeg(readFileSync(path))
  return decodeQR({
    data: image.data,
    height: image.height,
    width: image.width,
  })
}

export const decodeBlockPayload = (path: string): ReferencePayload => {
  return JSON.parse(decodeBlockPayloadText(path)) as ReferencePayload
}

export const readPassphrase = (path: string): string =>
  readFileSync(path, "utf-8").trim()
