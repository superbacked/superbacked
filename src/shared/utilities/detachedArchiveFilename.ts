// A detached archive’s filename is derived from its master key — 16
// bytes as 32 lowercase hexadecimal characters, followed by the
// `.superbacked` extension (see deriveDetachedArchiveKeys in
// src/utilities/core/detachedArchive.ts and its legacy counterpart). The
// filename is all that distinguishes a detached archive from a
// standalone archive before any key is tried, so the start screen and
// restore-archive reject it instead of asking for a passphrase and
// standalone archives cannot be created with it. The match is strict —
// a renamed detached archive is not recognized
const detachedArchiveFilenamePattern = /^[0-9a-f]{32}\.superbacked$/

/**
 * Check whether filename matches the detached archive filename format
 * @param filename filename, including the `.superbacked` extension
 * @returns `true` when filename matches
 */
export const isDetachedArchiveFilename = (filename: string): boolean => {
  return detachedArchiveFilenamePattern.test(filename)
}
