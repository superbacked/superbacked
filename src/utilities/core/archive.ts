import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "crypto"
import { lstat, mkdir, readdir, readlink, realpath, stat } from "fs/promises"
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "path"
import { Readable, Transform } from "stream"
import { ReadableStream } from "stream/web"

import { ReadEntry, create, extract } from "tar"

export type Manifest = {
  name: string
  size: number
}[]

export type RestoredFilePath = string

/**
 * Generate random initialization vector for AES-GCM
 * @returns 12-byte initialization vector
 */
export const generateIv = (): Buffer => {
  return randomBytes(12)
}

// An archive is self-contained, and holds only what restores: a
// symbolic link is archived when it points straight at a file or folder
// that is in the archive too, and refused otherwise — before anything
// is written, while what it stands among is still there to put right.
//
// tar stores a link as its target and nothing of what the target holds,
// and restoration (see createTarExtractor) fails on the links it will
// not create as they are: one to an absolute path, one that leaves the
// folder restored to, one written with `..` after a name and one that
// points at or through another link. A link that passes here is none of
// those, and what it points to is restored beside it. Archives created
// before this rule can hold such links, and fail to restore
export class UnsupportedLinkError extends Error {
  // The link, named from the folder that holds what was archived
  path: string
  constructor(path: string) {
    // Worded as the app and the command line word it when they refuse
    // the link first (see linkDoesNotPointToFileOrFolderInArchive in
    // src/locales/en.json)
    super(`Link ${path} does not point directly to file or folder in archive`)
    this.name = "UnsupportedLinkError"
    this.path = path
  }
}

/**
 * Find a symbolic link an archive of the paths cannot hold (see
 * UnsupportedLinkError)
 * @param filePaths array of file paths to archive
 * @returns the first such link found, named from the folder that holds
 * the path it was found under, or `null` when there is none
 */
export const findUnsupportedLink = async (
  filePaths: string[]
): Promise<null | string> => {
  // Where each path is once the links leading to it are followed — but
  // not the path itself, which is archived as what it is. Everything
  // found under one is then where it really is, as no link is followed
  // on the way down
  const roots: string[] = []
  for (const filePath of filePaths) {
    const absolutePath = resolve(filePath)
    roots.push(
      join(await realpath(dirname(absolutePath)), basename(absolutePath))
    )
  }
  const isArchived = (path: string): boolean => {
    return roots.some((root) => {
      return path === root || path.startsWith(`${root}${sep}`)
    })
  }
  const pending = roots.map((root) => {
    return { path: root, root: root }
  })
  for (;;) {
    const next = pending.pop()
    if (next === undefined) {
      return null
    }
    const stats = await lstat(next.path)
    if (stats.isDirectory() === true) {
      for (const name of await readdir(next.path)) {
        pending.push({ path: join(next.path, name), root: next.root })
      }
      continue
    }
    if (stats.isSymbolicLink() === false) {
      continue
    }
    const target = await readlink(next.path)
    const parts = target.split("/")
    const firstName = parts.findIndex((part) => {
      return part !== ".." && part !== "." && part !== ""
    })
    // What the target comes to, read as written — the folder the link
    // is in is where it really is, so the two differ only when the
    // target is a link or goes through one
    const resolvedTarget = resolve(dirname(next.path), target)
    const realTarget = await realpath(resolvedTarget).catch(() => {
      // Nothing there, or links that lead back to themselves
      return null
    })
    if (
      isAbsolute(target) === true ||
      (firstName !== -1 && parts.includes("..", firstName) === true) ||
      realTarget !== resolvedTarget ||
      isArchived(realTarget) === false
    ) {
      return relative(dirname(next.root), next.path)
    }
  }
}

/**
 * Refuse paths holding a symbolic link an archive cannot hold (see
 * UnsupportedLinkError)
 * @param filePaths array of file paths to archive
 */
export const assertSupportedLinks = async (
  filePaths: string[]
): Promise<void> => {
  const link = await findUnsupportedLink(filePaths)
  if (link !== null) {
    throw new UnsupportedLinkError(link)
  }
}

/**
 * Create manifest from file paths
 * @param filePaths array of file paths
 * @returns manifest containing file names and sizes
 */
export const createManifest = async (
  filePaths: string[]
): Promise<Manifest> => {
  const manifest: Manifest = []
  for (const filePath of filePaths) {
    const fileName = basename(filePath)
    const stats = await stat(filePath)
    manifest.push({ name: fileName, size: stats.size })
  }
  return manifest
}

/**
 * Create AES-256-GCM cipher stream
 * @param key 32-byte encryption key
 * @param iv 12-byte initialization vector
 * @returns cipher stream
 */
export const createEncryptionStream = (key: Buffer, iv: Buffer) => {
  return createCipheriv("aes-256-gcm", key, iv)
}

