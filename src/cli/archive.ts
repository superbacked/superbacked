import { existsSync, statSync } from "fs"
import { basename, dirname, resolve } from "path"

import { program as cli } from "commander"

import { CancelledError } from "@/src/cli/utilities/confirmYes"
import { errorText, localeText } from "@/src/cli/utilities/localeText"
import { gatePassphrase } from "@/src/cli/utilities/passphraseGate"
import readPassphrase from "@/src/cli/utilities/readPassphrase"
import { red } from "@/src/cli/utilities/style"
import {
  createStandaloneArchive,
  restoreStandaloneArchive,
} from "@/src/handlers/standaloneArchive"
import { isDetachedArchiveFilename } from "@/src/shared/utilities/detachedArchiveFilename"
import { SlotOption, toSlot } from "@/src/shared/yubikeySlot"
import { findUnsupportedLink } from "@/src/utilities/core/archive"
import { Slot, YubiKeyError } from "@/src/utilities/yubikey/otp"

// Command actions (the CLI surface is declared in index.ts). Both call the
// same handlers — and bundled argon2 binary — as the app, so archives are
// byte-identical to app-created ones and restore by drag and drop. The
// touch notice prints to stderr here, where the app notifies its window.

const parseSlot = (options: {
  slot: SlotOption
  yubikey?: boolean
}): Slot | undefined => {
  return options.yubikey === true ? toSlot(options.slot) : undefined
}

/**
 * Resolve path archive is created at — detached archive filenames are
 * rejected, as the app would mistake the archive for one (see
 * src/shared/utilities/detachedArchiveFilename.ts)
 * @param output archive path, with or without the `.superbacked` extension
 * @returns archive path ending with the `.superbacked` extension
 */
export const resolveArchivePath = (output: string): string => {
  const archivePath = output.endsWith(".superbacked")
    ? output
    : `${output}.superbacked`
  if (isDetachedArchiveFilename(basename(archivePath)) === true) {
    throw new Error(
      localeText("components.createArchiveModal.filenameReserved")
    )
  }
  return archivePath
}

/**
 * Reject detached archive before prompting for a passphrase, as no
 * passphrase restores it — recognized by filename, as on the app’s start
 * screen (see src/shared/utilities/detachedArchiveFilename.ts)
 * @param archivePath path of archive to restore
 */
export const rejectDetachedArchive = (archivePath: string): void => {
  if (isDetachedArchiveFilename(basename(archivePath)) === true) {
    throw new Error(
      localeText("components.fileManager.archiveBoundToBlockOrBlockset")
    )
  }
}

const printTouchNotice = (): void => {
  console.error(localeText("common.touchYubiKey"))
}

// Handler results say what failed in a form each surface words for
// itself — the app from its locale, and so here, from the same strings
// (see src/cli/utilities/localeText.ts), so the two cannot drift.
// YubiKey failures travel as codes, rethrown as YubiKeyError so
// errorText resolves them like directly-thrown ones; an archive from a
// newer version, a failed authentication and an archive that failed
// once its key was proven travel as flags, worded as the start screen
// words them (see restoreArchive in
// src/main/components/FileManager.tsx). Anything else keeps the
// handler’s own message, which names what went wrong
const resultError = (
  result: {
    authenticationFailed?: boolean
    error: string
    unsupportedVersion?: boolean
    verificationFailed?: boolean
    yubikeyErrorCode?: YubiKeyError["code"]
  },
  yubikey = false
): Error => {
  if (result.yubikeyErrorCode !== undefined) {
    return new YubiKeyError(result.yubikeyErrorCode, result.error)
  }
  if (result.unsupportedVersion === true) {
    return new Error(
      localeText("components.fileManager.restoringArchiveRequiresNewerVersion")
    )
  }
  if (result.authenticationFailed === true) {
    return new Error(
      localeText(
        yubikey === true
          ? "components.fileManager.wrongPassphraseYubiKeyOrCorruptedArchive"
          : "components.fileManager.wrongPassphraseOrCorruptedArchive"
      )
    )
  }
  if (result.verificationFailed === true) {
    return new Error(
      localeText("components.fileManager.archiveFailedVerification")
    )
  }
  return new Error(result.error)
}

