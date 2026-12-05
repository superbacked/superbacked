import assert from "assert"
import { createHmac, hkdfSync, randomBytes } from "crypto"
import { chmod, mkdtemp, readFile, writeFile } from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"

import { legacyKdfProfile } from "@/src/shared/kdfProfiles"
import {
  AuthenticationError,
  computeArchiveKeys,
  createStandaloneArchive,
  passphraseKeyInfo,
  probeKeyInfo,
  restoreStandaloneArchive,
  schemeVersion,
} from "@/src/utilities/core/standaloneArchive"
import {
  computeChallenge,
  computeProbeKey,
  computeResponseBoundKey,
} from "@/src/utilities/crypto/passphraseKey"

// Reference vectors freeze both archive key derivation paths — the
// single-factor path decrypts every existing archive and the two-factor
// path every archive created with --yubikey, so changing either breaks
// archives in the wild. The two-factor path is pinned by composing the
// stretched key with a software-simulated YubiKey response, as driving
// computeArchiveKey through it requires hardware.
const salt = Buffer.alloc(16, 2)
// Argon2d("lip gift name net sixth", salt) — the frozen stretched key
const stretchedKey = Buffer.from(
  "a6a3889592fe2207aa186c97bdd04d896aef299255bf3c19b3879885c136a4e4",
  "hex"
)

suite("standaloneArchive", () => {
  test("freezes passphrase key info", () => {
    // Changing it changes the key of every archive created with --yubikey
    // (see src/utilities/crypto/passphraseKey.ts)
    assert.strictEqual(passphraseKeyInfo, "archive-key")
  })

  test("computes archive key from passphrase", async () => {
    // Pins the pre-existing Argon2d derivation — existing archives must
    // decrypt forever
    const keys = await computeArchiveKeys(
      "lip gift name net sixth",
      salt,
      legacyKdfProfile
    )
    assert.deepStrictEqual(keys.key, stretchedKey)
  })

  test("freezes archive version", () => {
    assert.strictEqual(schemeVersion, 2)
  })

  test("freezes probe key info and construction", async () => {
    assert.strictEqual(probeKeyInfo, "version-probe")
    // Raw crypto recomputation pins the single-factor probe key — the
    // HKDF sibling of the raw stretched key, never the key itself
    const keys = await computeArchiveKeys(
      "lip gift name net sixth",
      salt,
      legacyKdfProfile
    )
    assert.deepStrictEqual(
      keys.probeKey,
      Buffer.from(
        hkdfSync(
          "sha256",
          stretchedKey,
          Buffer.alloc(0),
          Buffer.from(probeKeyInfo, "utf8"),
          32
        )
      )
    )
    assert.notDeepStrictEqual(keys.probeKey, keys.key)
  })

  test("computes archive key from simulated YubiKey response", () => {
    // The full two-factor pipeline for this passphrase and salt, with the
    // YubiKey simulated in software using a known slot secret
    const slotSecret = Buffer.alloc(20, 3)
    const challenge = computeChallenge(stretchedKey)
    assert.strictEqual(
      challenge.toString("hex"),
      "328dda64b33bf7a7964b0591c5b2fcd2b037fa2773caa9f8b7684a021a87030b"
    )
    const response = createHmac("sha1", slotSecret).update(challenge).digest()
    assert.strictEqual(
      computeResponseBoundKey(
        stretchedKey,
        response,
        passphraseKeyInfo
      ).toString("hex"),
      "8de097620113257180532c70fdb5b66d022cee36b1c14d5c0880ae1e42663dbb"
    )
    // The two-factor probe key sits at the same factor depth — deriving
    // it requires the response, and it never collides with the
    // encryption key
    const probeKey = computeProbeKey(stretchedKey, probeKeyInfo, response)
    assert.notDeepStrictEqual(
      probeKey,
      computeProbeKey(stretchedKey, probeKeyInfo)
    )
    assert.notDeepStrictEqual(
      probeKey,
      computeResponseBoundKey(stretchedKey, response, passphraseKeyInfo)
    )
  })

  // Restoration below runs on random keys, skipping the stretch — the
  // module takes keys, and what is pinned here is how restoration ends
  const createArchive = async (): Promise<{
    archivePath: string
    key: Buffer
    outputDir: string
  }> => {
    const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
    const filePath = join(directory, "secret.txt")
    await writeFile(filePath, "standalone archive content")
    const archivePath = join(directory, "backup.superbacked")
    const key = randomBytes(32)
    await createStandaloneArchive([filePath], archivePath, randomBytes(16), {
      key: key,
      probeKey: randomBytes(32),
    })
    return {
      archivePath: archivePath,
      key: key,
      outputDir: await mkdtemp(join(tmpdir(), "superbacked-test-restored-")),
    }
  }

  test("fails to restore archives tampered past the last entry", async () => {
    const archive = await createArchive()
    // Restores as created, so the rejection below is the flip’s doing
    const files = await restoreStandaloneArchive(
      archive.archivePath,
      archive.outputDir,
      archive.key
    )
    assert.strictEqual(files.length, 1)
    // The flip lands in the last encrypted byte — the second null block
    // closing the tar stream, past everything tar extracts. Extraction
    // itself succeeds, so the authentication tag check is the only thing
    // standing between this archive and a successful restore
    const file = await readFile(archive.archivePath)
    const offset = file.length - 16 - 1
    file.writeUInt8(file.readUInt8(offset) ^ 1, offset)
    await writeFile(archive.archivePath, file)
    await assert.rejects(
      restoreStandaloneArchive(
        archive.archivePath,
        archive.outputDir,
        archive.key
      ),
      AuthenticationError
    )
  })

  test(
    "reports output directory failures as such, not as authentication failures",
    // Permissions do not bind the superuser, so nothing would fail
    { skip: process.getuid?.() === 0 },
    async () => {
      const archive = await createArchive()
      // A read-only output directory — extraction cannot create the
      // first directory of the entry path
      await chmod(archive.outputDir, 0o500)
      try {
        await assert.rejects(
          restoreStandaloneArchive(
            archive.archivePath,
            archive.outputDir,
            archive.key
          ),
          (error: unknown) => {
            assert.ok(error instanceof Error)
            assert.strictEqual(error instanceof AuthenticationError, false)
            assert.ok("syscall" in error)
            return true
          }
        )
      } finally {
        await chmod(archive.outputDir, 0o700)
      }
    }
  )
})
