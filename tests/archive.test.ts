import assert from "assert"
import { mkdtemp, readFile, writeFile } from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"

import {
  createTarExtractor,
  createTarStream,
} from "@/src/utilities/core/archive"

// The tar integration on its own, below the archive schemes — what the
// schemes rely on it for but cannot observe through their own checks

suite("archive", () => {
  test("fails to create archive when a file is missing", async () => {
    // tar reports a path that does not exist as a warning and leaves it
    // out — an archive must hold every file it was asked to, so the
    // stream fails instead
    const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
    await assert.rejects(
      createTarStream([join(directory, "missing.txt")]).toArray(),
      { code: "ENOENT" }
    )
  })

  test(
    "extractor consumes input past the end-of-archive marker",
    { timeout: 60000 },
    async () => {
      // tar stops reading at the first null block. Whatever follows must
      // still be pulled from the source — in a restore pipeline, that is
      // what carries the last bytes through HMAC and decipher and lets
      // the decipher reach its authentication tag check
      const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
      const filePath = join(directory, "secret.txt")
      await writeFile(filePath, "archive content")
      const archive = Buffer.concat(
        (await createTarStream([filePath]).toArray()) as Buffer[]
      )
      // The archive ends with two null blocks at least — the first chunk
      // below therefore holds the marker, and three chunks follow it
      assert.ok(archive.length >= 2048)
      assert.ok(
        archive.subarray(archive.length - 1024).every((byte) => byte === 0)
      )
      const chunks = [
        archive.subarray(0, archive.length - 512),
        archive.subarray(archive.length - 512),
        Buffer.alloc(512),
        Buffer.alloc(512),
      ]
      let yielded = 0
      // Set only when the source runs to its end — a source released
      // early (its iterator returned) never gets there
      let exhausted = false
      const source = async function* () {
        for (const chunk of chunks) {
          yielded++
          yield chunk
        }
        exhausted = true
      }
      const outputDir = await mkdtemp(
        join(tmpdir(), "superbacked-test-restored-")
      )
      const { extractor, getExtractedFiles } =
        await createTarExtractor(outputDir)
      await extractor(source())
      assert.strictEqual(yielded, chunks.length)
      assert.strictEqual(exhausted, true)
      const files = getExtractedFiles()
      assert.strictEqual(files.length, 1)
      const restoredPath = files[0]
      assert.ok(restoredPath !== undefined)
      assert.strictEqual(
        await readFile(join(outputDir, restoredPath), "utf-8"),
        "archive content"
      )
    }
  )
})
