import { lstat } from "fs/promises"
import { join } from "path"

import {
  beginArchiveFile,
  endArchiveFile,
  removeArchiveFile,
} from "@/src/utilities/archiveFiles"
import { decodeBlockContent } from "@/src/utilities/core/block"
import {
  Manifest,
  RestoredFilePath,
  UnsupportedVersionError,
  createDetachedArchive as createDetachedArchiveUtility,
  deriveDetachedArchiveKeys,
  deriveProbeKey,
  extractProbeBlock,
  restoreDetachedArchive as restoreDetachedArchiveUtility,
  schemeVersion,
} from "@/src/utilities/core/detachedArchive"
import {
  deriveLegacyDetachedArchiveKeys,
  restoreLegacyDetachedArchive,
} from "@/src/utilities/core/legacy/detachedArchive"
import { decodeProbeBlock } from "@/src/utilities/crypto/schemeHeader"

// The consumer of both detached archive schemes: restoration probes for
// the current scheme and falls back to the legacy scheme only when no
// probe matches — the fallback is bounded here, so neither scheme module
// references the other and no era ever crosses to the renderer.

// Everything the renderer needs to prompt for and restore the detached
// archive paired with a restored block — held opaquely and handed back
// verbatim (see describeDetachedArchive and src/handlers/restore.ts)
export interface DetachedArchive {
  blockContent: string
  filename: string
}

// Block content pairing a secret with a detached archive carries the
// master key alongside the secret (see decodeBlockContent in
// src/utilities/core/block.ts)
const extractMasterKey = (blockContent: string): null | Buffer => {
  const { masterKey } = decodeBlockContent(blockContent)
  return masterKey === null ? null : Buffer.from(masterKey, "base64")
}

/**
 * Describe the detached archive paired with a block, when one exists —
 * the filename locates the archive on disk before restoration can probe
 * it, so it is the one property named by the block’s era rather than
 * detected
 * @param blockContent decrypted block content
 * @param legacy block restored through the legacy payload path (see
 * src/handlers/restore.ts)
 * @returns block content and archive filename, or `null` when the block
 * carries no master key
 */
export const describeDetachedArchive = (
  blockContent: string,
  legacy: boolean
): null | DetachedArchive => {
  const masterKey = extractMasterKey(blockContent)
  if (masterKey === null) {
    return null
  }
  const keys =
    legacy === true
      ? deriveLegacyDetachedArchiveKeys(masterKey)
      : deriveDetachedArchiveKeys(masterKey)
  return {
    blockContent: blockContent,
    filename: keys.filename,
  }
}

export type CreateDetachedArchiveResult =
  | { error: string; success: false }
  | {
      manifest: Manifest
      success: true
    }

// Write one detached archive — an archive already at the path is never
// written over (the name comes from the master key, so one that is
// there is this very archive), and a failed or stopped write removes
// its file before it throws (see src/utilities/archiveFiles.ts)
const writeDetachedArchive = async (
  filePaths: string[],
  archivePath: string,
  blockContent: string,
  signal?: AbortSignal
): Promise<Manifest> => {
  const masterKey = extractMasterKey(blockContent)
  if (masterKey === null) {
    throw new Error("Master key not found")
  }
  const keys = deriveDetachedArchiveKeys(masterKey)
  signal?.throwIfAborted()
  const exists = await lstat(archivePath).then(
    () => true,
    () => false
  )
  if (exists === true) {
    throw new Error("Archive already exists")
  }
  beginArchiveFile(archivePath)
  try {
    return await createDetachedArchiveUtility(
      filePaths,
      archivePath,
      keys.encryptionKey,
      keys.hmacKey,
      Buffer.from(blockContent, "utf-8"),
      signal
    )
  } catch (error) {
    await removeArchiveFile(archivePath)
    throw error
  } finally {
    endArchiveFile(archivePath)
  }
}

/**
 * Create detached archive
 * @param filePaths array of absolute file paths to encrypt
 * @param archivePath path where detached archive will be written —
 * creation fails when a file already exists there
 * @param blockContent block content string carrying the master key
 * @param signal stops the write when aborted, which fails like any
 * other error
 * @returns result with manifest or error
 */
export async function createDetachedArchive(
  filePaths: string[],
  archivePath: string,
  blockContent: string,
  signal?: AbortSignal
): Promise<CreateDetachedArchiveResult> {
  try {
    const manifest = await writeDetachedArchive(
      filePaths,
      archivePath,
      blockContent,
      signal
    )
    return {
      manifest,
      success: true,
    }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Could not create archive",
      success: false,
    }
  }
}

// What one detached archive is created from — the handler names the
// file itself, from the master key the block content carries
export interface DetachedArchiveSource {
  blockContent: string
  filePaths: string[]
}

export type CreateDetachedArchivesResult =
  { error: string; success: false } | { success: true }

