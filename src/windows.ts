import { BrowserWindow, WebFrameMain, app } from "electron"
import { URL } from "url"

import { attachContextMenu, clearWindowModes, serveWindow } from "@/src/menu"
import { get as getConfig, set as setConfig } from "@/src/utilities/config"
import {
  clearLeaveGuard,
  holdWindowClose,
  setWindowResponsive,
} from "@/src/utilities/ipc/leaveGuard"
import { sendEvent } from "@/src/utilities/ipc/sendEvent"

declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string
declare const MAIN_WINDOW_WEBPACK_ENTRY: string

// The app’s windows: creating one, finding the one last created and
// telling whether a message comes from one. Windows report to the menu
// (see src/menu.ts), which therefore imports nothing from here — the
// entry point hands it what File → New Window does (see src/index.ts)

let mainWindowId: null | number = null

/**
 * Have a window ask whether to lose what its view holds before it
 * closes — brought into view first, as it may be minimized or behind
 * another when it is the app quitting that makes it ask (see
 * src/utilities/ipc/leaveGuard.ts)
 * @param window window to ask
 */
export const askBeforeClosing = (window: BrowserWindow): void => {
  if (window.isMinimized() === true) {
    window.restore()
  }
  window.show()
  sendEvent(window, "windowCloseRequested")
}

export const createWindow = async (): Promise<BrowserWindow> => {
  return new Promise((resolve, reject) => {
    const savedGeometry = getConfig("windowGeometry")
    const windowWidth = 800
    const windowHeight = 600
    const mainWindow = new BrowserWindow({
      backgroundColor: "#0f0e19",
      width: savedGeometry?.width ?? windowWidth,
      height: savedGeometry?.height ?? windowHeight,
      x: savedGeometry?.x,
      y: savedGeometry?.y,
      minWidth: windowWidth,
      minHeight: windowHeight,
      show: false,
      titleBarStyle: process.platform === "darwin" ? "hidden" : "default",
      useContentSize: true,
      webPreferences: {
        contextIsolation: true, // default, see https://www.electronjs.org/docs/latest/tutorial/security#3-enable-context-isolation
        // A packaged app has no developer tools, whatever asks for them
        // — the menu only offers them unpackaged (see src/menu.ts)
        devTools: app.isPackaged === false,
        nodeIntegration: false, // default, see https://www.electronjs.org/docs/latest/tutorial/security#3-enable-context-isolation
        nodeIntegrationInWorker: false, // default, see https://www.electronjs.org/docs/latest/tutorial/security#3-enable-context-isolation
        preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
        sandbox: true, // default, see https://www.electronjs.org/docs/latest/tutorial/security#4-enable-process-sandboxing
      },
    })
    mainWindowId = mainWindow.id
    attachContextMenu(mainWindow)
    mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY).catch((error) => {
      reject(error)
    })
    mainWindow.webContents.once("did-finish-load", () => {
      mainWindow.show()
      resolve(mainWindow)
    })
    // The menu is drawn from what the window in front reported (see
    // src/menu.ts) — a page that loads again (a reload while debugging)
    // starts over, and so does the menu with it. The id is read here,
    // as the web contents may be gone by the time the window closes
    const webContentsId = mainWindow.webContents.id
    mainWindow.webContents.on("did-start-navigation", (details) => {
      if (details.isMainFrame === true && details.isSameDocument === false) {
        clearWindowModes(webContentsId, false)
        // Nor is anything left to ask about before the window closes
        // (see src/utilities/ipc/leaveGuard.ts)
        clearLeaveGuard(webContentsId)
      }
    })
    mainWindow.on("enter-full-screen", () => {
      sendEvent(mainWindow, "windowEnteredFullScreen")
    })
    mainWindow.on("leave-full-screen", () => {
      sendEvent(mainWindow, "windowLeftFullScreen")
    })
    // The compositor’s view of keyboard focus, which the renderer cannot
    // read for itself (see src/main/utilities/windowFocus.ts)
    mainWindow.on("focus", () => {
      serveWindow(webContentsId)
      sendEvent(mainWindow, "windowFocusChange", true)
    })
    mainWindow.on("blur", () => {
      sendEvent(mainWindow, "windowFocusChange", false)
    })
    // A renderer that is gone has nothing left to ask about either, so
    // it does not keep the window from closing
    mainWindow.webContents.on("render-process-gone", () => {
      clearLeaveGuard(webContentsId)
    })
    // Neither does a page that no longer answers, which could not ask —
    // for as long as it does not
    mainWindow.on("unresponsive", () => {
      setWindowResponsive(webContentsId, false)
    })
    mainWindow.on("responsive", () => {
      setWindowResponsive(webContentsId, true)
    })
    mainWindow.on("close", (event) => {
      // A view that would lose something is asked first — the window
      // closes once it agrees (see src/utilities/ipc/leaveGuard.ts)
      if (holdWindowClose(webContentsId) === true) {
        event.preventDefault()
        askBeforeClosing(mainWindow)
        return
      }
      clearLeaveGuard(webContentsId)
      clearWindowModes(webContentsId, true)
      const { width, height } = mainWindow.getContentBounds()
      const { x, y } = mainWindow.getBounds()
      setConfig("windowGeometry", { width, height, x, y })
    })
  })
}

export const getMainWindow = (): null | BrowserWindow => {
  if (mainWindowId === null) {
    return null
  }
  // `null` whatever Electron answers for a window that is gone — its
  // types say `null`, which is not relied on
  return BrowserWindow.fromId(mainWindowId) ?? null
}

// The packaged renderer has a real host to compare (see
// src/utilities/rendererProtocol.ts) — a file:// frame has none
// See https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages
export const validateSender = (frame: WebFrameMain) => {
  const frameHost = new URL(frame.url).host
  const mainHost = new URL(MAIN_WINDOW_WEBPACK_ENTRY).host
  if (frameHost === mainHost) {
    return true
  }
  return false
}
