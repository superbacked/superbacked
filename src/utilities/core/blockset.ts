import { KdfProfile } from "@/src/shared/kdfProfiles"
import {
  Payload,
  Secret,
  ShareSecret,
  encryptBlock,
  encryptBlocksetBlockWithNoPassphrase,
} from "@/src/utilities/core/block"
import { UnsupportedVersionError } from "@/src/utilities/crypto/schemeHeader"
import {
  combineShares,
  generateShares,
  sharesBelongTogether,
} from "@/src/utilities/crypto/shamir"

// The blockset scheme — a composition over blocks: each secret is split
// into shares using Shamir Secret Sharing and every block carries one
// share of every secret, sealed exactly like a single block under the
// blockset domain key (see deriveBlocksetKey in
// src/utilities/core/block.ts) — or, for the first secret of a blockset
// with no passphrase, under the key derived from the block salt alone
// (see encryptBlocksetWithNoPassphrase below). The key names the type; the
// version byte below names the composition — every scheme layer that
// owns bytes declares its own version at the top of the bytes it owns.

// Version written into new shares (one byte at the start of each share’s
// message, inside the block envelope) — read only after a key that
// seals shares authenticates, so the block and blockset schemes version
// independently. Version 1 is the legacy prefix convention, which never
// wrote the byte (see src/utilities/core/legacy/blockset.ts)
export const schemeVersion = 2

/**
 * Prepend the blockset scheme version to a share before it is sealed
 * into a block message
 * @param share Shamir Secret Sharing share
 * @returns versioned share message
 */
export const encodeBlocksetShare = (share: Buffer): Buffer => {
  return Buffer.concat([Buffer.from([schemeVersion]), share])
}

/**
 * Split a decrypted share message into its version and share — a
 * supported version reveals the share, an unsupported one reports that
 * the blockset requires a newer version of Superbacked, never a wrong
 * passphrase (a key that seals shares already authenticated)
 * @param message decrypted share message
 * @returns share
 */
export const decodeBlocksetShare = (message: Buffer): Buffer => {
  const version = message.at(0)
  if (version === undefined) {
    throw new Error("Share not found")
  }
  if (version !== schemeVersion) {
    throw new UnsupportedVersionError(
      "Restoring blockset requires a newer version of Superbacked"
    )
  }
  return message.subarray(1)
}

/**
 * Tell whether two shares belong to the same secret of the same
 * blockset — every block of a blockset carries the same encrypted
 * secret beside its share, so a share that carries another is a block
 * of another blockset (or of another secret of the same one)
 * @param share share
 * @param otherShare share to compare it with
 * @returns whether both belong to the same secret
 */
export const blocksetSharesBelongTogether = (
  share: Buffer,
  otherShare: Buffer
): boolean => {
  return sharesBelongTogether(share, otherShare)
}

/**
 * Combine accumulated shares into the secret — the version 2 combiner
 * (dsprenkels/sss). Version 1 shares combine through the same sublayer:
 * the composition change from 1 to 2 was the share carrier, not the
 * splitting scheme (see src/utilities/core/legacy/blockset.ts)
 * @param shares accumulated shares, threshold met or not
 * @returns secret
 */
export const combineBlocksetShares = async (
  shares: Buffer[]
): Promise<string> => {
  return combineShares(shares)
}

// Scheme law enforced before any share is generated — the handlers
// forward runtime input, so the guard backs the types. One block alone
// must never restore a secret: the threshold is what a blockset adds,
// and all that protects one with no passphrase. And no secret is
// YubiKey-protected: a blockset’s shares are meant to restore on any
// machine holding enough blocks, a property a hardware binding would
// defeat
const validateBlockset = (
  secrets: Secret[],
  numberOfShares: number,
  threshold: number
) => {
  if (
    Number.isInteger(numberOfShares) === false ||
    Number.isInteger(threshold) === false ||
    threshold < 2 ||
    threshold > numberOfShares
  ) {
    throw new Error("Invalid number of shares or threshold")
  }
  if (secrets.some((secret) => secret.slot !== undefined)) {
    throw new Error("YubiKey protection is not supported for blocksets")
  }
}

// Split each secret into shares and hand every block one share of
// every secret, with the secret’s passphrase
const splitSecrets = async (
  secrets: Secret[],
  numberOfShares: number,
  threshold: number
): Promise<ShareSecret[][]> => {
  const shareSecretsByBlock: ShareSecret[][] = []
  for (let index = 0; index < numberOfShares; index++) {
    shareSecretsByBlock.push([])
  }
  for (const secret of secrets) {
    const shares = await generateShares(
      secret.message,
      numberOfShares,
      threshold
    )
    for (const [index, share] of shares.entries()) {
      shareSecretsByBlock[index]?.push({
        message: encodeBlocksetShare(share),
        passphrase: secret.passphrase,
      })
    }
  }
  return shareSecretsByBlock
}

/**
 * Encrypt secrets into a set of blockset payloads — any threshold of
 * blocks reconstructs the secrets while fewer reveal nothing
 * @param secrets secrets, never YubiKey-protected (see validateBlockset)
 * @param numberOfShares number of blocks
 * @param threshold blocks required to reconstruct
 * @param profile frozen Argon2d cost profile (see
 * src/shared/kdfProfiles.ts)
 * @param label optional plaintext label
 * @param onTouchRequired invoked while a YubiKey awaits touch
 * @returns one block payload per share
 */
export const encryptBlockset = async (
  secrets: Secret[],
  numberOfShares: number,
  threshold: number,
  profile: KdfProfile,
  label?: string,
  onTouchRequired?: () => void
): Promise<Payload[]> => {
  validateBlockset(secrets, numberOfShares, threshold)
  const shareSecretsByBlock = await splitSecrets(
    secrets,
    numberOfShares,
    threshold
  )
  const payloads: Payload[] = []
  for (const blockSecrets of shareSecretsByBlock) {
    payloads.push(
      await encryptBlock(blockSecrets, true, profile, label, onTouchRequired)
    )
  }
  return payloads
}

/**
 * Encrypt a secret into the payloads of a blockset with no passphrase —
 * any threshold of blocks reconstructs the secret with nothing else, as
 * each block seals its share under a key derived from its own salt (see
 * encryptBlocksetBlockWithNoPassphrase in src/utilities/core/block.ts).
 * The threshold is that secret’s only protection. Concealed secrets
 * are included as in any blockset, each under its own passphrase
 * @param message first secret, restored without a passphrase
 * @param concealedSecrets concealed secrets, each with its passphrase
 * and never YubiKey-protected (see validateBlockset)
 * @param numberOfShares number of blocks
 * @param threshold blocks required to reconstruct
 * @param profile frozen Argon2d cost profile the concealed secrets
 * stretch under (see src/shared/kdfProfiles.ts)
 * @param label optional plaintext label
 * @returns one block payload per share
 */
export const encryptBlocksetWithNoPassphrase = async (
  message: string,
  concealedSecrets: Secret[],
  numberOfShares: number,
  threshold: number,
  profile: KdfProfile,
  label?: string
): Promise<Payload[]> => {
  validateBlockset(concealedSecrets, numberOfShares, threshold)
  const shares = await generateShares(message, numberOfShares, threshold)
  const concealedSharesByBlock = await splitSecrets(
    concealedSecrets,
    numberOfShares,
    threshold
  )
  const payloads: Payload[] = []
  for (const [index, share] of shares.entries()) {
    payloads.push(
      await encryptBlocksetBlockWithNoPassphrase(
        encodeBlocksetShare(share),
        concealedSharesByBlock[index] ?? [],
        profile,
        label
      )
    )
  }
  return payloads
}
