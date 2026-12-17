import { lstat, rename } from "fs/promises"

import {
  legacyKdfProfile,
  paranoidKdfProfile,
  standardKdfProfile,
} from "@/src/shared/kdfProfiles"
import {
  beginArchiveFile,
  endArchiveFile,
  removeArchiveFile,
} from "@/src/utilities/archiveFiles"
import { restoreLegacyStandaloneArchive } from "@/src/utilities/core/legacy/standaloneArchive"
import {
  AuthenticationError,
  Manifest,
  RestoredFilePath,
  UnsupportedVersionError,
  computeArchiveKeys,
  createStandaloneArchive as createStandaloneArchiveUtility,
  decodeProbeBlock,
  extractProbeBlock,
  extractSalt,
  restoreStandaloneArchive as restoreStandaloneArchiveUtility,
  schemeVersion,
} from "@/src/utilities/core/standaloneArchive"
import { generateSalt } from "@/src/utilities/crypto/primitives"
import { refineYubiKeyError } from "@/src/utilities/yubikey/management"
import {
  Slot,
  YubiKeyError,
  YubiKeyErrorCode,
} from "@/src/utilities/yubikey/otp"

// Both surfaces pass the memorized passphrase and a slot — hardware access
// lives in computeArchiveKeys. The touch notice is injected per surface:
// the renderer-facing registration broadcasts to windows (see
// src/registerHandlers.ts) and the command-line interface prints to stderr
// (see src/cli/archive.ts)

export type CreateStandaloneArchiveResult =
  | {
      error: string
      success: false
      // Present when the failure belongs to the YubiKey step — the code
      // routes error display (see src/shared/utilities/yubikeyErrorMessage.ts)
      yubikeyErrorCode?: YubiKeyErrorCode
    }
  | {
      manifest: Manifest
      success: true
    }

/**
 * Create standalone archive
 * @param filePaths array of absolute file paths to encrypt
 * @param archivePath path where standalone archive will be written
 * @param passphrase memorized passphrase
 * @param paranoid stretch at the paranoid profile (Paranoid mode —
 * restoring requires the mode enabled)
 * @param slot optional YubiKey challenge-response slot (see
 * computeArchiveKeys in src/utilities/core/standaloneArchive.ts)
 * @param onTouchRequired invoked while the YubiKey awaits touch
 * @param signal stops the write when aborted, which fails like any
 * other error and leaves nothing behind
 * @returns result with manifest or error
 */
export async function createStandaloneArchive(
  filePaths: string[],
  archivePath: string,
  passphrase: string,
  paranoid: boolean,
  slot?: Slot,
  onTouchRequired?: () => void,
  signal?: AbortSignal
): Promise<CreateStandaloneArchiveResult> {
  // Write to a temporary path and rename into place on success so a failed
  // creation (disk full, unreadable input file) never destroys an existing
  // archive at archivePath. A temporary file left behind by a run that
  // was killed is written over by the next, and a failed or stopped
  // creation removes its own — once it has claimed the path, so never
  // the file another run is writing (see src/utilities/archiveFiles.ts)
  const temporaryPath = `${archivePath}.tmp`
  let writing = false
  try {
    // A folder or a link standing at the archive’s path cannot be
    // replaced by it — refused here, before the passphrase is stretched
    // and the archive written, rather than when it is put in place
    const existing = await lstat(archivePath).catch(() => null)
    if (existing !== null && existing.isFile() === false) {
      throw new Error("Archive path is taken by something that is not a file")
    }
    const salt = generateSalt()
    const keys = await computeArchiveKeys(
      passphrase,
      salt,
      paranoid === true ? paranoidKdfProfile : standardKdfProfile,
      slot === undefined ? undefined : { onTouchRequired, slot }
    )
    // The stretch and the touch cannot be stopped, so a stop that came
    // in during them takes effect here, before anything is written
    signal?.throwIfAborted()
    beginArchiveFile(temporaryPath)
    writing = true
    const manifest = await createStandaloneArchiveUtility(
      filePaths,
      temporaryPath,
      salt,
      keys,
      signal
    )
    // A stop that came in as the write ended is a stop all the same —
    // nothing is put in place for whoever no longer expects it
    signal?.throwIfAborted()
    await rename(temporaryPath, archivePath)
    return {
      manifest,
      success: true,
    }
  } catch (caughtError) {
    const error = await refineYubiKeyError(caughtError)
    if (writing === true) {
      await removeArchiveFile(temporaryPath)
    }
    return {
      error:
        error instanceof Error ? error.message : "Could not create archive",
      success: false,
      yubikeyErrorCode: error instanceof YubiKeyError ? error.code : undefined,
    }
  } finally {
    if (writing === true) {
      endArchiveFile(temporaryPath)
    }
  }
}

/**
 * Tell whether a standalone archive exists at a path — creation writes
 * over one that does, so the app asks first (the command line refuses
 * unless forced, see src/cli/archive.ts). Answers for archive
 * paths only, so the renderer learns nothing about any other path, and
 * for files only — what else stands at the path cannot be replaced, and
 * creation refuses it before doing any work
 * @param archivePath path where standalone archive would be written
 * @returns `true` when an archive is at the path
 */
