import assert from "assert"
import { randomBytes } from "crypto"
import { readFileSync, readdirSync } from "fs"
import { mkdtemp, readFile, writeFile } from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"

import { LegacyPayload } from "@/src/handlers/create"
import {
  createDetachedArchive,
  describeDetachedArchive,
  restoreDetachedArchive,
} from "@/src/handlers/detachedArchive"
import {
  RestoreSession,
  createRestoreSession,
  restoreBlock,
  restoreBlocksetBlockWithNoPassphrase,
  unlockBlock,
} from "@/src/handlers/restore"
import {
  createStandaloneArchive,
  restoreStandaloneArchive,
} from "@/src/handlers/standaloneArchive"
import {
  paranoidKdfProfile,
  standardKdfProfile,
} from "@/src/shared/kdfProfiles"
import {
  Payload,
  blockSize,
  computeBlockKdfKey,
  deriveBlockKey,
  deriveBlocksetWithNoPassphraseKey,
  encodeBlockContent,
  encryptBlock,
} from "@/src/utilities/core/block"
import {
  encryptBlockset,
  encryptBlocksetWithNoPassphrase,
} from "@/src/utilities/core/blockset"
import {
  deriveDetachedArchiveKeys,
  deriveProbeKey,
} from "@/src/utilities/core/detachedArchive"
import { deriveLegacyDetachedArchiveKeys } from "@/src/utilities/core/legacy/detachedArchive"
import { computeArchiveKeys } from "@/src/utilities/core/standaloneArchive"
import { encrypt } from "@/src/utilities/crypto/fixedSizeEncryption"
import { generateSalt } from "@/src/utilities/crypto/primitives"
import {
  encodeProbeBlock,
  encodeSchemeHeader,
} from "@/src/utilities/crypto/schemeHeader"
import { Slot } from "@/src/utilities/yubikey/otp"
import { decodeBlockPayload, readPassphrase } from "@/tests/helpers"

// The create → payload → restore pipeline through the real handlers —
// the orchestration the unit and reference suites sit beneath: profile
// trial gating, error classification and blockset share accumulation.
// The create handler itself renders QR images in a live window, so
// creation enters at encryptBlock (src/utilities/core/block.ts), the
// scheme operation the handler wraps with rendering. Argon2 runs make
// this a slow suite (four stretches at the paranoid profile).

const passphrase = "pipeline reference passphrase one"
const secondPassphrase = "pipeline reference passphrase two"

// Frozen legacy payload holding “legacy secret” under the suite
// passphrase, stretched at the legacy profile — generated once with the
// removed legacy encrypt, as nothing creates legacy blocks anymore
const legacyPayload: LegacyPayload = {
  salt: "Wgu0rfS/tL/SbI+/3dDYRA==",
  iv: "xWHoo87GdtrXBBIX8hPiOw==",
  headers:
    "b8Vt/WBLnae5Wt0UHLKNdT9hY1oV+v66YwCGDH7m7Ow8inXIiRabVAdEmIf758hp5vLb6nwrV1mcWL9tlJPY6w==",
  data: "1JLBOqH0iStwJfJDvOuvVgJmAv8ZfnD+k0DjEeKx6oguz7Nfpp7TKLrFHx9pb0JdcHFwWgSBgYce37gVu/UXK3ceVhBDGHy6FO883hgwmdb5dBGWrL/zBGCawKbkDKNFMVa1wiGIx/ZVl4fWD0CHTtYlKXrcwpBqagurOqwoQew=",
  metadata: {},
}

// The shares collected for the blockset restore in progress, if any
const sharesOf = (session: RestoreSession): Buffer[] => {
  return session.blocksetRestore?.shares ?? []
}

// Bring a block and enter a passphrase for it, as the view does for a
// block that asks for one
const restoreAndUnlockBlock = async (
  payload: Payload | LegacyPayload,
  enteredPassphrase: string,
  session = createRestoreSession(),
  paranoid = false,
  slot?: Slot
) => {
  await restoreBlock(payload, paranoid, session)
  return unlockBlock(payload, enteredPassphrase, paranoid, slot, session)
}

