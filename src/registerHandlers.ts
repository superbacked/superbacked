import { app } from "electron"

import {
  deriveDetachedArchiveFilename,
  findUnsupportedLink,
  generateMasterKey,
} from "@/src/handlers/archive"
import { computeBlockHashes } from "@/src/handlers/blockHashes"
import chooseDirectory from "@/src/handlers/chooseDirectory"
import { chooseBlockFile, chooseFiles } from "@/src/handlers/chooseFiles"
import clearPrimarySelection from "@/src/handlers/clearPrimarySelection"
import create, {
  LegacyPayload,
  Payload,
  Secret,
  createBlocksetWithNoPassphrase,
  renderCalibrationPdf,
  renderCarrierPdf,
} from "@/src/handlers/create"
import {
  DetachedArchiveSource,
  createDetachedArchives,
  restoreDetachedArchive,
} from "@/src/handlers/detachedArchive"
import duplicate from "@/src/handlers/duplicate"
import focusWindow from "@/src/handlers/focusWindow"
import generatePassphrase from "@/src/handlers/generatePassphrase"
import generatePassword from "@/src/handlers/generatePassword"
import getDesktopCapturerSources from "@/src/handlers/getDesktopCapturerSources"
import isWindowFocused from "@/src/handlers/isWindowFocused"
import openExternalUrl from "@/src/handlers/openExternalUrl"
import openPath from "@/src/handlers/openPath"
import {
  cancelPrintJobs,
  getDefaultPrinter,
  getPrinterStatus,
  getPrinters,
  getSupportedPaperSizes,
  print,
} from "@/src/handlers/print"
import {
  resetRestoreSession,
  restoreBlock,
  restoreBlocksetBlockWithNoPassphrase,
  unlockBlock,
} from "@/src/handlers/restore"
import save from "@/src/handlers/save"
import saveBlockHashes from "@/src/handlers/saveBlockHashes"
import scheduleClipboardClear from "@/src/handlers/scheduleClipboardClear"
import {
  createStandaloneArchive,
  restoreStandaloneArchive,
  standaloneArchiveExists,
} from "@/src/handlers/standaloneArchive"
import toggleMaximize from "@/src/handlers/toggleMaximize"
import { verifyYubiKeyChallengeResponseSecret } from "@/src/handlers/yubikeyChallengeResponseSecret"
import {
  canEnableYubiKeyOtp,
  enableYubiKeyOtpInterface,
  generateYubiKeySecret,
  getYubiKeyStatus,
  provisionYubiKey,
  readYubiKeyModel,
} from "@/src/handlers/yubikeyProvisioning"
import { getLocale } from "@/src/locale"
import { disableModes, enableModes } from "@/src/menu"
import { Locale } from "@/src/shared/i18n"
import { TranslationKey } from "@/src/shared/types/i18n"
import {
  get as getConfig,
  reset as resetConfig,
  set as setConfig,
  unset as unsetConfig,
} from "@/src/utilities/config"
import { encodeBlockContent, getBlockUsage } from "@/src/utilities/core/block"
import { computeBip32RootFingerprint } from "@/src/utilities/crypto/bip32"
import {
  generateMnemonic,
  validateMnemonic,
  wordlist,
} from "@/src/utilities/crypto/bip39"
import { computeBip85Mnemonic } from "@/src/utilities/crypto/bip85"
import { characterClasses } from "@/src/utilities/crypto/derivedPassword"
import { generateToken } from "@/src/utilities/crypto/totp"
import { handle } from "@/src/utilities/ipc/handle"
import { handleSync } from "@/src/utilities/ipc/handleSync"
import {
  cancelWindowClose,
  confirmWindowClose,
  setLeaveGuard,
} from "@/src/utilities/ipc/leaveGuard"
import { cancelSenderRun, runForSender } from "@/src/utilities/ipc/senderRun"
import { isSuperbackedOs } from "@/src/utilities/superbackedOs"
import notifyYubiKeyTouchRequired from "@/src/utilities/yubikey/notifyTouchRequired"
import { Slot } from "@/src/utilities/yubikey/otp"

