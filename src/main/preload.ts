import { contextBridge, webUtils } from "electron"

import { IpcEvents, IpcHandlers, IpcSyncHandlers } from "@/src/registerHandlers"
import { createEventListener } from "@/src/shared/utilities/createEventListener"
import { invoke } from "@/src/utilities/ipc/invoke"
import { invokeSync } from "@/src/utilities/ipc/invokeSync"

/**
 * Main window API exposed to renderer process via contextBridge.
 * Available as `window.api` in renderer context. Named functions only,
 * never raw IPC objects or events.
 * See https://www.electronjs.org/docs/latest/tutorial/security#20-do-not-expose-electron-apis-to-untrusted-web-content
 */
export interface Api {
  /** Subscribe to main process events. */
  events: IpcEvents
  /** Invoke asynchronous IPC handlers in main process. */
  invoke: IpcHandlers
  /** Invoke synchronous IPC handlers in main process. */
  invokeSync: IpcSyncHandlers
  /** Get File object absolute filesystem path. */
  getPathForFile: (file: File) => string
  /** Current platform (darwin or linux). */
  platform: NodeJS.Platform
}

const api: Api = {
  events: {
    systemLocaleChange: createEventListener("systemLocaleChange"),
    menuAbout: createEventListener("menuAbout"),
    menuSettings: createEventListener("menuSettings"),
    menuTriggeredRoute: createEventListener("menuTriggeredRoute"),
    menuInsert: createEventListener("menuInsert"),
    menuToggleConcealedSecrets: createEventListener(
      "menuToggleConcealedSecrets"
    ),
    menuShowClipboardAsQrCode: createEventListener("menuShowClipboardAsQrCode"),
    windowEnteredFullScreen: createEventListener("windowEnteredFullScreen"),
    windowLeftFullScreen: createEventListener("windowLeftFullScreen"),
    windowFocusChange: createEventListener("windowFocusChange"),
    windowCloseRequested: createEventListener("windowCloseRequested"),
    appLoading: createEventListener("appLoading"),
    yubikeyTouchRequired: createEventListener("yubikeyTouchRequired"),
  } satisfies IpcEvents,
  invoke: {
    getDesktopCapturerSources: invoke("getDesktopCapturerSources"),
    openExternalUrl: invoke("openExternalUrl"),
    openPath: invoke("openPath"),
    enableModes: invoke("enableModes"),
    disableModes: invoke("disableModes"),
    setLeaveGuard: invoke("setLeaveGuard"),
    confirmWindowClose: invoke("confirmWindowClose"),
    cancelWindowClose: invoke("cancelWindowClose"),
    toggleMaximize: invoke("toggleMaximize"),
    focusWindow: invoke("focusWindow"),
    generatePassphrase: invoke("generatePassphrase"),
    generatePassword: invoke("generatePassword"),
    computeBip32RootFingerprint: invoke("computeBip32RootFingerprint"),
    computeBip85Mnemonic: invoke("computeBip85Mnemonic"),
    scheduleClipboardClear: invoke("scheduleClipboardClear"),
    clearPrimarySelection: invoke("clearPrimarySelection"),
    create: invoke("create"),
    createBlocksetWithNoPassphrase: invoke("createBlocksetWithNoPassphrase"),
    renderCarrierPdf: invoke("renderCarrierPdf"),
    renderCalibrationPdf: invoke("renderCalibrationPdf"),
    duplicate: invoke("duplicate"),
    getDefaultPrinter: invoke("getDefaultPrinter"),
    getPrinters: invoke("getPrinters"),
    getPrinterStatus: invoke("getPrinterStatus"),
    getSupportedPaperSizes: invoke("getSupportedPaperSizes"),
    print: invoke("print"),
    cancelPrintJobs: invoke("cancelPrintJobs"),
    save: invoke("save"),
    computeBlockHashes: invoke("computeBlockHashes"),
    saveBlockHashes: invoke("saveBlockHashes"),
    restoreBlock: invoke("restoreBlock"),
    unlockBlock: invoke("unlockBlock"),
    restoreBlocksetBlockWithNoPassphrase: invoke(
      "restoreBlocksetBlockWithNoPassphrase"
    ),
    resetRestoreSession: invoke("resetRestoreSession"),
    chooseDirectory: invoke("chooseDirectory"),
    chooseFiles: invoke("chooseFiles"),
    chooseBlockFile: invoke("chooseBlockFile"),
    createDetachedArchives: invoke("createDetachedArchives"),
    cancelArchiveRun: invoke("cancelArchiveRun"),
    createStandaloneArchive: invoke("createStandaloneArchive"),
    restoreDetachedArchive: invoke("restoreDetachedArchive"),
    restoreStandaloneArchive: invoke("restoreStandaloneArchive"),
    standaloneArchiveExists: invoke("standaloneArchiveExists"),
    findUnsupportedLink: invoke("findUnsupportedLink"),
    verifyYubiKeyChallengeResponseSecret: invoke(
      "verifyYubiKeyChallengeResponseSecret"
    ),
    getYubiKeyStatus: invoke("getYubiKeyStatus"),
    canEnableYubiKeyOtp: invoke("canEnableYubiKeyOtp"),
    enableYubiKeyOtpInterface: invoke("enableYubiKeyOtpInterface"),
    readYubiKeyModel: invoke("readYubiKeyModel"),
    provisionYubiKey: invoke("provisionYubiKey"),
  } satisfies IpcHandlers,
  invokeSync: {
    getLocale: invokeSync("getLocale"),
    getVersion: invokeSync("getVersion"),
    getConfig: invokeSync("getConfig"),
    setConfig: invokeSync("setConfig"),
    unsetConfig: invokeSync("unsetConfig"),
    resetConfig: invokeSync("resetConfig"),
    generateMnemonic: invokeSync("generateMnemonic"),
    validateMnemonic: invokeSync("validateMnemonic"),
    getWordlist: invokeSync("getWordlist"),
    getPasswordCharacterClasses: invokeSync("getPasswordCharacterClasses"),
    getBlockUsage: invokeSync("getBlockUsage"),
    encodeBlockContent: invokeSync("encodeBlockContent"),
    generateMasterKey: invokeSync("generateMasterKey"),
    deriveDetachedArchiveFilename: invokeSync("deriveDetachedArchiveFilename"),
    generateToken: invokeSync("generateToken"),
    generateYubiKeySecret: invokeSync("generateYubiKeySecret"),
    isSuperbackedOs: invokeSync("isSuperbackedOs"),
    isWindowFocused: invokeSync("isWindowFocused"),
  } satisfies IpcSyncHandlers,
  getPathForFile: (file: File) => {
    return webUtils.getPathForFile(file)
  },
  platform: process.platform,
} satisfies Api

contextBridge.exposeInMainWorld("api", api)
