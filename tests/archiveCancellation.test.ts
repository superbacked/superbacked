import assert from "assert"
import { randomBytes } from "crypto"
import { mkdtemp, readdir, stat, truncate, writeFile } from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"
import { setTimeout as sleep } from "timers/promises"

import {
  createDetachedArchives,
  describeDetachedArchive,
  restoreDetachedArchive,
} from "@/src/handlers/detachedArchive"
import { createStandaloneArchive } from "@/src/handlers/standaloneArchive"
import { encodeBlockContent } from "@/src/utilities/core/block"
import { restoreLegacyStandaloneArchive } from "@/src/utilities/core/legacy/standaloneArchive"
import {
  AuthenticationError,
  createStandaloneArchive as createStandaloneArchiveUtility,
  restoreStandaloneArchive as restoreStandaloneArchiveUtility,
} from "@/src/utilities/core/standaloneArchive"

// What archive work leaves on disk when it fails or is stopped: creation
// nothing, restoration what it extracted — and a stopped restoration is
// never reported as a wrong passphrase. Work is stopped in the middle
// of its stream: the signal is raised once a file of the output holds a
// megabyte, with sources large enough for the stream to still be
// running then (they are sparse, so they cost no disk). The window
// plumbing
// that raises the signal in the app (see src/utilities/ipc/senderRun.ts)
// needs a running app and is not covered here, and neither is a stop
// landing between two archives of a set.

const legacyArchivePath =
  "tests/fixtures/legacy/standalone-archives/backup.superbacked"

const megabyte = 1024 * 1024

const createSourceFile = async (size: number): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
  const filePath = join(directory, "secret.bin")
  await writeFile(filePath, "")
  await truncate(filePath, size)
  return filePath
}

const createOutputDir = (): Promise<string> => {
  return mkdtemp(join(tmpdir(), "superbacked-test-output-"))
}

const createBlockContent = (): string => {
  return encodeBlockContent(
    "cancellation secret",
    randomBytes(32).toString("base64")
  )
}

const isAbortError = (error: unknown): boolean => {
  return error instanceof Error && error.name === "AbortError"
}

// What counts as work well under way: a megabyte written, which is past
// anything written before the stream starts (an archive’s header, the
// folders an extraction makes) and far from the end of the sources used
const underWaySize = megabyte

// Size of the largest file anywhere under a directory — folders do not
// count, as an extraction makes them before it writes a byte
const largestFileSize = async (directory: string): Promise<number> => {
  let largest = 0
  const names = await readdir(directory, { recursive: true })
  for (const name of names) {
    const stats = await stat(join(directory, name)).catch(() => null)
    if (stats !== null && stats.isFile() === true && stats.size > largest) {
      largest = stats.size
    }
  }
  return largest
}

// Raise the signal once the work is well under way in the directory,
// then hand back the work — which is expected to still be running
// then, so a test that asserts the signal was raised fails rather than
// passes when the work was over too soon
const stopOnceUnderWay = async <T>(
  directory: string,
  controller: AbortController,
  work: Promise<T>
): Promise<T> => {
  let settled = false
  const settle = () => {
    settled = true
  }
  void work.then(settle, settle)
  while (settled === false && controller.signal.aborted === false) {
    if ((await largestFileSize(directory)) >= underWaySize) {
      controller.abort()
    }
    await sleep(1)
  }
  return work
}

suite("detachedArchiveCancellation", () => {
  test("creates every archive under the name its block content derives", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    const blockContents = [createBlockContent(), createBlockContent()]
    const result = await createDetachedArchives(
      blockContents.map((blockContent) => {
        return { blockContent: blockContent, filePaths: [filePath] }
      }),
      outputDir
    )
    assert.ok(result.success === true)
    assert.deepStrictEqual(
      (await readdir(outputDir)).sort(),
      blockContents
        .map((blockContent) => {
          return `${describeDetachedArchive(blockContent, false)?.filename}.superbacked`
        })
        .sort()
    )
  })

  test("removes the archives already written when a later one fails", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    const result = await createDetachedArchives(
      [
        { blockContent: createBlockContent(), filePaths: [filePath] },
        {
          blockContent: createBlockContent(),
          filePaths: [join(outputDir, "missing.txt")],
        },
      ],
      outputDir
    )
    assert.ok(result.success === false)
    assert.deepStrictEqual(await readdir(outputDir), [])
  })

  test("removes the archive being written when creation is stopped", async () => {
    const filePath = await createSourceFile(512 * megabyte)
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const result = await stopOnceUnderWay(
      outputDir,
      controller,
      createDetachedArchives(
        [{ blockContent: createBlockContent(), filePaths: [filePath] }],
        outputDir,
        controller.signal
      )
    )
    assert.strictEqual(controller.signal.aborted, true)
    assert.ok(result.success === false)
    assert.deepStrictEqual(await readdir(outputDir), [])
  })

  test("never writes over an archive already at its path", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    const archives = [
      { blockContent: createBlockContent(), filePaths: [filePath] },
    ]
    const first = await createDetachedArchives(archives, outputDir)
    assert.ok(first.success === true)
    const [name] = await readdir(outputDir)
    assert.ok(name !== undefined)
    const size = (await stat(join(outputDir, name))).size
    // The same archive again fails on the file that is there, and its
    // failure leaves that file alone
    const second = await createDetachedArchives(archives, outputDir)
    assert.ok(second.success === false)
    assert.deepStrictEqual(await readdir(outputDir), [name])
    assert.strictEqual((await stat(join(outputDir, name))).size, size)
  })

  test("keeps what a stopped restoration extracted", async () => {
    const filePath = await createSourceFile(32 * megabyte)
    const archivesDir = await createOutputDir()
    const blockContent = createBlockContent()
    const created = await createDetachedArchives(
      [{ blockContent: blockContent, filePaths: [filePath] }],
      archivesDir
    )
    assert.ok(created.success === true)
    const filename = describeDetachedArchive(blockContent, false)?.filename
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const result = await stopOnceUnderWay(
      outputDir,
      controller,
      restoreDetachedArchive(
        join(archivesDir, `${filename}.superbacked`),
        outputDir,
        blockContent,
        controller.signal
      )
    )
    assert.strictEqual(controller.signal.aborted, true)
    assert.ok(result.success === false)
    assert.strictEqual(result.unsupportedVersion, undefined)
    assert.ok((await largestFileSize(outputDir)) >= underWaySize)
  })
})

