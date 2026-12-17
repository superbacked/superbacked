import { LegacyPayload, Payload } from "@/src/handlers/create"
import {
  DetachedArchive,
  describeDetachedArchive,
} from "@/src/handlers/detachedArchive"
import {
  paranoidKdfProfile,
  standardKdfProfile,
} from "@/src/shared/kdfProfiles"
import {
  decodeBlockContent,
  decryptBlock,
  decryptBlocksetBlockWithNoPassphrase,
} from "@/src/utilities/core/block"
import {
  blocksetSharesBelongTogether,
  combineBlocksetShares,
  decodeBlocksetShare,
} from "@/src/utilities/core/blockset"
import { decryptLegacyBlock } from "@/src/utilities/core/legacy/block"
import { classifyPrefixedShare } from "@/src/utilities/core/legacy/blockset"
import { UnsupportedVersionError } from "@/src/utilities/crypto/schemeHeader"
import { getSenderWebContents } from "@/src/utilities/ipc/handleContext"
import { refineYubiKeyError } from "@/src/utilities/yubikey/management"
import notifyYubiKeyTouchRequired from "@/src/utilities/yubikey/notifyTouchRequired"
import {
  Slot,
  YubiKeyError,
  YubiKeyErrorCode,
} from "@/src/utilities/yubikey/otp"

// Restoring blocks and blocksets for a window. The main process holds
// one thing per window — the blockset restore in progress — and answers
// each call about a block with one outcome. Every call carries the
// block it is about, so nothing else is held between calls. The
// renderer shows the outcome and asks the user what an outcome leaves
// to them

// What decrypts a block that takes a passphrase
type Credentials = {
  passphrase: string
  slot: undefined | Slot
}

// One message decrypted from a block — a block holds one message per
// secret, and credentials decrypt the message of one secret
type DecryptedMessage = {
  // What decrypted the message — `null` for the share of a blockset
  // with no passphrase
  credentials: null | Credentials
  legacy: boolean
  plaintext: Buffer
  // The share the message is, when the block is part of a blockset
  share: null | Buffer
}

// The blockset restore in progress — the shares collected from the
// blocks of one blockset, for one of its secrets
type BlocksetRestore = {
  // What decrypted the shares, which is tried on the next block —
  // `null` for a blockset with no passphrase
  credentials: null | Credentials
  shares: Buffer[]
}

export type RestoreSession = {
  blocksetRestore: null | BlocksetRestore
}

export const createRestoreSession = (): RestoreSession => {
  return { blocksetRestore: null }
}

// One session per sender, so concurrent restores in separate windows
// cannot mix shares from different blocksets
const sessionsBySender = new Map<number, RestoreSession>()

// Give a sender a new session. What the previous session holds is
// dropped at once. A call that is still running keeps the previous
// session until it returns, and anything it writes there is dropped
// with it, as nothing else refers to that session
const replaceSession = (senderId: number) => {
  const previous = sessionsBySender.get(senderId)
  if (previous !== undefined) {
    previous.blocksetRestore = null
  }
  sessionsBySender.set(senderId, createRestoreSession())
}

const getSession = (): RestoreSession => {
  const sender = getSenderWebContents()
  // Outside a window, each call gets a session of its own unless one is
  // passed to it
  if (sender === null) {
    return createRestoreSession()
  }
  let session = sessionsBySender.get(sender.id)
  if (session === undefined) {
    session = createRestoreSession()
    sessionsBySender.set(sender.id, session)
    // Free share material when the window goes away — an abandoned
    // restore must not leak into a future one (sender.id is captured
    // before destruction because destroyed objects throw on property
    // access)
    const senderId = sender.id
    sender.once("destroyed", () => {
      sessionsBySender.delete(senderId)
    })
    // Nor into a page that loads again or whose renderer is gone, as
    // neither runs the view’s own reset (the same events clear the
    // window’s other state, see src/windows.ts)
    sender.on("did-start-navigation", (details) => {
      if (details.isMainFrame === true && details.isSameDocument === false) {
        replaceSession(senderId)
      }
    })
    sender.on("render-process-gone", () => {
      replaceSession(senderId)
    })
  }
  return session
}

const duplicateShamirShare = (
  shamirShares: Buffer[],
  additionalShamirShare: Buffer
) => {
  for (const shamirShare of shamirShares) {
    if (Buffer.compare(shamirShare, additionalShamirShare) === 0) {
      return true
    }
  }
  return false
}

