import { findUnsupportedLink as findUnsupportedLinkUtility } from "@/src/utilities/core/archive"
import { deriveDetachedArchiveKeys } from "@/src/utilities/core/detachedArchive"
import { generateEncryptionKey } from "@/src/utilities/crypto/primitives"

/**
 * Generate master key
 * @returns base64-encoded 256-bit encryption key
 */
export const generateMasterKey = (): string => {
  const encryptionKey = generateEncryptionKey()
  return encryptionKey.toString("base64")
}

/**
 * Derive the detached archive filename from a master key — the one piece
 * of the key chain the renderer needs, to name the archive at creation:
 * the keys themselves never leave the handlers (see
 * src/handlers/detachedArchive.ts)
 * @param masterKey base64-encoded 256-bit master key
 * @returns hex archive filename
 */
export const deriveDetachedArchiveFilename = (masterKey: string): string => {
  return deriveDetachedArchiveKeys(Buffer.from(masterKey, "base64")).filename
}

/**
 * Find a symbolic link an archive of the paths cannot hold — asked as
 * files are dropped or chosen, so they are refused then rather than
 * when the archive is created, which checks again (see
 * UnsupportedLinkError in src/utilities/core/archive.ts). Paths that
 * cannot be read are left for creation to report
 * @param filePaths array of file paths to archive
 * @returns the link, named from the folder that holds the path it was
 * found under, or `null` when there is none
 */
export const findUnsupportedLink = async (
  filePaths: string[]
): Promise<null | string> => {
  return findUnsupportedLinkUtility(filePaths).catch(() => {
    return null
  })
}