/**
 * Create the detached archives of a block or blockset, all or nothing —
 * an archive is restorable only with the block it is paired with, and
 * the blocks are shown only once every archive is written, so a run
 * that fails or is stopped leaves none behind
 * @param archives block content and absolute file paths of each archive
 * @param outputDir directory where detached archives will be written
 * @param signal stops the run when aborted
 * @returns result, with error of the archive that failed
 */
export async function createDetachedArchives(
  archives: DetachedArchiveSource[],
  outputDir: string,
  signal?: AbortSignal
): Promise<CreateDetachedArchivesResult> {
  // The archives this run wrote — one that was there before it is not
  // among them, so it is never removed
  const archivePaths: string[] = []
  try {
    for (const archive of archives) {
      const described = describeDetachedArchive(archive.blockContent, false)
      if (described === null) {
        throw new Error("Master key not found")
      }
      const archivePath = join(outputDir, `${described.filename}.superbacked`)
      await writeDetachedArchive(
        archive.filePaths,
        archivePath,
        archive.blockContent,
        signal
      )
      archivePaths.push(archivePath)
    }
    // A run stopped as its last archive finished is stopped all the
    // same — whoever stopped it no longer expects the archives
    signal?.throwIfAborted()
    return { success: true }
  } catch (error) {
    // The archive that failed has removed its own file — the ones
    // written before it go too
    await Promise.all(
      archivePaths.map((archivePath) => removeArchiveFile(archivePath))
    )
    return {
      error:
        error instanceof Error ? error.message : "Could not create archive",
      success: false,
    }
  }
}

// The archive itself failed, as opposed to reading or writing it (see
// verificationFailed below)
class VerificationError extends Error {}

export type RestoreDetachedArchiveResult =
  | {
      error: string
      success: false
      // Present when the probe revealed a version this build does not
      // implement — the keys are correct, so the error must never read
      // as corruption
      unsupportedVersion?: boolean
      // Present when the archive itself is what failed — damaged,
      // tampered with or bound to other block content — rather than
      // reading it or writing what it holds. Verification comes after
      // extraction, so whatever was restored by then — nothing, for an
      // archive too damaged to start on — is not to be trusted (see the
      // restoration sections of
      // docs/technical-documentation/detached-archive.md)
      verificationFailed?: boolean
    }
  | { files: RestoredFilePath[]; success: true }

/**
 * Restore detached archive
 * @param filePath path to encrypted archive
 * @param outputDir directory where files will be extracted
 * @param blockContent decrypted block content carrying the master key
 * @param signal stops the extraction when aborted, which fails like any
 * other error — what was extracted stays
 * @returns result with extracted file paths or error
 */
export async function restoreDetachedArchive(
  filePath: string,
  outputDir: string,
  blockContent: string,
  signal?: AbortSignal
): Promise<RestoreDetachedArchiveResult> {
  try {
    const masterKey = extractMasterKey(blockContent)
    if (masterKey === null) {
      throw new Error("Master key not found")
    }
    const blockContentBuffer = Buffer.from(blockContent, "utf-8")
    // Probe for the current scheme — the keys are already in hand, so
    // the trial is free. A revealed version restores at it (or reports
    // an unsupported one); no probe match means the archive predates
    // probes and restoration falls back to the legacy scheme
    const keys = deriveDetachedArchiveKeys(masterKey)
    const version = decodeProbeBlock(
      deriveProbeKey(keys.encryptionKey),
      await extractProbeBlock(filePath)
    )
    if (version !== null && version !== schemeVersion) {
      throw new UnsupportedVersionError(
        "Restoring detached archive requires a newer version of Superbacked"
      )
    }
    let files: RestoredFilePath[]
    try {
      if (version === schemeVersion) {
        files = await restoreDetachedArchiveUtility(
          filePath,
          outputDir,
          keys.encryptionKey,
          keys.hmacKey,
          blockContentBuffer,
          signal
        )
      } else {
        const legacyKeys = deriveLegacyDetachedArchiveKeys(masterKey)
        files = await restoreLegacyDetachedArchive(
          filePath,
          outputDir,
          legacyKeys.encryptionKey,
          legacyKeys.hmacKey,
          blockContentBuffer,
          signal
        )
      }
    } catch (error) {
      // What stopped the restoration tells an archive that failed from
      // one that could not be read or written, as it does for standalone
      // archives (see restoreStandaloneArchive in
      // src/utilities/core/standaloneArchive.ts): a stopped run and an
      // unsupported version are neither, a failure of the file system
      // carries a syscall, and anything else is the archive — the tar
      // parser or the cipher refusing what it was given, or the HMAC
      // not matching
      if (
        (signal !== undefined && signal.aborted === true) ||
        error instanceof UnsupportedVersionError ||
        (error instanceof Error && "syscall" in error)
      ) {
        throw error
      }
      throw new VerificationError(
        error instanceof Error ? error.message : "Could not restore archive"
      )
    }
    return {
      files,
      success: true,
    }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Could not restore archive",
      success: false,
      unsupportedVersion:
        error instanceof UnsupportedVersionError ? true : undefined,
      verificationFailed: error instanceof VerificationError ? true : undefined,
    }
  }
}
