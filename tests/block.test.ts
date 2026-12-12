import assert from "assert"
import { createHmac } from "crypto"
import { suite, test } from "node:test"

import calibrationBlock from "@/src/handlers/calibrationBlock.json"
import { legacyKdfProfile } from "@/src/shared/kdfProfiles"
import {
  archiveOnlySecret,
  blockSize,
  computeBlockKdfKey,
  decodeBlockContent,
  decodeBlockMessage,
  decryptBlock,
  decryptBlocksetBlockWithNoPassphrase,
  deriveBlockKey,
  deriveBlocksetKey,
  deriveBlocksetWithNoPassphraseKey,
  encodeBlockContent,
  encodeBlockMessage,
  encryptBlocksetBlockWithNoPassphrase,
  getBlockUsage,
  passphraseKeyInfo,
  qrCodeEcc,
  schemeVersion,
} from "@/src/utilities/core/block"
import {
  encrypt,
  getDataLength,
} from "@/src/utilities/crypto/fixedSizeEncryption"
import {
  computeChallenge,
  computeResponseBoundKey,
} from "@/src/utilities/crypto/passphraseKey"
import {
  UnsupportedVersionError,
  encodeSchemeHeader,
  schemeHeaderLength,
} from "@/src/utilities/crypto/schemeHeader"

// Overhead a blockset adds to each message — the per-share overhead added
// by secret-share-split plus the blockset scheme version byte (see
// src/utilities/core/blockset.ts)
const shamirOverhead = 49 + 1