type InsertType = "mnemonic" | "passphrase" | "password" | "scanQrCode"

// Helper type for event listener registration
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type EventListener<TCallback extends (...args: any[]) => void> = (
  callback: TCallback
) => () => void

// Main → Renderer event signatures
export interface IpcEvents {
  systemLocaleChange: EventListener<(locale: Locale) => void>
  menuAbout: EventListener<() => void>
  menuSettings: EventListener<() => void>
  menuTriggeredRoute: EventListener<(to: string) => void>
  menuInsert: EventListener<(type: InsertType) => void>
  menuToggleConcealedSecrets: EventListener<() => void>
  // The text the clipboard holds as the menu item is chosen, read by
  // the main process and pushed with the event — the window has no way
  // of its own to read the clipboard. `null` when the clipboard could
  // not be read
  menuShowClipboardAsQrCode: EventListener<(text: null | string) => void>
  windowEnteredFullScreen: EventListener<() => void>
  windowLeftFullScreen: EventListener<() => void>
  windowFocusChange: EventListener<(focused: boolean) => void>
  windowCloseRequested: EventListener<() => void>
  appLoading: EventListener<(visible: boolean, dialog?: TranslationKey) => void>
  yubikeyTouchRequired: EventListener<() => void>
}

// Async handler map
const asyncHandlers = {
  getDesktopCapturerSources,
  openExternalUrl,
  openPath,
  enableModes,
  disableModes,
  setLeaveGuard,
  confirmWindowClose,
  cancelWindowClose,
  toggleMaximize,
  focusWindow,
  generatePassphrase,
  generatePassword,
  computeBip32RootFingerprint,
  computeBip85Mnemonic,
  scheduleClipboardClear,
  clearPrimarySelection,
  renderCarrierPdf,
  renderCalibrationPdf,
  duplicate,
  getDefaultPrinter,
  getPrinters,
  getPrinterStatus,
  getSupportedPaperSizes,
  print,
  cancelPrintJobs,
  save,
  computeBlockHashes,
  saveBlockHashes,
  chooseDirectory,
  chooseFiles,
  chooseBlockFile,
  // Creating and restoring archives can take a while, so the window
  // that asked can stop the run — and closing it does (see
  // src/utilities/ipc/senderRun.ts). A stopped run fails like any
  // other: creation removes what it wrote, while restoration leaves
  // what it extracted in the folder the user chose
  createDetachedArchives: (
    archives: DetachedArchiveSource[],
    outputDir: string
  ) =>
    runForSender((signal) =>
      createDetachedArchives(archives, outputDir, signal)
    ),
  restoreDetachedArchive: (
    filePath: string,
    outputDir: string,
    blockContent: string
  ) =>
    runForSender((signal) =>
      restoreDetachedArchive(filePath, outputDir, blockContent, signal)
    ),
  cancelArchiveRun: cancelSenderRun,
  // Wrapped so the renderer-facing surface stays serializable — the touch
  // notice is injected here (windows), while the command-line interface
  // calls the handlers directly with its own (stderr). Paranoid mode is
  // injected here too, read from config at call time so the Settings
  // toggle applies immediately — the renderer never chooses a KDF cost
  create: (
    secrets: Secret[],
    label?: string,
    shamir?: boolean,
    numberOfShares?: number,
    threshold?: number
  ) =>
    shamir === true && numberOfShares !== undefined && threshold !== undefined
      ? create(
          secrets,
          label,
          getConfig("kdfProfile") === "paranoid",
          true,
          numberOfShares,
          threshold
        )
      : create(secrets, label, getConfig("kdfProfile") === "paranoid", false),
  createBlocksetWithNoPassphrase: (
    message: string,
    concealedSecrets: Secret[],
    label: string | undefined,
    numberOfShares: number,
    threshold: number
  ) =>
    createBlocksetWithNoPassphrase(
      message,
      concealedSecrets,
      label,
      getConfig("kdfProfile") === "paranoid",
      numberOfShares,
      threshold
    ),
  // The session each call belongs to is the sender window’s — never
  // one the renderer names
  restoreBlock: (payload: Payload | LegacyPayload) =>
    restoreBlock(payload, getConfig("kdfProfile") === "paranoid"),
  unlockBlock: (
    payload: Payload | LegacyPayload,
    passphrase: string,
    slot?: Slot
  ) =>
    unlockBlock(
      payload,
      passphrase,
      getConfig("kdfProfile") === "paranoid",
      slot
    ),
  restoreBlocksetBlockWithNoPassphrase: (payload: Payload | LegacyPayload) =>
    restoreBlocksetBlockWithNoPassphrase(payload),
  resetRestoreSession: () => resetRestoreSession(),
  createStandaloneArchive: (
    filePaths: string[],
    archivePath: string,
    passphrase: string,
    slot?: Slot
  ) =>
    runForSender((signal) =>
      createStandaloneArchive(
        filePaths,
        archivePath,
        passphrase,
        getConfig("kdfProfile") === "paranoid",
        slot,
        notifyYubiKeyTouchRequired,
        signal
      )
    ),
  standaloneArchiveExists,
  findUnsupportedLink,
  restoreStandaloneArchive: (
    filePath: string,
    outputDir: string,
    passphrase: string,
    slot?: Slot
  ) =>
    runForSender((signal) =>
      restoreStandaloneArchive(
        filePath,
        outputDir,
        passphrase,
        getConfig("kdfProfile") === "paranoid",
        slot,
        notifyYubiKeyTouchRequired,
        signal
      )
    ),
  verifyYubiKeyChallengeResponseSecret: (secret: string) =>
    verifyYubiKeyChallengeResponseSecret(secret, notifyYubiKeyTouchRequired),
  getYubiKeyStatus,
  canEnableYubiKeyOtp,
  enableYubiKeyOtpInterface,
  readYubiKeyModel,
  // Touch is always required here: provisioning without it is offered by
  // the command line alone (see src/cli/provisionYubikey.ts). The app
  // sends the secret it displayed. A window that sends none gets one
  // generated by the handler, which it could as well have sent itself
  provisionYubiKey: (slot: Slot, secret: string) =>
    provisionYubiKey(slot, secret, true, notifyYubiKeyTouchRequired),
} as const