export const standaloneArchiveExists = async (
  archivePath: string
): Promise<boolean> => {
  if (archivePath.endsWith(".superbacked") === false) {
    return false
  }
  return lstat(archivePath).then(
    (stats) => stats.isFile(),
    () => false
  )
}

// The archive itself failed once the probe had proven the key, as
// opposed to reading or writing it (see verificationFailed below)
class VerificationError extends Error {}

export type RestoreStandaloneArchiveResult =
  | {
      authenticationFailed: boolean
      error: string
      success: false
      // Present when the probe revealed a version this build does not
      // implement — the passphrase is correct, so the error must never
      // read as a wrong passphrase
      unsupportedVersion?: boolean
      // Present when the archive failed after the probe had proven the
      // key — the passphrase is correct here too, and what was
      // extracted before the failure stays, as for detached archives
      // (see restoreDetachedArchive in src/handlers/detachedArchive.ts
      // and the restoration section of
      // docs/technical-documentation/standalone-archive.md)
      verificationFailed?: boolean
      // Present when the failure belongs to the YubiKey step — the code
      // routes error display (see src/shared/utilities/yubikeyErrorMessage.ts)
      yubikeyErrorCode?: YubiKeyErrorCode
    }
  | { files: RestoredFilePath[]; success: true }

/**
 * Restore standalone archive
 * @param filePath path to encrypted archive
 * @param outputDir directory where files will be extracted
 * @param passphrase memorized passphrase
 * @param slot optional YubiKey challenge-response slot (see
 * computeArchiveKeys in src/utilities/core/standaloneArchive.ts)
 * @param onTouchRequired invoked while the YubiKey awaits touch
 * @param signal stops the extraction when aborted, which fails like any
 * other error — what was extracted stays
 * @returns result with extracted file paths or error
 */
export async function restoreStandaloneArchive(
  filePath: string,
  outputDir: string,
  passphrase: string,
  paranoid: boolean,
  slot?: Slot,
  onTouchRequired?: () => void,
  signal?: AbortSignal
): Promise<RestoreStandaloneArchiveResult> {
  try {
    const salt = await extractSalt(filePath)
    const probeBlock = await extractProbeBlock(filePath)
    const yubikey = slot === undefined ? undefined : { onTouchRequired, slot }
    // Profile trial, newest first — each trial is one stretch (and, with
    // YubiKey, one touch) expanded into both keys. A probe match names
    // the version; matching none means the headerless v1 format, whose
    // key is the legacy trial’s, already in hand. The paranoid row is
    // trialed only when the mode is on — a deliberate contract keeping
    // wrong passphrases fast for everyone else, at the cost of paranoid
    // artifacts reporting a wrong passphrase until the mode is enabled
    const profiles = [standardKdfProfile, legacyKdfProfile]
    if (paranoid === true) {
      profiles.push(paranoidKdfProfile)
    }
    let files: null | RestoredFilePath[] = null
    let legacyKey: null | Buffer = null
    for (const profile of profiles) {
      // A trial cannot be stopped once started, but no further one is
      signal?.throwIfAborted()
      const keys = await computeArchiveKeys(passphrase, salt, profile, yubikey)
      if (profile === legacyKdfProfile) {
        legacyKey = keys.key
      }
      const version = decodeProbeBlock(keys.probeKey, probeBlock)
      if (version === null) {
        continue
      }
      if (version !== schemeVersion) {
        throw new UnsupportedVersionError(
          "Restoring archive requires a newer version of Superbacked"
        )
      }
      try {
        files = await restoreStandaloneArchiveUtility(
          filePath,
          outputDir,
          keys.key,
          signal
        )
      } catch (error) {
        // The probe matched, so the passphrase is not what failed —
        // the utility, given a key alone, cannot tell and says it may
        // be. A stopped run and a failure of the file system (which
        // carries a syscall) are neither, and anything else is the
        // archive: the tar parser or the cipher refusing what it holds
        if (
          (signal !== undefined && signal.aborted === true) ||
          (error instanceof Error && "syscall" in error)
        ) {
          throw error
        }
        throw new VerificationError(
          error instanceof AuthenticationError
            ? "Archive failed verification"
            : error instanceof Error
              ? error.message
              : "Could not restore archive"
        )
      }
      break
    }
    if (files === null && legacyKey !== null) {
      files = await restoreLegacyStandaloneArchive(
        filePath,
        outputDir,
        legacyKey,
        signal
      )
    }
    if (files === null) {
      throw new AuthenticationError("Wrong passphrase or corrupted archive")
    }
    return {
      files,
      success: true,
    }
  } catch (caughtError) {
    const error = await refineYubiKeyError(caughtError)
    return {
      authenticationFailed: error instanceof AuthenticationError,
      error:
        error instanceof Error ? error.message : "Could not restore archive",
      success: false,
      unsupportedVersion:
        error instanceof UnsupportedVersionError ? true : undefined,
      verificationFailed: error instanceof VerificationError ? true : undefined,
      yubikeyErrorCode: error instanceof YubiKeyError ? error.code : undefined,
    }
  }
}
