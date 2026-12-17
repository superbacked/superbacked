import { app } from "electron"
import { join, resolve } from "path"

import spawn from "@/src/utilities/spawn"

const env = process.env.ENV ?? "development"
// Development runs from the package root (npm scripts and electron-forge
// both set it), so the anchor is the working directory rather than
// __dirname — which differs between the webpack bundle and tsx-run tests,
// and would break if this module moved
const binDir =
  env === "development"
    ? resolve(process.cwd(), "bin", process.platform, process.arch)
    : join(app.getAppPath(), "bin", process.platform, process.arch).replace(
        "app.asar",
        "app.asar.unpacked"
      )

/**
 * Generate shares using Shamir Secret Sharing algorithm
 * @param secret secret
 * @param numberOfShares shares, defaults to `3`
 * @param threshold threshold, defaults to `2`
 * @returns shares
 */
export const generateShares = async (
  secret: string,
  numberOfShares = 3,
  threshold = 2
): Promise<Buffer[]> => {
  const { stdout } = await spawn(
    `${binDir}/secret-share-split`,
    ["--count", numberOfShares.toString(), "--threshold", threshold.toString()],
    { input: secret }
  )
  const hexShares = stdout.split(/\n/)
  const shares: Buffer[] = []
  for (const hexShare of hexShares) {
    shares.push(Buffer.from(hexShare, "hex"))
  }
  return shares
}

// What a share starts with: one byte for its index and the 32 bytes of
// its key share. What follows is the secret, encrypted under the key
// that was split — the same bytes in every share of one split, and
// others in every other split, as each draws a key of its own (the
// share format of the bundled tool, which compares shares the same way
// before it combines them)
const keyShareLength = 33

/**
 * Tell whether two shares come from the same split — they carry the
 * same encrypted secret. Says nothing of whether they combine: a key
 * share that was tampered with passes, and fails when combined
 * @param share share
 * @param otherShare share to compare it with
 * @returns whether both carry the same encrypted secret
 */
export const sharesBelongTogether = (
  share: Buffer,
  otherShare: Buffer
): boolean => {
  return (
    share.length > keyShareLength &&
    share.length === otherShare.length &&
    share
      .subarray(keyShareLength)
      .equals(otherShare.subarray(keyShareLength)) === true
  )
}

export const combineShares = async (shares: Buffer[]): Promise<string> => {
  const hexShares: string[] = []
  for (const share of shares) {
    hexShares.push(share.toString("hex"))
  }
  // The tool prints the secret as it was given and nothing after it, so
  // a final line break is the secret’s own and is kept
  const { stdout } = await spawn(`${binDir}/secret-share-combine`, [], {
    input: hexShares.join("\n"),
    keepFinalNewline: true,
  })
  return stdout
}