// Whether a message is a share of the blockset restore in progress — a
// share decrypted the way the collected shares were (using a passphrase
// or with none) that carries the same encrypted secret (see
// blocksetSharesBelongTogether in src/utilities/core/blockset.ts). A
// share of another secret of the same blockset carries another
// encrypted secret, so it is not: one restore restores one secret
const isPartOfBlockset = (
  blocksetRestore: BlocksetRestore,
  message: DecryptedMessage
): boolean => {
  const [firstShare] = blocksetRestore.shares
  return (
    firstShare !== undefined &&
    message.share !== null &&
    (blocksetRestore.credentials === null) === (message.credentials === null) &&
    blocksetSharesBelongTogether(firstShare, message.share) === true
  )
}

// How a call ended — one outcome, which tells the renderer what to show
// or ask next
export type RestoreResult =
  | {
      // The block could not be unlocked, or the blockset not combined
      error: string
      outcome: "failed"
      // Present when the message declared a version this build does not
      // implement — the passphrase is correct, so the error must never
      // read as a wrong passphrase
      unsupportedVersion?: boolean
      // Present when the failure belongs to the YubiKey step — the code
      // routes error display (see src/shared/utilities/yubikeyErrorMessage.ts)
      yubikeyErrorCode?: YubiKeyErrorCode
    }
  | {
      // The block is part of a blockset and its share was collected —
      // more blocks are needed
      outcome: "nextBlockRequired"
    }
  | {
      // The block starts a blockset with no passphrase. Its share is
      // not collected: the renderer tells the user, then calls
      // restoreBlocksetBlockWithNoPassphrase
      outcome: "noPassphraseConfirmationRequired"
    }
  | {
      // A blockset restore is in progress and the block is not part of
      // it — a block of another blockset, a single block or a block
      // under another passphrase. Nothing of the block is collected or
      // shown and the blockset restore stays as it is, so a block
      // scanned or dropped by mistake changes nothing. To restore the
      // block, the renderer resets the session first
      outcome: "notPartOfBlockset"
    }
  | {
      // The block needs a passphrase
      outcome: "passphraseRequired"
    }
  | {
      // Present when the block was created for its detached archive
      // alone — the message is then a stand-in or empty, not a secret
      // to show (see archiveOnlySecret in src/utilities/core/block.ts)
      archiveOnly?: boolean
      // Present when the block content carries a master key — what the
      // renderer needs to prompt for the paired detached archive (see
      // src/handlers/detachedArchive.ts)
      detachedArchive?: DetachedArchive
      message: string
      outcome: "secret"
    }

// Unwrap the block content into the secret and, when a master key is
// present, the detached archive description — any other message is the
// secret itself, JSON or not (see decodeBlockContent)
const assembleSecret = (
  blockContent: string,
  legacy: boolean
): Extract<RestoreResult, { outcome: "secret" }> => {
  const { archiveOnly, secret } = decodeBlockContent(blockContent)
  const detachedArchive = describeDetachedArchive(blockContent, legacy)
  if (detachedArchive === null) {
    return { message: secret, outcome: "secret" }
  }
  return {
    archiveOnly: archiveOnly === true ? true : undefined,
    detachedArchive: detachedArchive,
    message: secret,
    outcome: "secret",
  }
}

const isLegacyPayload = (
  payload: Payload | LegacyPayload
): payload is LegacyPayload => {
  return "iv" in payload && "headers" in payload
}