suite("blockPipeline", () => {
  test("creates and restores a standard block, classifying a wrong passphrase", async () => {
    const payload = await encryptBlock(
      [{ message: "pipeline secret", passphrase: passphrase }],
      false,
      standardKdfProfile,
      "pipeline"
    )
    assert.strictEqual(payload.metadata.label, "pipeline")
    const session = createRestoreSession()
    // With no blockset restore in progress, the call only tells what
    // the block needs
    const asked = await restoreBlock(payload, false, session)
    assert.deepStrictEqual(asked, { outcome: "passphraseRequired" })
    const wrong = await unlockBlock(
      payload,
      "wrong passphrase entirely",
      false,
      undefined,
      session
    )
    assert.ok(wrong.outcome === "failed")
    assert.strictEqual(wrong.error, "Secret not found")
    assert.strictEqual(wrong.unsupportedVersion, undefined)
    const result = await unlockBlock(
      payload,
      passphrase,
      false,
      undefined,
      session
    )
    assert.ok(result.outcome === "secret")
    assert.strictEqual(result.message, "pipeline secret")
    assert.strictEqual(session.blocksetRestore, null)
  })

  test("creates and restores a multi-secret block", async () => {
    const payload = await encryptBlock(
      [
        { message: "first secret", passphrase: passphrase },
        { message: "second secret", passphrase: secondPassphrase },
      ],
      false,
      standardKdfProfile
    )
    const first = await restoreAndUnlockBlock(payload, passphrase)
    assert.ok(first.outcome === "secret")
    assert.strictEqual(first.message, "first secret")
    const second = await restoreAndUnlockBlock(payload, secondPassphrase)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "second secret")
  })

  test("restores a paranoid block only with the mode enabled", async () => {
    const payload = await encryptBlock(
      [{ message: "paranoid secret", passphrase: passphrase }],
      false,
      paranoidKdfProfile
    )
    // Off, the paranoid row is never trialed — the deliberate contract:
    // a paranoid block reports a wrong passphrase until the mode is on
    const withoutMode = await restoreAndUnlockBlock(
      payload,
      passphrase,
      createRestoreSession(),
      false
    )
    assert.ok(withoutMode.outcome === "failed")
    assert.strictEqual(withoutMode.error, "Secret not found")
    const withMode = await restoreAndUnlockBlock(
      payload,
      passphrase,
      createRestoreSession(),
      true
    )
    assert.ok(withMode.outcome === "secret")
    assert.strictEqual(withMode.message, "paranoid secret")
  })

  test("accumulates blockset shares across restores, ignoring duplicates", async () => {
    const payloads = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      3,
      2,
      standardKdfProfile
    )
    assert.strictEqual(payloads.length, 3)
    assert.ok(payloads[0] !== undefined && payloads[1] !== undefined)
    const session = createRestoreSession()
    // One block alone never restores a secret — its share is collected
    // and the next block is asked for
    const first = await restoreAndUnlockBlock(payloads[0], passphrase, session)
    assert.deepStrictEqual(first, { outcome: "nextBlockRequired" })
    assert.strictEqual(sharesOf(session).length, 1)
    // The passphrase that unlocked the first block is tried on the next
    // ones — the same block again adds nothing
    const duplicate = await restoreBlock(payloads[0], false, session)
    assert.deepStrictEqual(duplicate, { outcome: "nextBlockRequired" })
    assert.strictEqual(sharesOf(session).length, 1)
    // A second distinct share meets the 2-of-3 threshold, and the
    // blockset restore is over
    const second = await restoreBlock(payloads[1], false, session)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "blockset secret")
    assert.strictEqual(session.blocksetRestore, null)
  })

  test("restores a blockset secret with the line break it ends with", async () => {
    const payloads = await encryptBlockset(
      [{ message: "blockset secret\n", passphrase: passphrase }],
      3,
      2,
      standardKdfProfile
    )
    const [firstPayload, secondPayload] = payloads
    assert.ok(firstPayload !== undefined && secondPayload !== undefined)
    const session = createRestoreSession()
    await restoreAndUnlockBlock(firstPayload, passphrase, session)
    // The secret comes back as it was entered — a single block keeps
    // its final line break, and so does a blockset
    const second = await restoreBlock(secondPayload, false, session)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "blockset secret\n")
  })

  test("asks for the next block until a threshold above two is met", async () => {
    const payloads = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      5,
      3,
      standardKdfProfile
    )
    assert.strictEqual(payloads.length, 5)
    const [firstPayload, secondPayload, thirdPayload] = payloads
    assert.ok(
      firstPayload !== undefined &&
        secondPayload !== undefined &&
        thirdPayload !== undefined
    )
    const session = createRestoreSession()
    const first = await restoreAndUnlockBlock(firstPayload, passphrase, session)
    assert.deepStrictEqual(first, { outcome: "nextBlockRequired" })
    // Two shares of a 3-of-5 are combined and found short — told by the
    // message the tool fails with, the only signal it gives (see
    // restoreMessage in src/handlers/restore.ts) — and both stay
    // collected
    const second = await restoreBlock(secondPayload, false, session)
    assert.deepStrictEqual(second, { outcome: "nextBlockRequired" })
    assert.strictEqual(sharesOf(session).length, 2)
    const third = await restoreBlock(thirdPayload, false, session)
    assert.ok(third.outcome === "secret")
    assert.strictEqual(third.message, "blockset secret")
    assert.strictEqual(session.blocksetRestore, null)
  })

  test("restores a blockset with no passphrase without one, and its concealed secret with its own", async () => {
    const payloads = await encryptBlocksetWithNoPassphrase(
      "secret with no passphrase",
      [{ message: "concealed secret", passphrase: secondPassphrase }],
      3,
      2,
      standardKdfProfile
    )
    assert.strictEqual(payloads.length, 3)
    assert.ok(payloads[0] !== undefined && payloads[1] !== undefined)
    const session = createRestoreSession()
    // The block that starts the blockset is reported, and its share is
    // not collected until the user has been told
    const unconfirmed = await restoreBlock(payloads[0], false, session)
    assert.deepStrictEqual(unconfirmed, {
      outcome: "noPassphraseConfirmationRequired",
    })
    assert.strictEqual(session.blocksetRestore, null)
    const first = await restoreBlocksetBlockWithNoPassphrase(
      payloads[0],
      session
    )
    assert.deepStrictEqual(first, { outcome: "nextBlockRequired" })
    assert.strictEqual(sharesOf(session).length, 1)
    // Reported once for the blockset — its next block restores the
    // secret
    const second = await restoreBlock(payloads[1], false, session)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "secret with no passphrase")
    assert.strictEqual(session.blocksetRestore, null)
    // A passphrase entered for the block is all that is tried — the way
    // to the concealed secret, whose next block it unlocks too
    const concealedSession = createRestoreSession()
    const concealedFirst = await restoreAndUnlockBlock(
      payloads[0],
      secondPassphrase,
      concealedSession
    )
    assert.deepStrictEqual(concealedFirst, { outcome: "nextBlockRequired" })
    const concealedSecond = await restoreBlock(
      payloads[1],
      false,
      concealedSession
    )
    assert.ok(concealedSecond.outcome === "secret")
    assert.strictEqual(concealedSecond.message, "concealed secret")
    // A wrong passphrase fails as one — it never falls back to the
    // secret that takes none, which the user can restore afterwards
    const wrongSession = createRestoreSession()
    const wrong = await restoreAndUnlockBlock(
      payloads[0],
      "wrong passphrase entirely",
      wrongSession
    )
    assert.ok(wrong.outcome === "failed")
    assert.strictEqual(wrong.error, "Secret not found")
    assert.strictEqual(wrongSession.blocksetRestore, null)
    const withoutPassphrase = await restoreBlocksetBlockWithNoPassphrase(
      payloads[0],
      wrongSession
    )
    assert.deepStrictEqual(withoutPassphrase, { outcome: "nextBlockRequired" })
  })

  test("restores without a passphrase only a block of a blockset with no passphrase", async () => {
    const block = await encryptBlock(
      [{ message: "pipeline secret", passphrase: passphrase }],
      false,
      standardKdfProfile
    )
    const session = createRestoreSession()
    const result = await restoreBlocksetBlockWithNoPassphrase(block, session)
    assert.ok(result.outcome === "failed")
    assert.strictEqual(result.error, "Secret not found")
    assert.strictEqual(session.blocksetRestore, null)
    const legacyResult = await restoreBlocksetBlockWithNoPassphrase(
      legacyPayload,
      session
    )
    assert.ok(legacyResult.outcome === "failed")
  })

  test("reports a block that is not part of the blockset with no passphrase being restored", async () => {
    const blocksetWithNoPassphrase = await encryptBlocksetWithNoPassphrase(
      "secret with no passphrase",
      [],
      2,
      2,
      standardKdfProfile
    )
    // The same secret, even, carries another encrypted secret
    const otherBlocksetWithNoPassphrase = await encryptBlocksetWithNoPassphrase(
      "secret with no passphrase",
      [],
      2,
      2,
      standardKdfProfile
    )
    const blockset = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      2,
      2,
      standardKdfProfile
    )
    const block = await encryptBlock(
      [{ message: "pipeline secret", passphrase: passphrase }],
      false,
      standardKdfProfile
    )
    assert.ok(
      blocksetWithNoPassphrase[0] !== undefined &&
        blocksetWithNoPassphrase[1] !== undefined &&
        otherBlocksetWithNoPassphrase[0] !== undefined &&
        blockset[0] !== undefined
    )
    const session = createRestoreSession()
    await restoreBlocksetBlockWithNoPassphrase(
      blocksetWithNoPassphrase[0],
      session
    )
    const [share] = sharesOf(session)
    assert.ok(share !== undefined)
    // A block of another blockset with no passphrase, a block of a
    // blockset that takes a passphrase and a single block alike — and
    // none of them changes the blockset restore
    for (const payload of [
      otherBlocksetWithNoPassphrase[0],
      blockset[0],
      block,
      legacyPayload,
    ]) {
      assert.deepStrictEqual(await restoreBlock(payload, false, session), {
        outcome: "notPartOfBlockset",
      })
      assert.deepStrictEqual(sharesOf(session), [share])
    }
    // Nor does a passphrase entered for such a block, or restoring it
    // without one
    assert.deepStrictEqual(
      await unlockBlock(block, passphrase, false, undefined, session),
      { outcome: "notPartOfBlockset" }
    )
    assert.deepStrictEqual(
      await restoreBlocksetBlockWithNoPassphrase(
        otherBlocksetWithNoPassphrase[0],
        session
      ),
      { outcome: "notPartOfBlockset" }
    )
    assert.deepStrictEqual(sharesOf(session), [share])
    const second = await restoreBlock(
      blocksetWithNoPassphrase[1],
      false,
      session
    )
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "secret with no passphrase")
  })

  test("reports a block that is not part of the blockset being restored using a passphrase", async () => {
    const blockset = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      2,
      2,
      standardKdfProfile
    )
    // Under the same passphrase, so nothing but what its blocks carry
    // tells it from the blockset above
    const otherBlockset = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      2,
      2,
      standardKdfProfile
    )
    const block = await encryptBlock(
      [{ message: "pipeline secret", passphrase: passphrase }],
      false,
      standardKdfProfile
    )
    const otherBlock = await encryptBlock(
      [{ message: "other secret", passphrase: secondPassphrase }],
      false,
      standardKdfProfile
    )
    const blocksetWithNoPassphrase = await encryptBlocksetWithNoPassphrase(
      "secret with no passphrase",
      [],
      2,
      2,
      standardKdfProfile
    )
    assert.ok(
      blockset[0] !== undefined &&
        blockset[1] !== undefined &&
        otherBlockset[0] !== undefined &&
        blocksetWithNoPassphrase[0] !== undefined
    )
    const session = createRestoreSession()
    await restoreAndUnlockBlock(blockset[0], passphrase, session)
    const [share] = sharesOf(session)
    assert.ok(share !== undefined)
    // A block of another blockset and a single block, which the
    // passphrase of the blockset decrypts, and a block under another
    // passphrase, a block of a blockset with no passphrase and a legacy
    // block, which it does not — none of them changes the blockset
    // restore, and nothing of them is returned
    for (const payload of [
      otherBlockset[0],
      block,
      otherBlock,
      blocksetWithNoPassphrase[0],
      legacyPayload,
    ]) {
      assert.deepStrictEqual(await restoreBlock(payload, false, session), {
        outcome: "notPartOfBlockset",
      })
      assert.deepStrictEqual(sharesOf(session), [share])
    }
    // Nor does the block’s own passphrase, entered for it
    assert.deepStrictEqual(
      await unlockBlock(
        otherBlock,
        secondPassphrase,
        false,
        undefined,
        session
      ),
      { outcome: "notPartOfBlockset" }
    )
    assert.deepStrictEqual(sharesOf(session), [share])
    const second = await restoreBlock(blockset[1], false, session)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "blockset secret")
    // Once the blockset restore is stopped, which gives the window a
    // new session, the block is restored like any other
    const restoredBlock = await restoreAndUnlockBlock(block, passphrase)
    assert.ok(restoredBlock.outcome === "secret")
    assert.strictEqual(restoredBlock.message, "pipeline secret")
  })

  test("reports a failure other than a wrong passphrase as a failure while a blockset is being restored", async () => {
    const blockset = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      2,
      2,
      standardKdfProfile
    )
    assert.ok(blockset[0] !== undefined && blockset[1] !== undefined)
    const session = createRestoreSession()
    await restoreAndUnlockBlock(blockset[0], passphrase, session)
    const [share] = sharesOf(session)
    assert.ok(share !== undefined)
    // A salt the key derivation tool refuses stands in for the tool not
    // starting or being killed — the block is genuine, so it is not
    // reported as not part of the blockset and the share collected stays
    const failed = await restoreBlock(
      { ...blockset[1], salt: "" },
      false,
      session
    )
    assert.strictEqual(failed.outcome, "failed")
    assert.deepStrictEqual(sharesOf(session), [share])
    const second = await restoreBlock(blockset[1], false, session)
    assert.ok(second.outcome === "secret")
    assert.strictEqual(second.message, "blockset secret")
  })

  test("asks for the passphrase of blockset and legacy blocks", async () => {
    const [share] = await encryptBlockset(
      [{ message: "blockset secret", passphrase: passphrase }],
      3,
      2,
      standardKdfProfile
    )
    assert.ok(share !== undefined)
    const session = createRestoreSession()
    const shareResult = await restoreBlock(share, false, session)
    assert.deepStrictEqual(shareResult, { outcome: "passphraseRequired" })
    assert.strictEqual(session.blocksetRestore, null)
    // Legacy blocks predate blocksets with no passphrase
    const legacyResult = await restoreBlock(legacyPayload)
    assert.deepStrictEqual(legacyResult, { outcome: "passphraseRequired" })
  })

  test("restores legacy payloads, failing slots and wrong passphrases on them", async () => {
    const result = await restoreAndUnlockBlock(legacyPayload, passphrase)
    assert.ok(result.outcome === "secret")
    assert.strictEqual(result.message, "legacy secret")
    // Legacy blocks predate YubiKey protection — a slot fails exactly
    // like a wrong passphrase, before any key derivation
    const withSlot = await restoreAndUnlockBlock(
      legacyPayload,
      passphrase,
      createRestoreSession(),
      false,
      2
    )
    assert.ok(withSlot.outcome === "failed")
    assert.strictEqual(withSlot.error, "Secret not found")
    const wrong = await restoreAndUnlockBlock(
      legacyPayload,
      "wrong passphrase entirely"
    )
    assert.ok(wrong.outcome === "failed")
    assert.strictEqual(wrong.error, "Header not found")
    assert.strictEqual(wrong.unsupportedVersion, undefined)
  })

  test("classifies legacy blockset shares by prefix and shape", async () => {
    // Share-shaped: shamir: prefix, long enough and never valid UTF-8
    // (see classifyPrefixedShare in src/utilities/core/legacy/blockset.ts)
    const share = Buffer.alloc(60, 0xff)
    // Frozen legacy payload holding that share under the suite
    // passphrase — generated once with the removed legacy encrypt
    const payload: LegacyPayload = {
      salt: "s0q6TEE21X1ZedMPxemztQ==",
      iv: "OOw5To/1RIikUgrdY1K26g==",
      headers:
        "kPcjDYYkJhjU+kl2Zcm450mGNLEOgcm7LqWoMUAgUHVXnC6r1AGdJGyg+3M0bPpQcvpOpQodnz/QkQKkwP6HLg==",
      data: "m1UO6Ew2B/rhyAEnNBpcjMcIiOW+8IInPpbKHeivMmMeXgqfd/Pj675tsHLnJz65w8NQ/M5aMnCndN3wtP+Cd97Dju75BWbR6aqDnFQiZKTMrjP2tkAK/YGJn6slBUt3pinsA7jqmo0pOx8j2V+P1wDe7lW7OEVddvKD4jf4lXJh4NBG+i8HhWzuBWEkoHhvyfb43Sv11ntZYspRcFm1HJYL35qjqI4JdPsNNXrlCMC/6h26OoU8KomhHWz2BQaO",
      metadata: {},
    }
    const session = createRestoreSession()
    // One share is collected and the next block asked for — the
    // classification routed the message into share accumulation rather
    // than returning it as a secret
    const result = await restoreAndUnlockBlock(payload, passphrase, session)
    assert.deepStrictEqual(result, { outcome: "nextBlockRequired" })
    assert.strictEqual(sharesOf(session).length, 1)
    assert.deepStrictEqual(sharesOf(session)[0], share)
  })

  test("restores the legacy reference blockset through the handlers", async () => {
    // The published legacy blockset (see tests/fixtures/README.md), a
    // 2-of-3 whose blocks carry both reference secrets, each under its
    // own passphrase — brought and unlocked as the app does, where the
    // reference suite restores it with the scheme modules alone
    const directory = "tests/fixtures/legacy/blocks/blockset"
    const payloads = readdirSync(directory)
      .filter((entry) => entry.endsWith(".jpg"))
      .sort()
      .map((entry) => decodeBlockPayload(join(directory, entry)))
    assert.strictEqual(payloads.length, 3)
    const [firstPayload, secondPayload] = payloads as LegacyPayload[]
    assert.ok(firstPayload !== undefined && secondPayload !== undefined)
    for (const name of ["1.txt", "2.txt"]) {
      const session = createRestoreSession()
      const first = await restoreAndUnlockBlock(
        firstPayload,
        readPassphrase(join("tests/fixtures/legacy/passphrases", name)),
        session
      )
      assert.deepStrictEqual(first, { outcome: "nextBlockRequired" })
      const second = await restoreBlock(secondPayload, false, session)
      assert.ok(second.outcome === "secret")
      assert.strictEqual(
        second.message,
        readFileSync(join("tests/fixtures/secrets", name), "utf8")
      )
      assert.strictEqual(session.blocksetRestore, null)
    }
  })

  test("classifies future versions and headerless payloads", async () => {
    const salt = generateSalt()
    const kdfKey = await computeBlockKdfKey(
      passphrase,
      salt,
      standardKdfProfile
    )
    const craft = (message: Buffer): Payload => {
      return {
        salt: salt.toString("base64"),
        data: encrypt(
          [{ key: deriveBlockKey(kdfKey), message: message }],
          blockSize
        ).toString("base64"),
        metadata: {},
      }
    }
    // A future version decrypts, then reports as such — never as a wrong
    // passphrase
    const futureVersion = await restoreAndUnlockBlock(
      craft(
        Buffer.concat([encodeSchemeHeader(3), Buffer.from("future secret")])
      ),
      passphrase
    )
    assert.ok(futureVersion.outcome === "failed")
    assert.strictEqual(futureVersion.unsupportedVersion, true)
    // A headerless plaintext (pre-release beta blocks) fails like a
    // wrong passphrase
    const headerless = await restoreAndUnlockBlock(
      craft(Buffer.from("headerless secret")),
      passphrase
    )
    assert.ok(headerless.outcome === "failed")
    assert.strictEqual(headerless.error, "Secret not found")
    assert.strictEqual(headerless.unsupportedVersion, undefined)
    // A future version of a block with no passphrase authenticates
    // without one and reports as such too — never as a block that needs
    // a passphrase
    const futureVersionPayloadWithNoPassphrase: Payload = {
      salt: salt.toString("base64"),
      data: encrypt(
        [
          {
            key: deriveBlocksetWithNoPassphraseKey(salt),
            message: Buffer.concat([
              encodeSchemeHeader(3),
              Buffer.from("future share"),
            ]),
          },
        ],
        blockSize
      ).toString("base64"),
      metadata: {},
    }
    const futureVersionWithNoPassphrase = await restoreBlock(
      futureVersionPayloadWithNoPassphrase
    )
    assert.ok(futureVersionWithNoPassphrase.outcome === "failed")
    assert.strictEqual(futureVersionWithNoPassphrase.unsupportedVersion, true)
  })
})

