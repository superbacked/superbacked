// eslint-disable-next-line no-restricted-imports -- the one module allowed to remove files (see eslint.config.ts)
import { lstat, unlink } from "fs/promises"
import { basename, resolve } from "path"

// The only place the app’s own code removes a file from the user’s
// disk, so a bug elsewhere cannot turn a wrong path into a lost file:
// whatever path it is handed, only an archive or an archive’s temporary
// file is ever removed. Every other module is kept from importing a
// function that removes (see eslint.config.ts).
//
// Three checks stand between a path and its removal, each enough on its
// own to refuse:
//
// - the path names an archive or an archive’s temporary file, never
//   anything else
// - what is at the path is a regular file — never a directory, never a
//   link that could lead elsewhere
// - one file is removed, never a tree (no function that recurses is
//   imported)
//
// What this does not govern: restoration extracts into the folder the
// user chose, where an extracted file replaces one of the same name
// (see createTarExtractor in src/utilities/core/archive.ts), a finished
// standalone archive is renamed over one of the same name and a
// temporary file left by a run that was killed is written over by the
// next (see src/handlers/standaloneArchive.ts).

// Archives, and the temporary files they are written under before being
// renamed into place (see src/handlers/standaloneArchive.ts)
const archiveFileName = /\.superbacked(\.tmp)?$/

// Paths being written — two runs writing one file would leave it made of
// both, so the second is refused while the first is under way (two
// windows creating an archive of the same name in the same folder)
const writing = new Set<string>()

/**
 * Claim an archive’s path for writing, until endArchiveFile — fails
 * when the path does not name an archive or is being written already
 * @param path path of an archive or of its temporary file
 */
export const beginArchiveFile = (path: string): void => {
  const resolvedPath = resolve(path)
  if (archiveFileName.test(basename(resolvedPath)) === false) {
    throw new Error("Not an archive path")
  }
  if (writing.has(resolvedPath) === true) {
    throw new Error("Archive is already being created")
  }
  writing.add(resolvedPath)
}

/**
 * Release a path claimed with beginArchiveFile
 * @param path path given to beginArchiveFile
 */
export const endArchiveFile = (path: string): void => {
  writing.delete(resolve(path))
}

/**
 * Remove an archive or an archive’s temporary file — anything else is
 * left alone. Never throws, as it is called while another failure is
 * being reported
 * @param path path of the file to remove
 * @returns `true` when the file was removed
 */
export const removeArchiveFile = async (path: string): Promise<boolean> => {
  const resolvedPath = resolve(path)
  if (archiveFileName.test(basename(resolvedPath)) === false) {
    return false
  }
  try {
    const stats = await lstat(resolvedPath)
    if (stats.isFile() === false) {
      return false
    }
    await unlink(resolvedPath)
    return true
  } catch {
    return false
  }
}