// Derive interface from handler map
export type IpcHandlers = typeof asyncHandlers

export const registerHandlers = () => {
  // Register all handlers
  ;(
    Object.entries(asyncHandlers) as [
      keyof IpcHandlers,
      IpcHandlers[keyof IpcHandlers],
    ][]
  ).forEach(([name, handler]) => {
    handle(name, async (_event, ...args: never[]) => {
      // @ts-expect-error - TypeScript can’t type ...args when handlers have different signatures
      return handler(...args)
    })
  })
}

// Sync handler map
const syncHandlers = {
  getLocale: getLocale,
  getVersion: () => app.getVersion(),
  getConfig,
  setConfig,
  unsetConfig,
  resetConfig,
  generateMnemonic,
  validateMnemonic,
  getWordlist: () => wordlist,
  getPasswordCharacterClasses: () => characterClasses,
  getBlockUsage,
  encodeBlockContent,
  generateMasterKey,
  deriveDetachedArchiveFilename,
  generateToken,
  generateYubiKeySecret,
  // Decides only whether recommendations show (the host-exposure warning
  // before provisioning) — never a security boundary, as the detection is
  // a marker file (see src/utilities/superbackedOs.ts)
  isSuperbackedOs,
  isWindowFocused,
} as const

// Derive interface from sync handler map
export type IpcSyncHandlers = typeof syncHandlers

export const registerSyncHandlers = () => {
  // Register all sync handlers
  ;(
    Object.entries(syncHandlers) as [
      keyof IpcSyncHandlers,
      IpcSyncHandlers[keyof IpcSyncHandlers],
    ][]
  ).forEach(([name, handler]) => {
    handleSync(name, (...args: never[]) => {
      // @ts-expect-error - TypeScript can’t properly type handler union
      return handler(...args)
    })
  })
}