suite("standaloneArchivePipeline", () => {
  const createFixture = async (): Promise<{
    archivePath: string
    filePath: string
    outputDir: string
  }> => {
    const directory = await mkdtemp(join(tmpdir(), "superbacked-pipeline-"))
    const filePath = join(directory, "pipeline.txt")
    await writeFile(filePath, "standalone archive pipeline content")
    return {
      archivePath: join(directory, "backup.superbacked"),
      filePath,
      outputDir: await mkdtemp(join(tmpdir(), "superbacked-pipeline-out-")),
    }
  }

  test("creates and restores an archive, classifying a wrong passphrase", async () => {
    const fixture = await createFixture()
    const created = await createStandaloneArchive(
      [fixture.filePath],
      fixture.archivePath,
      passphrase,
      false
    )
    assert.ok(created.success === true)
    assert.strictEqual(created.manifest[0]?.name, "pipeline.txt")
    const restored = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      passphrase,
      false
    )
    assert.ok(restored.success === true)
    const entry = restored.files.find((file) => file.endsWith("pipeline.txt"))
    assert.ok(entry !== undefined)
    assert.strictEqual(
      await readFile(join(fixture.outputDir, entry), "utf-8"),
      "standalone archive pipeline content"
    )
    const wrong = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      "wrong passphrase entirely",
      false
    )
    assert.ok(wrong.success === false)
    assert.strictEqual(wrong.authenticationFailed, true)
    assert.strictEqual(wrong.unsupportedVersion, undefined)
  })

  test("restores a paranoid archive only with the mode enabled", async () => {
    const fixture = await createFixture()
    const created = await createStandaloneArchive(
      [fixture.filePath],
      fixture.archivePath,
      passphrase,
      true
    )
    assert.ok(created.success === true)
    const withoutMode = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      passphrase,
      false
    )
    assert.ok(withoutMode.success === false)
    assert.strictEqual(withoutMode.authenticationFailed, true)
    const withMode = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      passphrase,
      true
    )
    assert.ok(withMode.success === true)
  })

  test("reports archives from a newer version", async () => {
    const fixture = await createFixture()
    const created = await createStandaloneArchive(
      [fixture.filePath],
      fixture.archivePath,
      passphrase,
      false
    )
    assert.ok(created.success === true)
    // Splice in a probe declaring version 3 under the archive’s own
    // probe key — the cascade must report the version, never a wrong
    // passphrase
    const file = await readFile(fixture.archivePath)
    const keys = await computeArchiveKeys(
      passphrase,
      file.subarray(0, 16),
      standardKdfProfile
    )
    encodeProbeBlock(keys.probeKey, 3).copy(file, 16)
    await writeFile(fixture.archivePath, file)
    const result = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      passphrase,
      false
    )
    assert.ok(result.success === false)
    assert.strictEqual(result.unsupportedVersion, true)
    assert.strictEqual(result.authenticationFailed, false)
  })

  test("reports an archive that fails once its key is proven", async () => {
    const fixture = await createFixture()
    const created = await createStandaloneArchive(
      [fixture.filePath],
      fixture.archivePath,
      passphrase,
      false
    )
    assert.ok(created.success === true)
    // Alter the authentication tag, the last bytes of the archive — the
    // probe still matches, so the passphrase is proven and the failure
    // must never read as a wrong one
    const file = await readFile(fixture.archivePath)
    file.writeUInt8(file.readUInt8(file.length - 1) ^ 1, file.length - 1)
    await writeFile(fixture.archivePath, file)
    const result = await restoreStandaloneArchive(
      fixture.archivePath,
      fixture.outputDir,
      passphrase,
      false
    )
    assert.ok(result.success === false)
    assert.strictEqual(result.verificationFailed, true)
    assert.strictEqual(result.authenticationFailed, false)
    // An archive that cannot be read fails as the file system’s
    const missing = await restoreStandaloneArchive(
      join(fixture.outputDir, "missing.superbacked"),
      fixture.outputDir,
      passphrase,
      false
    )
    assert.ok(missing.success === false)
    assert.strictEqual(missing.verificationFailed, undefined)
  })
})

