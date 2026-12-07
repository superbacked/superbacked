import assert from "assert"
import { suite, test } from "node:test"

import { isDetachedArchiveFilename } from "@/src/shared/utilities/detachedArchiveFilename"
import { deriveDetachedArchiveKeys } from "@/src/utilities/core/detachedArchive"
import { deriveLegacyDetachedArchiveKeys } from "@/src/utilities/core/legacy/detachedArchive"

// The start screen and restore-archive recognize a detached archive by
// filename alone — the pattern must match the derived filename (see
// src/shared/utilities/detachedArchiveFilename.ts)

suite("detachedArchiveFilename", () => {
  test("matches derived filenames", () => {
    const masterKey = Buffer.alloc(32, 7)
    for (const keys of [
      deriveDetachedArchiveKeys(masterKey),
      deriveLegacyDetachedArchiveKeys(masterKey),
    ]) {
      assert.strictEqual(isDetachedArchiveFilename(keys.filename), false)
      assert.strictEqual(
        isDetachedArchiveFilename(`${keys.filename}.superbacked`),
        true
      )
    }
  })

  test("does not match other filenames", () => {
    for (const filename of [
      "",
      "documents",
      "documents.superbacked",
      "0123456789abcdef0123456789abcde",
      "0123456789abcdef0123456789abcdef0",
      "0123456789ABCDEF0123456789ABCDEF.superbacked",
      "0123456789abcdef0123456789abcdef (1).superbacked",
      "0123456789abcdef0123456789abcdef.tar",
    ]) {
      assert.strictEqual(isDetachedArchiveFilename(filename), false)
    }
  })
})