suite("standaloneArchiveCancellation", () => {
  test("leaves nothing behind when creation is stopped", async () => {
    const filePath = await createSourceFile(512 * megabyte)
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const result = await stopOnceUnderWay(
      outputDir,
      controller,
      createStandaloneArchive(
        [filePath],
        join(outputDir, "backup.superbacked"),
        "cancellation reference passphrase",
        false,
        undefined,
        undefined,
        controller.signal
      )
    )
    assert.strictEqual(controller.signal.aborted, true)
    assert.ok(result.success === false)
    assert.strictEqual(result.yubikeyErrorCode, undefined)
    assert.deepStrictEqual(await readdir(outputDir), [])
    // The stopped run let go of the path, so the next one is not
    // refused as a second writer
    const retried = await createStandaloneArchive(
      [await createSourceFile(megabyte)],
      join(outputDir, "backup.superbacked"),
      "cancellation reference passphrase",
      false
    )
    assert.ok(retried.success === true)
    assert.deepStrictEqual(await readdir(outputDir), ["backup.superbacked"])
  })

  test("writes nothing when creation is stopped before it writes", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const pending = createStandaloneArchive(
      [filePath],
      join(outputDir, "backup.superbacked"),
      "cancellation reference passphrase",
      false,
      undefined,
      undefined,
      controller.signal
    )
    // Lands during the stretch, which runs to its end
    controller.abort()
    const result = await pending
    assert.ok(result.success === false)
    assert.deepStrictEqual(await readdir(outputDir), [])
  })

  test("leaves no temporary file behind when creation succeeds", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    const result = await createStandaloneArchive(
      [filePath],
      join(outputDir, "backup.superbacked"),
      "cancellation reference passphrase",
      false
    )
    assert.ok(result.success === true)
    assert.deepStrictEqual(await readdir(outputDir), ["backup.superbacked"])
  })

  test("writes over a temporary file left behind", async () => {
    const filePath = await createSourceFile(megabyte)
    const outputDir = await createOutputDir()
    await writeFile(join(outputDir, "backup.superbacked.tmp"), "left behind")
    const result = await createStandaloneArchive(
      [filePath],
      join(outputDir, "backup.superbacked"),
      "cancellation reference passphrase",
      false
    )
    assert.ok(result.success === true)
    assert.deepStrictEqual(await readdir(outputDir), ["backup.superbacked"])
  })

  test("stops a write with an abort error", async () => {
    const filePath = await createSourceFile(512 * megabyte)
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const pending = stopOnceUnderWay(
      outputDir,
      controller,
      createStandaloneArchiveUtility(
        [filePath],
        join(outputDir, "backup.superbacked"),
        randomBytes(16),
        { key: randomBytes(32), probeKey: randomBytes(32) },
        controller.signal
      )
    )
    await assert.rejects(pending, isAbortError)
  })

  test("never reports a stopped restoration as a wrong passphrase", async () => {
    const filePath = await createSourceFile(32 * megabyte)
    const archivePath = join(await createOutputDir(), "backup.superbacked")
    const key = randomBytes(32)
    await createStandaloneArchiveUtility(
      [filePath],
      archivePath,
      randomBytes(16),
      { key: key, probeKey: randomBytes(32) }
    )
    const outputDir = await createOutputDir()
    const controller = new AbortController()
    const pending = stopOnceUnderWay(
      outputDir,
      controller,
      restoreStandaloneArchiveUtility(
        archivePath,
        outputDir,
        key,
        controller.signal
      )
    )
    await assert.rejects(pending, (error: unknown) => {
      return (
        isAbortError(error) && error instanceof AuthenticationError === false
      )
    })
    assert.ok((await largestFileSize(outputDir)) >= underWaySize)
  })

  test("never reports a stopped legacy restoration as a wrong passphrase", async () => {
    // Stopped as its stream starts, before a byte is decrypted, so any
    // key will do
    const controller = new AbortController()
    const pending = restoreLegacyStandaloneArchive(
      legacyArchivePath,
      await createOutputDir(),
      randomBytes(32),
      controller.signal
    )
    controller.abort()
    await assert.rejects(pending, (error: unknown) => {
      return (
        isAbortError(error) && error instanceof AuthenticationError === false
      )
    })
  })
})
