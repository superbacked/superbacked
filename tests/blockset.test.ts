import assert from "assert"
import { suite, test } from "node:test"

import { standardKdfProfile } from "@/src/shared/kdfProfiles"
import {
  blocksetSharesBelongTogether,
  decodeBlocksetShare,
  encodeBlocksetShare,
  encryptBlockset,
  encryptBlocksetWithNoPassphrase,
  schemeVersion,
} from "@/src/utilities/core/blockset"
import { UnsupportedVersionError } from "@/src/utilities/crypto/schemeHeader"

// The blockset composition — version declaration, share codec and
// creation guards. Scheme law is enforced at creation before any share
// generation or key derivation, so rejection costs nothing. The full
// split → seal → accumulate → combine flow runs in
// tests/pipeline.test.ts (Argon2 makes it a pipeline-tier cost), and
// the published reference blockset pins the composition against real
// shipped artifacts (see tests/referenceBlocks.test.ts).

suite("blockset", () => {
  test("freezes scheme version", () => {
    // Version 1 is the legacy prefix convention, which never wrote the
    // byte (see src/utilities/core/legacy/blockset.ts)
    assert.strictEqual(schemeVersion, 2)
  })

  test("round-trips share message", () => {
    const share = Buffer.alloc(50, 0xff)
    const message = encodeBlocksetShare(share)
    assert.strictEqual(message.length, share.length + 1)
    assert.strictEqual(message.at(0), schemeVersion)
    assert.deepStrictEqual(decodeBlocksetShare(message), share)
  })

  test("fails to decode shares from a newer version", () => {
    // The domain key already authenticated, so an unknown version must
    // report as such — never as a wrong passphrase
    const message = encodeBlocksetShare(Buffer.alloc(50, 0xff))
    message.writeUInt8(3, 0)
    assert.throws(() => decodeBlocksetShare(message), UnsupportedVersionError)
    assert.throws(() => decodeBlocksetShare(Buffer.alloc(0)), {
      message: "Share not found",
    })
  })

  test("fails to create blocksets protected by YubiKey", async () => {
    // A blockset’s shares are meant to restore on any machine holding
    // enough blocks — a hardware binding would defeat that property
    await assert.rejects(
      encryptBlockset(
        [{ message: "secret", passphrase: "passphrase", slot: 2 }],
        3,
        2,
        standardKdfProfile
      ),
      { message: "YubiKey protection is not supported for blocksets" }
    )
  })

  test("fails to create blocksets a single block restores", async () => {
    // The threshold is what a blockset adds, and all that protects the
    // first secret of one with no passphrase
    await assert.rejects(
      encryptBlockset(
        [{ message: "secret", passphrase: "passphrase" }],
        1,
        1,
        standardKdfProfile
      ),
      { message: "Invalid number of shares or threshold" }
    )
    await assert.rejects(
      encryptBlocksetWithNoPassphrase("secret", [], 3, 1, standardKdfProfile),
      { message: "Invalid number of shares or threshold" }
    )
    await assert.rejects(
      encryptBlocksetWithNoPassphrase("secret", [], 2, 3, standardKdfProfile),
      { message: "Invalid number of shares or threshold" }
    )
  })

  test("fails to create blocksets with no passphrase concealing secrets protected by YubiKey", async () => {
    // Concealed secrets take passphrases like those of any blockset —
    // and no YubiKey, like those of any blockset
    await assert.rejects(
      encryptBlocksetWithNoPassphrase(
        "secret",
        [{ message: "concealed secret", passphrase: "passphrase", slot: 2 }],
        3,
        2,
        standardKdfProfile
      ),
      { message: "YubiKey protection is not supported for blocksets" }
    )
  })

  test("tells shares of one blockset from those of another", () => {
    // A share is 33 bytes of key share (an index and 32 bytes) then the
    // secret, encrypted under the key that was split — the same bytes in
    // every share of a blockset (see sharesBelongTogether in
    // src/utilities/crypto/shamir.ts). The released reference blocksets
    // pin that layout on real shares (see tests/referenceBlocks.test.ts)
    const encryptedSecret = Buffer.alloc(40, 0xaa)
    const share = Buffer.concat([Buffer.alloc(33, 1), encryptedSecret])
    const otherShare = Buffer.concat([Buffer.alloc(33, 2), encryptedSecret])
    assert.strictEqual(blocksetSharesBelongTogether(share, otherShare), true)
    assert.strictEqual(blocksetSharesBelongTogether(share, share), true)
    // Another encrypted secret — another blockset, or another secret of
    // the same one
    assert.strictEqual(
      blocksetSharesBelongTogether(
        share,
        Buffer.concat([Buffer.alloc(33, 2), Buffer.alloc(40, 0xbb)])
      ),
      false
    )
    // Another length
    assert.strictEqual(
      blocksetSharesBelongTogether(
        share,
        Buffer.concat([Buffer.alloc(33, 2), Buffer.alloc(41, 0xaa)])
      ),
      false
    )
    // Nothing after the key share to compare — never taken as a match
    assert.strictEqual(
      blocksetSharesBelongTogether(Buffer.alloc(33, 1), Buffer.alloc(33, 2)),
      false
    )
    assert.strictEqual(
      blocksetSharesBelongTogether(Buffer.alloc(0), Buffer.alloc(0)),
      false
    )
  })

  test("fails to create blocksets using thresholds that are not whole numbers", async () => {
    await assert.rejects(
      encryptBlockset(
        [{ message: "secret", passphrase: "passphrase" }],
        3,
        Number.NaN,
        standardKdfProfile
      ),
      { message: "Invalid number of shares or threshold" }
    )
    await assert.rejects(
      encryptBlocksetWithNoPassphrase("secret", [], 3, 2.5, standardKdfProfile),
      { message: "Invalid number of shares or threshold" }
    )
  })

  test("fails to create blocksets using invalid thresholds", async () => {
    await assert.rejects(
      encryptBlockset(
        [{ message: "secret", passphrase: "passphrase" }],
        2,
        3,
        standardKdfProfile
      ),
      { message: "Invalid number of shares or threshold" }
    )
    await assert.rejects(
      encryptBlockset(
        [{ message: "secret", passphrase: "passphrase" }],
        3,
        // @ts-expect-error missing threshold — create() forwards runtime
        // input, so the guard backs the types
        undefined,
        standardKdfProfile
      ),
      { message: "Invalid number of shares or threshold" }
    )
  })
})
