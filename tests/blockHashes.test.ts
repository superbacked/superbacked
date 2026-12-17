import assert from "assert"
import { readdirSync } from "fs"
import { suite, test } from "node:test"
import { basename, join } from "path"

import {
  computeBlockHashes,
  getBlockHashesFilename,
  isShortHash,
} from "@/src/handlers/blockHashes"
import {
  decodeBlockHashes,
  encodeBlockHashes,
  verifyBlockHashes,
} from "@/src/shared/blockHashes"
import { hash, shortHash } from "@/src/utilities/crypto/primitives"
import { decodeBlockPayloadText } from "@/tests/helpers"

// Every reference block JPG, current and legacy, wherever it sits (see
// tests/fixtures/README.md) — each keeps the short hash the app named
// it by
const referenceBlockJpgs = (): string[] => {
  return ["tests/fixtures/blocks", "tests/fixtures/legacy/blocks"].flatMap(
    (directory) => {
      return readdirSync(directory, { encoding: "utf8", recursive: true })
        .filter((entry) => entry.endsWith(".jpg"))
        .sort()
        .map((entry) => join(directory, entry))
    }
  )
}

suite("blockHashes", () => {
  const firstHash = "a".repeat(64)
  const secondHash = "0123456789abcdef".repeat(4)

  test("gives each reference block the short hash it is named by", async () => {
    const paths = referenceBlockJpgs()
    assert.ok(paths.length > 0)
    for (const path of paths) {
      const payloadText = decodeBlockPayloadText(path)
      const [blockHash] = await computeBlockHashes([payloadText])
      assert.strictEqual(
        blockHash?.substring(0, 8),
        basename(path, ".jpg"),
        path
      )
      // A block made again from its payload (a reprint, a duplicate)
      // holds the same text, so the same hash
      assert.strictEqual(
        JSON.stringify(JSON.parse(payloadText), null, 2),
        payloadText,
        path
      )
    }
  })

  test("hashes a block from the text its QR code holds", async () => {
    const payloadText = JSON.stringify(
      { salt: "c2FsdA==", data: "ZGF0YQ==", metadata: { label: "label" } },
      null,
      2
    )
    const [blockHash] = await computeBlockHashes([payloadText])
    // The hash creation computes for the block, whose first eight
    // characters are the short hash printed on it
    assert.strictEqual(blockHash, hash(payloadText))
    assert.strictEqual(blockHash?.substring(0, 8), shortHash(payloadText))
    // Any change to the text gives another hash
    const [otherHash] = await computeBlockHashes([`${payloadText} `])
    assert.notStrictEqual(otherHash, blockHash)
  })

  test("encodes hashes as JSON and decodes them back", () => {
    const text = encodeBlockHashes(
      [
        { hash: firstHash, label: "Vault" },
        { hash: secondHash, label: null },
      ],
      "label"
    )
    // The label of the blocks, then each hash with its own — both kept
    // when none is given
    assert.deepStrictEqual(JSON.parse(text), {
      label: "label",
      hashes: [
        { hash: firstHash, label: "Vault" },
        { hash: secondHash, label: null },
      ],
    })
    assert.deepStrictEqual(decodeBlockHashes(text), [
      { hash: firstHash, label: "Vault" },
      { hash: secondHash, label: null },
    ])
    const textWithNoLabel = encodeBlockHashes(
      [{ hash: firstHash, label: null }],
      null
    )
    assert.deepStrictEqual(JSON.parse(textWithNoLabel), {
      label: null,
      hashes: [{ hash: firstHash, label: null }],
    })
    assert.deepStrictEqual(decodeBlockHashes(textWithNoLabel), [
      { hash: firstHash, label: null },
    ])
    // A saved file ends with a line break, and a record may carry
    // fields of a later version, hashes in capitals, hashes given bare
    // and labels that are empty or not text. A hash given twice is kept
    // once, with the label it first came with
    assert.deepStrictEqual(
      decodeBlockHashes(
        `${JSON.stringify({ hashes: [{ hash: firstHash.toUpperCase(), keeper: "John Doe", label: "" }, secondHash, { hash: secondHash, label: 1 }, { hash: firstHash, label: "Vault" }], version: 2 })}\n`
      ),
      [
        { hash: firstHash, label: null },
        { hash: secondHash, label: null },
      ]
    )
  })

  test("names the file after the label, when there is one", () => {
    const firstBlockHash = { hash: firstHash, label: "Vault" }
    const secondBlockHash = { hash: secondHash, label: null }
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash, secondBlockHash], "label"),
      "label-blockset-hashes.json"
    )
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash], "label"),
      "label-block-hash.json"
    )
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash, secondBlockHash], null),
      "blockset-hashes.json"
    )
    // A label may hold characters a filename cannot, or lead with dots
    // that would hide the file
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash], "a/b\\c:d\ne\u0000f"),
      "a-b-c-d-e-f-block-hash.json"
    )
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash], "..label"),
      "label-block-hash.json"
    )
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash], "."),
      "block-hash.json"
    )
    // A number follows the name of a file that exists already
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash, secondBlockHash], "label", 2),
      "label-blockset-hashes-2.json"
    )
    assert.strictEqual(
      getBlockHashesFilename([firstBlockHash], null, 3),
      "block-hash-3.json"
    )
  })

  test("decodes bare hashes, as typed or copied one block at a time", () => {
    assert.deepStrictEqual(decodeBlockHashes(firstHash), [
      { hash: firstHash, label: null },
    ])
    assert.deepStrictEqual(
      decodeBlockHashes(`  ${firstHash.toUpperCase()}\r\n\n${secondHash}\n`),
      [
        { hash: firstHash, label: null },
        { hash: secondHash, label: null },
      ]
    )
    // Typed with a comma between them, with or without a space — one
    // typed twice is kept once
    assert.deepStrictEqual(
      decodeBlockHashes(`${firstHash},${secondHash}, ${firstHash}`),
      [
        { hash: firstHash, label: null },
        { hash: secondHash, label: null },
      ]
    )
    // A hash of digits alone is JSON too, a number, and still a hash
    const digitsHash = "1".repeat(64)
    assert.deepStrictEqual(decodeBlockHashes(digitsHash), [
      { hash: digitsHash, label: null },
    ])
  })

  test("verifies blocks against saved hashes", () => {
    const thirdHash = "f".repeat(64)
    const firstSavedHash = { hash: firstHash, label: "Vault" }
    const secondSavedHash = { hash: secondHash, label: null }
    // A block with a saved hash is verified and takes its label. Saved
    // hashes with no block are left out, as a threshold of blocks
    // restores a blockset
    assert.deepStrictEqual(
      verifyBlockHashes([firstHash], [firstSavedHash, secondSavedHash]),
      [{ hash: firstHash, label: "Vault", verified: true }]
    )
    // A block with no saved hash is not verified, whatever is left
    // over: with every saved hash matched (one hash kept in a will, for
    // one of the blocks a secret was restored from)
    assert.deepStrictEqual(
      verifyBlockHashes([firstHash, secondHash], [firstSavedHash]),
      [
        { hash: firstHash, label: "Vault", verified: true },
        { hash: secondHash, label: null, verified: false },
      ]
    )
    // With a saved hash left over
    assert.deepStrictEqual(verifyBlockHashes([thirdHash], [firstSavedHash]), [
      { hash: thirdHash, label: null, verified: false },
    ])
    // And with several blocks for one saved hash left over. Blocks stay
    // in the order they were given
    assert.deepStrictEqual(
      verifyBlockHashes(
        [thirdHash, firstHash, "e".repeat(64)],
        [firstSavedHash, secondSavedHash]
      ),
      [
        { hash: thirdHash, label: null, verified: false },
        { hash: firstHash, label: "Vault", verified: true },
        { hash: "e".repeat(64), label: null, verified: false },
      ]
    )
    // A block given twice is compared once, and no block gives nothing
    assert.deepStrictEqual(
      verifyBlockHashes([firstHash, firstHash], [firstSavedHash]),
      [{ hash: firstHash, label: "Vault", verified: true }]
    )
    assert.deepStrictEqual(verifyBlockHashes([], [firstSavedHash]), [])
    // Hashes are compared whole: one that shares a short hash with a
    // saved hash is another hash
    const sameShortHash = `${firstHash.substring(0, 8)}${"0".repeat(56)}`
    assert.deepStrictEqual(
      verifyBlockHashes([sameShortHash], [firstSavedHash]),
      [{ hash: sameShortHash, label: null, verified: false }]
    )
  })

  test("tells a short hash from anything else a file could be named", () => {
    assert.strictEqual(isShortHash(shortHash("superbacked")), true)
    assert.strictEqual(isShortHash("0123abcd"), true)
    for (const text of [
      "",
      "0123abc",
      "0123abcde",
      "0123ABCD",
      "0123abcg",
      "../abcd",
      "../../Pictures/passport",
      "0123abcd/",
      "0123abcd\n",
      " 0123abcd",
    ]) {
      assert.strictEqual(isShortHash(text), false)
    }
  })

  test("refuses text that holds anything but hashes", () => {
    assert.strictEqual(decodeBlockHashes(""), null)
    assert.strictEqual(decodeBlockHashes(" \n "), null)
    assert.strictEqual(decodeBlockHashes(firstHash.substring(1)), null)
    assert.strictEqual(decodeBlockHashes(`${firstHash}0`), null)
    assert.strictEqual(decodeBlockHashes(`${firstHash}\nnot a hash`), null)
    assert.strictEqual(decodeBlockHashes("g".repeat(64)), null)
    assert.strictEqual(decodeBlockHashes("{}"), null)
    assert.strictEqual(decodeBlockHashes(JSON.stringify({ hashes: [] })), null)
    assert.strictEqual(
      decodeBlockHashes(JSON.stringify({ hashes: firstHash })),
      null
    )
    assert.strictEqual(
      decodeBlockHashes(JSON.stringify({ hashes: [{ label: "Vault" }] })),
      null
    )
    // A record signed in clear is wrapped in armor and is no longer one
    // the app takes — a detached signature leaves the file as it is
    assert.strictEqual(
      decodeBlockHashes(
        `-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA512\n\n${encodeBlockHashes([{ hash: firstHash, label: null }], null)}\n-----BEGIN PGP SIGNATURE-----\n\nsignature\n-----END PGP SIGNATURE-----\n`
      ),
      null
    )
    assert.strictEqual(
      decodeBlockHashes(JSON.stringify({ hashes: [firstHash, 1] })),
      null
    )
    // The payload of a block is JSON too, and holds no hashes
    assert.strictEqual(
      decodeBlockHashes(JSON.stringify({ salt: "c2FsdA==", data: "ZGF0YQ==" })),
      null
    )
  })
})