/**
 * Create AES-256-GCM decipher stream
 * @param key 32-byte decryption key
 * @param iv 12-byte initialization vector
 * @param authTag 16-byte authentication tag
 * @returns decipher stream
 */
export const createDecryptionStream = (
  key: Buffer,
  iv: Buffer,
  authTag: Buffer
) => {
  const decipher = createDecipheriv("aes-256-gcm", key, iv)
  decipher.setAuthTag(authTag)
  return decipher
}

/**
 * Create HMAC transform stream with initial data
 * @param hmacKey 32-byte HMAC key
 * @param initialData array of buffers to provide to HMAC before handling stream
 * @returns transform stream and finalize function
 */
export const createHmacStream = (hmacKey: Buffer, initialData: Buffer[]) => {
  const hmac = createHmac("sha256", hmacKey)

  // Update HMAC with initial data
  for (const chunk of initialData) {
    hmac.update(chunk)
  }

  // Create transform stream that updates HMAC with pipeline chunk
  const transform = new Transform({
    transform(chunk, _encoding, callback) {
      hmac.update(chunk)
      callback(null, chunk)
    },
  })

  return {
    transform,
    finalize: (finalChunks: Buffer[] = []) => {
      for (const chunk of finalChunks) {
        hmac.update(chunk)
      }
      return hmac.digest()
    },
  }
}

/**
 * Create tar stream from file paths
 * @param filePaths array of file paths to archive
 * @returns tar stream
 */
export const createTarStream = (filePaths: string[]) => {
  // tar returns a web stream, typed by the DOM library rather than by
  // Node.js (whose web streams are the ones Readable.fromWeb accepts) —
  // same object at runtime, hence the assertion
  return Readable.fromWeb(
    create(
      {
        // tar stores a second name of a file (a hard link) as a link to
        // the first, named from this folder, while a path given in full
        // is stored without its root — from the root, the two agree and
        // the link restores. From the folder the process runs in, the
        // default, a link to a file under that folder names a path
        // restoration never creates, and fails there. Paths are given
        // in full, so nothing else depends on this folder
        cwd: "/",
        // A path that vanished or changed while it was being read is
        // only a warning to tar, which leaves the entry out of an
        // archive that still completes — the stream fails instead, as
        // an archive must hold every file it was asked to. Other
        // warnings stay warnings: the root stripped from an absolute
        // path, and file types tar never archives (sockets, devices)
        onwarn: (code, message, data) => {
          if (code === "TAR_ENTRY_ERROR") {
            throw data instanceof Error
              ? data
              : new Error(`${code}: ${message}`)
          }
        },
        portable: true,
      },
      filePaths
    ) as ReadableStream<Uint8Array>
  )
}

// tar writes each file in place, under its own name, replacing what the
// folder holds by that name — so a restoration that fails or is stopped
// leaves the file it was writing cut short, with nothing to tell it
// from a whole one, and whatever it replaced is gone. Accepted as an
// edge case rather than worked around (extracting elsewhere and moving
// into place): a failed or stopped restore is reported as one, and its
// output is to be deleted (see the restoration sections of
// docs/technical-documentation/detached-archive.md and
// standalone-archive.md)
/**
 * Create tar extractor, the last stage of a restore pipeline
 * @param outputDir directory to extract files to
 * @returns extractor and function to get extracted file paths
 */
export const createTarExtractor = async (outputDir: string) => {
  await mkdir(outputDir, { recursive: true })

  const extractedFiles: RestoredFilePath[] = []

  // tar reads the archive from an input it pulls chunks from, rather
  // than being a stream written to — the extractor is therefore a
  // function, which a pipeline accepts as its last stage and hands the
  // output of the stage before it
  const extractor = async (source: AsyncIterable<Uint8Array>) => {
    const iterator = source[Symbol.asyncIterator]()
    let done = false
    const next = async (): Promise<IteratorResult<Uint8Array, undefined>> => {
      const result = await iterator.next()
      if (result.done === true) {
        done = true
        return { done: true, value: undefined }
      }
      return result
    }
    await extract({
      cwd: outputDir,
      // tar stops reading at the end-of-archive marker and releases its
      // input, which would destroy the stages before this one while
      // they still hold the padding that follows the marker. This input
      // has no release (an iterator’s return is optional), so those
      // stages stay intact
      input: {
        [Symbol.asyncIterator]: () => {
          return { next: next }
        },
      },
      onEntry: (entry: ReadEntry) => {
        extractedFiles.push(entry.path)
      },
      strict: true,
    })
    // What tar left unread is pulled through, so every byte passes the
    // stages before this one (HMAC, decipher) and the decipher reaches
    // its authentication tag check
    while (done === false) {
      await next()
    }
  }

  return {
    extractor: extractor,
    getExtractedFiles: () => extractedFiles,
  }
}