suite("block", () => {
  // Block density constants are frozen as literals — QR code capacity bounds
  // blockSize at the error correction level set by qrCodeEcc
  test("freezes block density constants", () => {
    assert.strictEqual(blockSize, 768)
    assert.strictEqual(qrCodeEcc, "low")
  })

  test("freezes scheme version", () => {
    // Absolute pin — the round trips below only check the constant
    // against itself, and the reference artifacts pin it only while they
    // exist
    assert.strictEqual(schemeVersion, 2)
  })

  // Reference vectors freeze the derivations — computed with an independent
  // HKDF-SHA256 implementation validated against RFC 5869 test case 1
  test("derives block key", () => {
    assert.strictEqual(
      deriveBlockKey(Buffer.alloc(32, 1)).toString("hex"),
      "3c3f9de3dc78b147b1c2f3aec678a17f72c22fb8911f4e31966c2af58a31b77d"
    )
  })

  test("derives blockset key", () => {
    assert.strictEqual(
      deriveBlocksetKey(Buffer.alloc(32, 1)).toString("hex"),
      "1838790791ecce2ffc09cebf4782aa4e331f5d504ae853acc2d63be134bd0b9e"
    )
  })

  test("derives distinct block and blockset keys", () => {
    const key = Buffer.alloc(32, 1)
    assert.notDeepStrictEqual(deriveBlockKey(key), deriveBlocksetKey(key))
  })

  test("derives blockset with no passphrase key", () => {
    // Derived from the block salt alone — a reference vector like the
    // two above, computed the same way
    assert.strictEqual(
      deriveBlocksetWithNoPassphraseKey(Buffer.alloc(16, 2)).toString("hex"),
      "f8dca4fc388d531b889b60005e9472a9ff59766bf89b958369e1a210e0faadcb"
    )
    // Never the key of a passphrase-protected share, should a stretched
    // key and a salt ever hold the same bytes
    const key = Buffer.alloc(32, 1)
    assert.notDeepStrictEqual(
      deriveBlocksetWithNoPassphraseKey(key),
      deriveBlocksetKey(key)
    )
    assert.notDeepStrictEqual(
      deriveBlocksetWithNoPassphraseKey(key),
      deriveBlockKey(key)
    )
  })

  test("seals a share with no passphrase beside concealed shares, each decrypted its own way", async () => {
    // Blockset shares are binary messages
    const share = Buffer.from([2, 0, 1, 2, 255, 254, 253])
    const concealedShare = Buffer.from([2, 9, 8, 7, 0, 1, 2])
    const payload = await encryptBlocksetBlockWithNoPassphrase(
      share,
      [{ message: concealedShare, passphrase: "lip gift name net sixth" }],
      legacyKdfProfile,
      "label"
    )
    const salt = Buffer.from(payload.salt, "base64")
    const data = Buffer.from(payload.data, "base64")
    assert.strictEqual(data.length, blockSize)
    assert.strictEqual(payload.metadata.label, "label")
    // Without a passphrase, the first secret’s share
    assert.deepStrictEqual(
      decryptBlocksetBlockWithNoPassphrase(salt, data),
      share
    )
    // With its passphrase, the concealed secret’s share — a share like
    // any blockset’s, under the blockset domain key
    assert.deepStrictEqual(
      await decryptBlock("lip gift name net sixth", salt, data, [
        legacyKdfProfile,
      ]),
      { message: concealedShare, share: true }
    )
    // A passphrase never tries the key derived from the salt — a wrong
    // one fails as a wrong passphrase
    await assert.rejects(
      decryptBlock("passphrase", salt, data, [legacyKdfProfile]),
      { message: "Secret not found" }
    )
    // Bound to the block’s own salt — under another, the block is one
    // that needs a passphrase
    assert.strictEqual(
      decryptBlocksetBlockWithNoPassphrase(Buffer.alloc(16, 2), data),
      null
    )
  })

  test("fails to decrypt shares of blocksets with no passphrase from a newer version", () => {
    // The key authenticated, so an unknown version must report as such —
    // never as a block that needs a passphrase
    const salt = Buffer.alloc(16, 2)
    const data = encrypt(
      [
        {
          key: deriveBlocksetWithNoPassphraseKey(salt),
          message: Buffer.concat([
            encodeSchemeHeader(schemeVersion + 1),
            Buffer.from([2, 0, 1]),
          ]),
        },
      ],
      blockSize
    )
    assert.throws(() => {
      decryptBlocksetBlockWithNoPassphrase(salt, data)
    }, UnsupportedVersionError)
  })

  // Reference vectors freeze both key derivation function key paths — the
  // single-factor path decrypts every existing block and the two-factor
  // path every YubiKey-protected block, so changing either breaks blocks
  // in the wild. The two-factor path is pinned by composing the stretched
  // key with a software-simulated YubiKey response, as driving
  // computeBlockKdfKey through it requires hardware.
  test("freezes passphrase key info", () => {
    // Changing it changes the key of every YubiKey-protected block (see
    // src/utilities/crypto/passphraseKey.ts)
    assert.strictEqual(passphraseKeyInfo, "kdf-key")
  })

  test("computes key derivation function key from passphrase", async () => {
    // Pins the pre-existing Argon2d derivation — existing blocks must
    // decrypt forever. The construction is shared with the archive
    // passphrase path, so the vector matches computeArchiveKey (see
    // tests/standaloneArchive.test.ts)
    const key = await computeBlockKdfKey(
      "lip gift name net sixth",
      Buffer.alloc(16, 2),
      legacyKdfProfile
    )
    assert.strictEqual(
      key.toString("hex"),
      "a6a3889592fe2207aa186c97bdd04d896aef299255bf3c19b3879885c136a4e4"
    )
  })

  test("computes key derivation function key from simulated YubiKey response", () => {
    // The full two-factor pipeline for this passphrase and salt, with the
    // YubiKey simulated in software using a known slot secret — the
    // stretched key is the frozen Argon2d vector above
    const stretchedKey = Buffer.from(
      "a6a3889592fe2207aa186c97bdd04d896aef299255bf3c19b3879885c136a4e4",
      "hex"
    )
    const response = createHmac("sha1", Buffer.alloc(20, 3))
      .update(computeChallenge(stretchedKey))
      .digest()
    assert.strictEqual(
      computeResponseBoundKey(
        stretchedKey,
        response,
        passphraseKeyInfo
      ).toString("hex"),
      "e3ea18ffc8b9d6cc06b590978379f9dbd15ca155fc6699f9aedfb43aa35df7c7"
    )
  })

  test("gets block usage of no secrets", () => {
    const blockUsage = getBlockUsage([], false)
    assert.strictEqual(blockUsage.remainingSpace, blockSize)
  })

  test("gets block usage of single secret", () => {
    const blockUsage = getBlockUsage(["yo"], false)
    assert.strictEqual(blockUsage.blockSize, blockSize)
    assert.strictEqual(
      blockUsage.remainingSpace,
      blockSize - getDataLength("yo") - schemeHeaderLength
    )
  })

  test("gets block usage of multiple secrets, ignoring empty messages", () => {
    const blockUsage = getBlockUsage(["yo", "", "yoo"], false)
    assert.strictEqual(
      blockUsage.remainingSpace,
      blockSize -
        getDataLength("yo") -
        getDataLength("yoo") -
        schemeHeaderLength * 2
    )
  })

  test("accounts for Shamir Secret Sharing overhead", () => {
    const blockUsage = getBlockUsage(["yo", "yoo"], true)
    assert.strictEqual(
      blockUsage.remainingSpace,
      blockSize -
        getDataLength("yo") -
        getDataLength("yoo") -
        (shamirOverhead + schemeHeaderLength) * 2
    )
  })

  test("ignores empty messages when accounting for Shamir Secret Sharing overhead", () => {
    const blockUsage = getBlockUsage(["yo", ""], true)
    assert.strictEqual(
      blockUsage.remainingSpace,
      blockSize - getDataLength("yo") - shamirOverhead - schemeHeaderLength
    )
  })

  test("goes negative when secrets no longer fit", () => {
    const blockUsage = getBlockUsage(["a".repeat(blockSize)], false)
    assert.strictEqual(blockUsage.remainingSpace, -30 - schemeHeaderLength)
  })

  test("ships calibration block of the size of any block", () => {
    // A block to whoever looks at it — the fixed size is what gives
    // every block the same QR code — and the same one every time (see
    // renderCalibrationPdf in src/handlers/create.ts)
    assert.deepStrictEqual(Object.keys(calibrationBlock), [
      "salt",
      "data",
      "metadata",
    ])
    assert.strictEqual(Buffer.from(calibrationBlock.salt, "base64").length, 16)
    assert.strictEqual(
      Buffer.from(calibrationBlock.data, "base64").length,
      blockSize
    )
    // No label of its own — the page labels it in the app’s language
    assert.deepStrictEqual(calibrationBlock.metadata, {})
  })

  test("round-trips block message", () => {
    const plaintext = encodeBlockMessage("secret message")
    const decoded = decodeBlockMessage(plaintext)
    assert.notStrictEqual(decoded, null)
    assert.strictEqual(decoded?.version, schemeVersion)
    assert.strictEqual(decoded?.message.toString(), "secret message")
  })

  test("round-trips binary block message", () => {
    // Blockset shares are binary messages
    const share = Buffer.from([0, 1, 2, 255, 254, 253])
    const decoded = decodeBlockMessage(encodeBlockMessage(share))
    assert.deepStrictEqual(decoded?.message, share)
  })

  test("returns null on headerless plaintext", () => {
    // Pre-release payload-shape blocks carry no header and must fail like
    // a wrong passphrase, never decrypt to garbage
    assert.strictEqual(decodeBlockMessage(Buffer.from("secret message")), null)
    assert.strictEqual(decodeBlockMessage(Buffer.alloc(0)), null)
  })

  test("preserves future versions for the unsupported-version path", () => {
    const plaintext = encodeBlockMessage("secret message")
    plaintext.writeUInt8(3, 4)
    assert.strictEqual(decodeBlockMessage(plaintext)?.version, 3)
  })

  // Block content codec — the plaintext a block secret carries, binding
  // the secret to a detached archive master key when one is paired. The
  // encoding is frozen: legacy blocks in the wild carry the same JSON
  // shape, decoded by the same codec
  test("round-trips block content with and without master key", () => {
    const masterKey = Buffer.alloc(32, 5).toString("base64")
    const bound = encodeBlockContent("bound secret", masterKey)
    assert.deepStrictEqual(decodeBlockContent(bound), {
      archiveOnly: false,
      masterKey: masterKey,
      secret: "bound secret",
    })
    // Without a master key the secret passes through untouched — no JSON
    // wrapping, so plain secrets stay plain
    const plain = encodeBlockContent("plain secret")
    assert.strictEqual(plain, "plain secret")
    assert.deepStrictEqual(decodeBlockContent(plain), {
      archiveOnly: false,
      masterKey: null,
      secret: "plain secret",
    })
  })

  test("encodes empty secret with master key as archive-only", () => {
    const masterKey = Buffer.alloc(32, 5).toString("base64")
    const archiveOnly = encodeBlockContent("", masterKey)
    // The stand-in and the declaration are both frozen — builds that
    // predate the declaration show the stand-in as the secret
    assert.strictEqual(
      archiveOnly,
      JSON.stringify(
        {
          secret: "No secret — archive only",
          masterKey: masterKey,
          archiveOnly: true,
        },
        null,
        2
      )
    )
    assert.deepStrictEqual(decodeBlockContent(archiveOnly), {
      archiveOnly: true,
      masterKey: masterKey,
      secret: archiveOnlySecret,
    })
    // Without a master key an empty secret stays empty — nothing to be
    // archive-only for
    assert.strictEqual(encodeBlockContent(""), "")
  })

  test("decodes archive-only declaration only alongside master key", () => {
    const masterKey = Buffer.alloc(32, 5).toString("base64")
    // The stand-in typed as a secret is a secret like any other
    assert.deepStrictEqual(
      decodeBlockContent(encodeBlockContent(archiveOnlySecret, masterKey)),
      {
        archiveOnly: false,
        masterKey: masterKey,
        secret: archiveOnlySecret,
      }
    )
    // Nor does the declaration hide a secret it is set over
    assert.deepStrictEqual(
      decodeBlockContent(
        JSON.stringify({
          secret: "text",
          masterKey: masterKey,
          archiveOnly: true,
        })
      ),
      { archiveOnly: false, masterKey: masterKey, secret: "text" }
    )
    // An empty secret under the declaration is archive-only too — what
    // a build that drops the stand-in would write
    assert.deepStrictEqual(
      decodeBlockContent(
        JSON.stringify({ secret: "", masterKey: masterKey, archiveOnly: true })
      ),
      { archiveOnly: true, masterKey: masterKey, secret: "" }
    )
    // The declaration means nothing without a master key, or unless true
    assert.strictEqual(
      decodeBlockContent(
        JSON.stringify({ secret: archiveOnlySecret, archiveOnly: true })
      ).archiveOnly,
      false
    )
    assert.strictEqual(
      decodeBlockContent(
        JSON.stringify({
          secret: archiveOnlySecret,
          masterKey: masterKey,
          archiveOnly: "true",
        })
      ).archiveOnly,
      false
    )
  })

  test("decodes JSON-shaped secrets as themselves", () => {
    // A secret that happens to be JSON without the content shape is the
    // secret itself — never partially unwrapped
    const jsonSecret = '{"note":"not block content"}'
    assert.deepStrictEqual(decodeBlockContent(jsonSecret), {
      archiveOnly: false,
      masterKey: null,
      secret: jsonSecret,
    })
    // Nor is one with a field named like the content’s — the encoder
    // never writes a secret without a master key, so this is a secret
    // someone typed (an API key pair, say)
    for (const typedSecret of [
      '{"key":"AKIA","secret":"abc"}',
      '{"secret":"abc","masterKey":123}',
      '{"secret":"abc","archiveOnly":true}',
      // A master key is 32 bytes in canonical base64 — a field of that
      // name holding anything else is part of a typed secret
      '{"secret":"abc","masterKey":"xyz"}',
      '{"secret":"abc","masterKey":""}',
      `{"secret":"abc","masterKey":"${Buffer.alloc(31, 5).toString("base64")}"}`,
      `{"secret":"abc","masterKey":"${Buffer.alloc(32, 5).toString("base64")} "}`,
      '{"secret":{"nested":"abc"},"masterKey":"xyz"}',
      // JSON that is no object at all
      "123",
      "null",
      "[]",
      '"abc"',
    ]) {
      assert.deepStrictEqual(decodeBlockContent(typedSecret), {
        archiveOnly: false,
        masterKey: null,
        secret: typedSecret,
      })
    }
  })

  test("decodes empty secret bound to master key without declaration", () => {
    // Not something the app writes, but not archive-only either — the
    // declaration is what says so
    const masterKey = Buffer.alloc(32, 5).toString("base64")
    assert.deepStrictEqual(
      decodeBlockContent(JSON.stringify({ secret: "", masterKey: masterKey })),
      { archiveOnly: false, masterKey: masterKey, secret: "" }
    )
  })
})
