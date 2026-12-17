import { BlockHash } from "@/src/shared/blockHashes"
import { hash } from "@/src/utilities/crypto/primitives"

// What blocks are hashed and their hashes named with — kept free of
// anything that needs the app running, so it is tested on its own.
// Saving the hashes, which asks for a folder, is in
// src/handlers/saveBlockHashes.ts

// The hash of each block, from the text its QR code holds — the hash
// creation computes for the block (see compute in src/handlers/create.ts),
// so a block scanned at any time gives the hash it was created with. It
// takes no passphrase
export const computeBlockHashes = (
  payloadTexts: string[]
): Promise<string[]> => {
  return Promise.resolve(payloadTexts.map((payloadText) => hash(payloadText)))
}

// Whether text is the short hash of a block: the first eight characters
// of its hash (see shortHash in src/utilities/crypto/primitives.ts).
// Blocks are saved under it (see src/handlers/save.ts), and it comes
// back from the window, so anything else — a path, for one — is refused
// before it names a file
const shortHashPattern = /^[0-9a-f]{8}$/

export const isShortHash = (text: string): boolean => {
  return shortHashPattern.test(text)
}

// A label as part of a filename: without what a filename cannot hold
// (separators, control characters) or would hide the file (leading
// dots)
const sanitizeLabel = (label: string): string => {
  return Array.from(label)
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return ["/", "\\", ":"].includes(character) === true ||
        codePoint < 32 ||
        codePoint === 127
        ? "-"
        : character
    })
    .join("")
    .replace(/^\.+/, "")
}

// The name of the file hashes are saved as: what they are of (a
// blockset or a block), after the label of the blocks when they have
// one. A number follows the name of a file that exists already, counted
// from two (see src/handlers/saveBlockHashes.ts)
export const getBlockHashesFilename = (
  blockHashes: BlockHash[],
  label: null | string,
  number = 1
): string => {
  const sanitizedLabel = label === null ? "" : sanitizeLabel(label)
  const prefix = sanitizedLabel === "" ? "" : `${sanitizedLabel}-`
  const suffix = number > 1 ? `-${number}` : ""
  return blockHashes.length > 1
    ? `${prefix}blockset-hashes${suffix}.json`
    : `${prefix}block-hash${suffix}.json`
}