suite("detachedArchivePipeline", () => {
  test("creates and restores a detached archive through the handlers", async () => {
    const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
    const filePath = join(directory, "secret.txt")
    await writeFile(filePath, "pipeline archive content")
    const masterKey = randomBytes(32).toString("base64")
    const blockContent = encodeBlockContent(
      "pipeline archive secret",
      masterKey
    )
    // The block’s era selects the chain the renderer names the file by —
    // and restoration re-detects the scheme by probe, never by the flag
    const described = describeDetachedArchive(blockContent, false)
    assert.ok(described !== null)
    assert.strictEqual(
      described.filename,
      deriveDetachedArchiveKeys(Buffer.from(masterKey, "base64")).filename
    )
    assert.strictEqual(
      describeDetachedArchive(blockContent, true)?.filename,
      deriveLegacyDetachedArchiveKeys(Buffer.from(masterKey, "base64")).filename
    )
    const archivePath = join(directory, `${described.filename}.superbacked`)
    const created = await createDetachedArchive(
      [filePath],
      archivePath,
      blockContent
    )
    assert.ok(created.success === true)
    const outputDir = await mkdtemp(
      join(tmpdir(), "superbacked-test-restored-")
    )
    const restored = await restoreDetachedArchive(
      archivePath,
      outputDir,
      blockContent
    )
    assert.ok(restored.success === true)
    const restoredPath = restored.files[0]
    assert.ok(restoredPath !== undefined)
    assert.strictEqual(
      await readFile(join(outputDir, restoredPath), "utf-8"),
      "pipeline archive content"
    )
    // The HMAC binds the archive to its block content — any other content
    // fails even though the master key would decrypt
    const altered = await restoreDetachedArchive(
      archivePath,
      outputDir,
      encodeBlockContent("altered secret", masterKey)
    )
    assert.ok(altered.success === false)
    assert.strictEqual(altered.unsupportedVersion, undefined)
    // It is the archive that failed, not reading or writing it — what
    // was extracted is there and not to be trusted
    assert.strictEqual(altered.verificationFailed, true)
    // An archive that cannot be read fails as the file system’s
    const missing = await restoreDetachedArchive(
      join(outputDir, "missing.superbacked"),
      outputDir,
      blockContent
    )
    assert.ok(missing.success === false)
    assert.strictEqual(missing.verificationFailed, undefined)
  })

  // The probe → legacy fallback is pinned against the real legacy
  // reference pair (see tests/referenceBlocks.test.ts)

  test("classifies future versions without falling back", async () => {
    const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
    const filePath = join(directory, "secret.txt")
    await writeFile(filePath, "pipeline archive content")
    const masterKey = randomBytes(32)
    const blockContent = encodeBlockContent(
      "pipeline archive secret",
      masterKey.toString("base64")
    )
    const archivePath = join(directory, "archive.superbacked")
    const created = await createDetachedArchive(
      [filePath],
      archivePath,
      blockContent
    )
    assert.ok(created.success === true)
    // Splice in a probe declaring version 3 under the archive’s own probe
    // key — the consumer must report the version, never fall back to the
    // legacy scheme
    const file = await readFile(archivePath)
    const keys = deriveDetachedArchiveKeys(masterKey)
    encodeProbeBlock(deriveProbeKey(keys.encryptionKey), 3).copy(file, 0)
    await writeFile(archivePath, file)
    const outputDir = await mkdtemp(
      join(tmpdir(), "superbacked-test-restored-")
    )
    const result = await restoreDetachedArchive(
      archivePath,
      outputDir,
      blockContent
    )
    assert.ok(result.success === false)
    assert.strictEqual(result.unsupportedVersion, true)
  })
})