// Decrypt the message a passphrase gives access to — with the YubiKey
// in the given slot, for a secret protected with one. Throws as
// decryption does: a wrong passphrase, a version that is not supported,
// a YubiKey failure
const decryptMessage = async (
  payload: Payload | LegacyPayload,
  credentials: Credentials,
  paranoid: boolean
): Promise<DecryptedMessage> => {
  const salt = Buffer.from(payload.salt, "base64")
  const data = Buffer.from(payload.data, "base64")
  if (isLegacyPayload(payload) === true) {
    if (credentials.slot !== undefined) {
      // Legacy blocks predate YubiKey protection — the switch cannot
      // apply, so it fails exactly like a wrong passphrase
      throw new Error("Secret not found")
    }
    const plaintext = await decryptLegacyBlock(
      credentials.passphrase,
      salt,
      Buffer.from(payload.iv, "base64"),
      Buffer.from(payload.headers, "base64"),
      data
    )
    return {
      credentials: credentials,
      legacy: true,
      plaintext: plaintext,
      share: classifyPrefixedShare(plaintext),
    }
  }
  // Headered payloads ship at standard cost — or paranoid cost, trialed
  // only when the mode is on (wrong passphrases stay fast for everyone
  // else, and paranoid blocks report a wrong passphrase until the mode
  // is enabled). The released v1 population is the legacy payload shape
  // above
  const profiles = [standardKdfProfile]
  if (paranoid === true) {
    profiles.push(paranoidKdfProfile)
  }
  const decrypted = await decryptBlock(
    credentials.passphrase,
    salt,
    data,
    profiles,
    credentials.slot === undefined
      ? undefined
      : { onTouchRequired: notifyYubiKeyTouchRequired, slot: credentials.slot }
  )
  return {
    credentials: credentials,
    legacy: false,
    plaintext: decrypted.message,
    // The share carries the blockset scheme version at its head (see
    // src/utilities/core/blockset.ts)
    share:
      decrypted.share === true ? decodeBlocksetShare(decrypted.message) : null,
  }
}

// Decrypt the message that takes no passphrase — the share a block of
// a blockset with no passphrase holds for its first secret, which needs
// no stretch. `null` for any other block, which needs a passphrase.
// Throws for a version that is not supported
const decryptMessageWithNoPassphrase = (
  payload: Payload | LegacyPayload
): null | DecryptedMessage => {
  // Legacy blocks predate blocksets with no passphrase
  if (isLegacyPayload(payload) === true) {
    return null
  }
  const plaintext = decryptBlocksetBlockWithNoPassphrase(
    Buffer.from(payload.salt, "base64"),
    Buffer.from(payload.data, "base64")
  )
  if (plaintext === null) {
    return null
  }
  return {
    credentials: null,
    legacy: false,
    plaintext: plaintext,
    share: decodeBlocksetShare(plaintext),
  }
}

// What decryption fails with when the passphrase gives access to
// nothing. It has no error class, so the message tells — “Secret not
// found” for the current scheme (see decryptBlock in
// src/utilities/core/block.ts) and “Header not found” for legacy blocks
// (see src/utilities/crypto/legacy/fixedSizeEncryption.ts)
const wrongPassphraseMessages = ["Header not found", "Secret not found"]

const isWrongPassphraseError = (error: unknown): boolean => {
  return (
    error instanceof Error &&
    wrongPassphraseMessages.includes(error.message) === true
  )
}

const fail = async (caughtError: unknown): Promise<RestoreResult> => {
  const error = await refineYubiKeyError(caughtError)
  return {
    error: error instanceof Error ? error.message : "Could not restore block",
    outcome: "failed",
    unsupportedVersion:
      error instanceof UnsupportedVersionError ? true : undefined,
    yubikeyErrorCode: error instanceof YubiKeyError ? error.code : undefined,
  }
}

// Restore what a decrypted message holds: the secret of a single block,
// or the share of a blockset, which is collected and combined with the
// shares collected before it. While a blockset restore is in progress,
// only a share that is part of it is taken
const restoreMessage = async (
  session: RestoreSession,
  message: DecryptedMessage
): Promise<RestoreResult> => {
  const blocksetRestore = session.blocksetRestore
  if (
    blocksetRestore !== null &&
    isPartOfBlockset(blocksetRestore, message) === false
  ) {
    return { outcome: "notPartOfBlockset" }
  }
  if (message.share === null) {
    return assembleSecret(message.plaintext.toString(), message.legacy)
  }
  // The first share starts the blockset restore
  const shares = blocksetRestore === null ? [] : blocksetRestore.shares
  const added = duplicateShamirShare(shares, message.share) === false
  if (added === true) {
    shares.push(message.share)
  }
  session.blocksetRestore = {
    credentials: message.credentials,
    shares: shares,
  }
  // One block alone never restores a secret, whatever threshold its
  // share was split for — creation refuses a threshold below two (see
  // src/utilities/core/blockset.ts), and a share crafted for one is not
  // combined here
  if (shares.length < 2) {
    return { outcome: "nextBlockRequired" }
  }
  let secret: string
  try {
    secret = await combineBlocksetShares(shares)
  } catch (error) {
    // Below the threshold — matched on the tool’s error message, the
    // only signal it gives. A forged share gives the same message, so it
    // stays collected (see Tampering in
    // docs/technical-documentation/blockset.md)
    if (
      error instanceof Error &&
      /shares did not combine to a valid secret/i.test(error.message) === true
    ) {
      return { outcome: "nextBlockRequired" }
    }
    // Any other failure is the tool’s own — the share is removed, as
    // every next block would fail with it
    if (added === true) {
      shares.pop()
    }
    throw error
  }
  session.blocksetRestore = null
  return assembleSecret(secret, message.legacy)
}

