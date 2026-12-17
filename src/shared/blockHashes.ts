// The record of block hashes a user keeps apart from the blocks — in a
// will, with a notary — to verify that the blocks restored are the ones
// that were created (see Integrity in
// docs/technical-documentation/block.md). It is JSON, like the payload
// of a block, so the file it is saved as and the QR code it is shown as
// hold the same text, and it can take other fields later. It carries
// the label of the blocks, which says what the hashes are of, and a
// label for each hash, which reveals who custodies its block or where
// it is located — `null` where none is given

// A block hash is the SHA-256 of the text its QR code holds, as
// hexadecimal characters
const blockHashPattern = /^[0-9a-f]{64}$/

export interface BlockHash {
  hash: string
  label: null | string
}

export const encodeBlockHashes = (
  blockHashes: BlockHash[],
  label: null | string
): string => {
  return JSON.stringify(
    {
      label: label,
      hashes: blockHashes.map((blockHash) => {
        return { hash: blockHash.hash, label: blockHash.label }
      }),
    },
    null,
    2
  )
}

// A hash is given bare, or as an entry of a record with its label. What
// else an entry holds is not read. A hash given twice is kept once,
// with the label it first came with
const validateBlockHashes = (values: unknown[]): null | BlockHash[] => {
  const blockHashes = new Map<string, BlockHash>()
  for (const value of values) {
    const entry = value !== null && typeof value === "object" ? value : null
    const hash = entry === null ? value : "hash" in entry ? entry.hash : null
    if (typeof hash !== "string") {
      return null
    }
    const normalizedHash = hash.toLowerCase()
    if (blockHashPattern.test(normalizedHash) === false) {
      return null
    }
    if (blockHashes.has(normalizedHash) === true) {
      continue
    }
    const label = entry !== null && "label" in entry ? entry.label : null
    blockHashes.set(normalizedHash, {
      hash: normalizedHash,
      label: typeof label === "string" && label !== "" ? label : null,
    })
  }
  return blockHashes.size === 0 ? null : Array.from(blockHashes.values())
}

// The hashes a text holds — a record as encoded above, or bare hashes
// separated by commas, spaces or line breaks, which is what typing
// hashes or copying the hash of one block at a time gives (see
// src/main/routes/VerifyBlockIntegrity.tsx). `null` when the text holds
// anything else, or no hash
export const decodeBlockHashes = (text: string): null | BlockHash[] => {
  try {
    const record: unknown = JSON.parse(text)
    if (
      record !== null &&
      typeof record === "object" &&
      "hashes" in record &&
      Array.isArray(record.hashes) === true
    ) {
      return validateBlockHashes(record.hashes as unknown[])
    }
    // JSON that is no record may still be a bare hash: one made of
    // digits alone reads as a number
  } catch {
    // Not JSON, so bare hashes or nothing of use
  }
  return validateBlockHashes(
    text.split(/[\s,]+/).filter((value) => value !== "")
  )
}

// A block once it is compared with saved hashes: its hash, the label of
// the saved hash it matches (`null` with none, or with no match) and
// whether it matches one
export type VerifiedBlock = BlockHash & { verified: boolean }

// Compare the blocks given with saved hashes, in the order they were
// given — a block given twice once. The comparison is of whole hashes
// and proves one thing: a block that is verified has a saved hash, so
// it is the block that hash was saved for.
//
// A block that is not verified matches no saved hash, and why is not
// known: its hash was not among those given (too few, the wrong ones,
// one mistyped) or the block was replaced or altered. Nothing is read
// into what is left over to tell these apart, so no block that is not
// verified is ever called anything milder. Saved hashes that match no
// block say nothing of the blocks given and are left out: a threshold
// of blocks restores a blockset
export const verifyBlockHashes = (
  blockHashes: string[],
  savedHashes: BlockHash[]
): VerifiedBlock[] => {
  return Array.from(new Set(blockHashes)).map((blockHash) => {
    const savedHash = savedHashes.find((candidate) => {
      return candidate.hash === blockHash
    })
    return {
      hash: blockHash,
      label: savedHash === undefined ? null : savedHash.label,
      verified: savedHash !== undefined,
    }
  })
}