export const createArchiveAction = async (
  paths: string[],
  options: {
    allowWeakPassphrase?: boolean
    force?: boolean
    output: string
    slot: SlotOption
    yubikey?: boolean
  }
): Promise<void> => {
  try {
    const filePaths = paths.map((path) => resolve(path))
    for (const filePath of filePaths) {
      if (existsSync(filePath) === false) {
        throw new Error(`No such file or directory: ${filePath}`)
      }
    }
    // Refused before anything is asked — an archive holds only links it
    // can restore (see UnsupportedLinkError in
    // src/utilities/core/archive.ts)
    const unsupportedLink = await findUnsupportedLink(filePaths)
    if (unsupportedLink !== null) {
      throw new Error(
        localeText(
          "components.fileManager.linkDoesNotPointToFileOrFolderInArchive",
          { path: unsupportedLink }
        )
      )
    }
    const output = resolve(options.output)
    const destination = dirname(output)
    if (existsSync(destination) === false) {
      throw new Error(`No such directory: ${destination}`)
    }
    if (statSync(destination).isDirectory() === false) {
      throw new Error(`Not a directory: ${destination}`)
    }
    const archivePath = resolveArchivePath(output)
    if (existsSync(archivePath) === true && options.force !== true) {
      throw new Error(`Archive already exists: ${archivePath}`)
    }
    // Confirmation is mandatory when creating — a typo locks the
    // archive forever
    const passphrase = await readPassphrase(true)
    if (passphrase === "") {
      throw new Error(localeText("common.passphraseRequired"))
    }
    // The memorized passphrase stays the knowledge factor even with
    // --yubikey (a leaked slot secret leaves its strength as the only
    // remaining wall — see the derived key security model), so the
    // strength gate and its override apply regardless — priced at the
    // profile the archive will stretch under
    const paranoid = cli.opts().paranoid === true
    await gatePassphrase(passphrase, {
      allowWeak: options.allowWeakPassphrase === true,
      paranoid: paranoid,
      subject: "Passphrase",
    })
    const result = await createStandaloneArchive(
      filePaths,
      archivePath,
      passphrase,
      paranoid,
      parseSlot(options),
      printTouchNotice
    )
    if (result.success === false) {
      throw resultError(result)
    }
    process.stdout.write(`${archivePath}\n`)
    process.exit(0)
  } catch (error) {
    if (error instanceof CancelledError) {
      console.error(error.message)
    } else {
      console.error(
        red(
          errorText(
            error,
            localeText("components.fileManager.couldNotCreateArchive")
          )
        )
      )
    }
    process.exit(1)
  }
}

export const restoreArchiveAction = async (
  archive: string,
  options: { output: string; slot: SlotOption; yubikey?: boolean }
): Promise<void> => {
  try {
    const archivePath = resolve(archive)
    if (existsSync(archivePath) === false) {
      throw new Error(`No such file: ${archivePath}`)
    }
    if (statSync(archivePath).isFile() === false) {
      throw new Error(`Not a file: ${archivePath}`)
    }
    rejectDetachedArchive(archivePath)
    const destination = resolve(options.output)
    if (existsSync(destination) === false) {
      throw new Error(`No such directory: ${destination}`)
    }
    if (statSync(destination).isDirectory() === false) {
      throw new Error(`Not a directory: ${destination}`)
    }
    const passphrase = await readPassphrase(false)
    if (passphrase === "") {
      throw new Error(localeText("common.passphraseRequired"))
    }
    const result = await restoreStandaloneArchive(
      archivePath,
      destination,
      passphrase,
      cli.opts().paranoid === true,
      parseSlot(options),
      printTouchNotice
    )
    if (result.success === false) {
      throw resultError(result, options.yubikey === true)
    }
    process.stdout.write(`${destination}\n`)
    process.exit(0)
  } catch (error) {
    console.error(
      red(
        errorText(
          error,
          localeText("components.fileManager.couldNotRestoreArchive")
        )
      )
    )
    process.exit(1)
  }
}
