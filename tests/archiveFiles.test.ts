import assert from "assert"
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  symlink,
  writeFile,
} from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"

import {
  beginArchiveFile,
  endArchiveFile,
  removeArchiveFile,
} from "@/src/utilities/archiveFiles"

// The guard every removal in the app goes through (see
// src/utilities/archiveFiles.ts): whatever path a bug hands it, only an
// archive or an archive’s temporary file is ever removed.

const createDirectory = (): Promise<string> => {
  return mkdtemp(join(tmpdir(), "superbacked-test-"))
}

suite("archiveFiles", () => {
  test("removes an archive and an archive’s temporary file", async () => {
    const directory = await createDirectory()
    const archivePath = join(directory, "backup.superbacked")
    const temporaryPath = join(directory, "backup.superbacked.tmp")
    await writeFile(archivePath, "archive")
    await writeFile(temporaryPath, "temporary")
    assert.strictEqual(await removeArchiveFile(archivePath), true)
    assert.strictEqual(await removeArchiveFile(temporaryPath), true)
    assert.deepStrictEqual(await readdir(directory), [])
  })

  test("never removes a file that is not an archive", async () => {
    const directory = await createDirectory()
    const names = [
      "secret.txt",
      "backup.tmp",
      "backup.superbacked.bak",
      "backup.superbacked.tmp.txt",
      "superbacked",
    ]
    for (const name of names) {
      await writeFile(join(directory, name), name)
      assert.strictEqual(await removeArchiveFile(join(directory, name)), false)
    }
    assert.deepStrictEqual((await readdir(directory)).sort(), names.sort())
  })

  test("never removes a directory, whatever its name", async () => {
    const directory = await createDirectory()
    const path = join(directory, "folder.superbacked")
    await mkdir(path)
    await writeFile(join(path, "inside.txt"), "inside")
    assert.strictEqual(await removeArchiveFile(path), false)
    assert.strictEqual(await removeArchiveFile(directory), false)
    assert.strictEqual(await removeArchiveFile("/"), false)
    assert.strictEqual(await removeArchiveFile(""), false)
    assert.strictEqual(
      await readFile(join(path, "inside.txt"), "utf-8"),
      "inside"
    )
  })

  test("never removes a link nor what it leads to", async () => {
    const directory = await createDirectory()
    const targetPath = join(directory, "target.txt")
    const linkPath = join(directory, "link.superbacked")
    await writeFile(targetPath, "link target")
    await symlink(targetPath, linkPath)
    assert.strictEqual(await removeArchiveFile(linkPath), false)
    assert.strictEqual(await readFile(targetPath, "utf-8"), "link target")
    assert.deepStrictEqual((await readdir(directory)).sort(), [
      "link.superbacked",
      "target.txt",
    ])
  })

  test("reports a missing file without throwing", async () => {
    const directory = await createDirectory()
    assert.strictEqual(
      await removeArchiveFile(join(directory, "missing.superbacked")),
      false
    )
  })

  test("lets one run at a time write a path", async () => {
    const directory = await createDirectory()
    const path = join(directory, "backup.superbacked.tmp")
    beginArchiveFile(path)
    assert.throws(() => {
      beginArchiveFile(path)
    })
    // Another path is not held up
    beginArchiveFile(join(directory, "other.superbacked.tmp"))
    endArchiveFile(path)
    beginArchiveFile(path)
    endArchiveFile(path)
    endArchiveFile(join(directory, "other.superbacked.tmp"))
  })

  test("refuses to claim anything but an archive path", async () => {
    const directory = await createDirectory()
    for (const name of ["secret.txt", "backup.tmp", "backup.superbacked.bak"]) {
      assert.throws(() => {
        beginArchiveFile(join(directory, name))
      })
    }
  })
})
