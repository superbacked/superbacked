import assert from "assert"
import {
  link as hardLink,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  stat,
  symlink,
  writeFile,
} from "fs/promises"
import { suite, test } from "node:test"
import { tmpdir } from "os"
import { join } from "path"

import {
  UnsupportedLinkError,
  assertSupportedLinks,
  createTarExtractor,
  createTarStream,
  findUnsupportedLink,
} from "@/src/utilities/core/archive"

// The tar integration on its own, below the archive schemes — what the
// schemes rely on it for but cannot observe through their own checks

// A folder to archive, holding a file and a folder with a file in it
const createSource = async (): Promise<{
  directory: string
  folder: string
}> => {
  const directory = await mkdtemp(join(tmpdir(), "superbacked-test-"))
  const folder = join(directory, "source")
  await mkdir(join(folder, "nested"), { recursive: true })
  await writeFile(join(folder, "file.txt"), "file content")
  await writeFile(join(folder, "nested", "inner.txt"), "inner content")
  return { directory: directory, folder: folder }
}

suite("archive", () => {
  test("finds no unsupported link among files, folders and links to them", async () => {
    // A link is archived when it points straight at a file or folder
    // that is in the archive too — beside it, below it or above it
    const { directory, folder } = await createSource()
    await symlink("file.txt", join(folder, "toFile"))
    await symlink("nested", join(folder, "toFolder"))
    await symlink("nested/inner.txt", join(folder, "toInner"))
    await symlink("../file.txt", join(folder, "nested", "toParentFile"))
    await symlink(".", join(folder, "nested", "toItsFolder"))
    assert.strictEqual(await findUnsupportedLink([folder]), null)
    await assert.doesNotReject(assertSupportedLinks([folder]))
    // A link out of one path is into the archive when it points into
    // another of the paths archived with it
    const sibling = join(directory, "sibling.txt")
    await writeFile(sibling, "sibling content")
    await symlink("../sibling.txt", join(folder, "toSibling"))
    assert.strictEqual(await findUnsupportedLink([folder, sibling]), null)
    assert.strictEqual(await findUnsupportedLink([folder]), "source/toSibling")
  })

  test("finds links an archive cannot hold", async () => {
    // Each of these is one restoration fails on, or one whose target is
    // not in the archive — found before anything is written, and named
    // from the folder that holds what was archived
    const cases: { name: string; target: string }[] = [
      { name: "absolute", target: "/etc/hosts" },
      { name: "outside", target: "../outside.txt" },
      { name: "dangling", target: "missing.txt" },
      { name: "toLink", target: "toFile" },
      { name: "throughLink", target: "toFolder/inner.txt" },
      { name: "backtracking", target: "nested/../file.txt" },
      { name: "toItself", target: "toItself" },
    ]
    for (const { name, target } of cases) {
      const { directory, folder } = await createSource()
      await writeFile(join(directory, "outside.txt"), "outside content")
      await symlink("file.txt", join(folder, "toFile"))
      await symlink("nested", join(folder, "toFolder"))
      await symlink(target, join(folder, name))
      assert.strictEqual(
        await findUnsupportedLink([folder]),
        `source/${name}`,
        `${name} -> ${target}`
      )
      await assert.rejects(assertSupportedLinks([folder]), (error) => {
        assert.ok(error instanceof UnsupportedLinkError)
        assert.strictEqual(error.path, `source/${name}`)
        return true
      })
    }
    // A link archived on its own points to nothing in the archive
    const { folder } = await createSource()
    await symlink("file.txt", join(folder, "toFile"))
    assert.strictEqual(
      await findUnsupportedLink([join(folder, "toFile")]),
      "toFile"
    )
  })

  test("restores the links an archive can hold as they were", async () => {
    // What the rule lets through is what restoration creates without a
    // warning — the two are kept in step here
    const { folder } = await createSource()
    const links: { path: string[]; target: string }[] = [
      { path: ["toFile"], target: "file.txt" },
      { path: ["toFolder"], target: "nested" },
      { path: ["toInner"], target: "nested/inner.txt" },
      { path: ["nested", "toParentFile"], target: "../file.txt" },
      { path: ["nested", "toItsFolder"], target: "." },
    ]
    for (const link of links) {
      await symlink(link.target, join(folder, ...link.path))
    }
    assert.strictEqual(await findUnsupportedLink([folder]), null)
    const archive = (await createTarStream([folder]).toArray()) as Buffer[]
    const outputDir = await mkdtemp(
      join(tmpdir(), "superbacked-test-restored-")
    )
    const { extractor } = await createTarExtractor(outputDir)
    await extractor(
      (async function* () {
        for (const chunk of archive) {
          yield chunk
        }
      })()
    )
    // tar stores a path given in full without its root, so the folder
    // is restored under the whole of its path
    const restored = join(outputDir, folder)
    for (const link of links) {
      assert.strictEqual(
        await readlink(join(restored, ...link.path)),
        link.target
      )
    }
    assert.strictEqual(
      await readFile(join(restored, "nested", "toParentFile"), "utf-8"),
      "file content"
    )
  })

  test("restores a file with two names from any working directory", async () => {
    // tar names the target of a hard link from its working directory —
    // left to the folder the process runs in, a link to a file under
    // that folder names a path restoration never creates
    const { directory, folder } = await createSource()
    await hardLink(
      join(folder, "file.txt"),
      join(folder, "nested", "linked.txt")
    )
    const workingDirectory = process.cwd()
    process.chdir(directory)
    let archive: Buffer[]
    try {
      archive = (await createTarStream([folder]).toArray()) as Buffer[]
    } finally {
      process.chdir(workingDirectory)
    }
    const outputDir = await mkdtemp(
      join(tmpdir(), "superbacked-test-restored-")
    )
    const { extractor } = await createTarExtractor(outputDir)
    await extractor(
      (async function* () {
        for (const chunk of archive) {
          yield chunk
        }
      })()
    )
    const restored = join(outputDir, folder)
    assert.strictEqual(
      await readFile(join(restored, "nested", "linked.txt"), "utf-8"),
      "file content"
    )
    // Still one file under two names, as it was
    assert.strictEqual((await stat(join(restored, "file.txt"))).nlink, 2)
  })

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