/**
 * Restore a block that was scanned, dropped or chosen. With no blockset
 * restore in progress, the call only tells what the block needs — a
 * passphrase, or the user’s confirmation for a blockset with no
 * passphrase. With one in progress, the block is tried using what
 * decrypted the blockset’s shares and is restored when it is part of
 * the blockset
 * @param payload block payload
 * @param paranoid whether the paranoid cost profile is trialed
 * @param session session the call belongs to — the sender window’s by
 * default
 * @returns result
 */
export const restoreBlock = async (
  payload: Payload | LegacyPayload,
  paranoid = false,
  session = getSession()
): Promise<RestoreResult> => {
  const blocksetRestore = session.blocksetRestore
  try {
    if (blocksetRestore === null) {
      return decryptMessageWithNoPassphrase(payload) === null
        ? { outcome: "passphraseRequired" }
        : { outcome: "noPassphraseConfirmationRequired" }
    }
    let message: null | DecryptedMessage
    if (blocksetRestore.credentials === null) {
      message = decryptMessageWithNoPassphrase(payload)
    } else {
      try {
        message = await decryptMessage(
          payload,
          blocksetRestore.credentials,
          paranoid
        )
      } catch (error) {
        // Every block of a blockset decrypts using the same passphrase,
        // so a block that does not is not part of the blockset. Any
        // other failure is reported as itself — a newer version, a
        // YubiKey, the key derivation tool not starting or being killed
        // (a paranoid stretch short of memory): called “not part of
        // blockset”, it would offer “Unlock” for a genuine block, which
        // gives up the shares collected
        if (isWrongPassphraseError(error) === false) {
          throw error
        }
        message = null
      }
    }
    if (message === null) {
      return { outcome: "notPartOfBlockset" }
    }
    return await restoreMessage(session, message)
  } catch (error) {
    return fail(error)
  }
}

/**
 * Unlock a block using a passphrase the user entered for it. Only the
 * passphrase is tried, which is how the concealed secrets of a blockset
 * with no passphrase are reached
 * @param payload block payload
 * @param passphrase passphrase
 * @param paranoid whether the paranoid cost profile is trialed
 * @param slot YubiKey slot, when the block is protected with YubiKey
 * @param session session the call belongs to — the sender window’s by
 * default
 * @returns result
 */
export const unlockBlock = async (
  payload: Payload | LegacyPayload,
  passphrase: string,
  paranoid = false,
  slot?: Slot,
  session = getSession()
): Promise<RestoreResult> => {
  try {
    const message = await decryptMessage(
      payload,
      { passphrase: passphrase, slot: slot },
      paranoid
    )
    return await restoreMessage(session, message)
  } catch (error) {
    return fail(error)
  }
}

/**
 * Restore a block of a blockset with no passphrase — called once the
 * user has been told that the blockset was created with no passphrase,
 * for the block that starts its restore
 * @param payload block payload
 * @param session session the call belongs to — the sender window’s by
 * default
 * @returns result
 */
export const restoreBlocksetBlockWithNoPassphrase = async (
  payload: Payload | LegacyPayload,
  session = getSession()
): Promise<RestoreResult> => {
  try {
    const message = decryptMessageWithNoPassphrase(payload)
    if (message === null) {
      return await fail(new Error("Secret not found"))
    }
    return await restoreMessage(session, message)
  } catch (error) {
    return fail(error)
  }
}

/**
 * Reset the sender window’s session — the view was left, or the user
 * chose to stop the blockset restore in progress (see replaceSession)
 */
export const resetRestoreSession = () => {
  const sender = getSenderWebContents()
  if (sender !== null && sessionsBySender.has(sender.id) === true) {
    replaceSession(sender.id)
  }
}
