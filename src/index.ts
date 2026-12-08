import {
  BrowserWindow,
  WebFrameMain,
  app,
  ipcMain,
  powerMonitor,
  protocol,
  session,
} from "electron"
import { readFile } from "fs/promises"
import { join } from "path"
import { URL } from "url"

import { Option as CommanderOption, program as cli } from "commander"

import { createArchiveAction, restoreArchiveAction } from "@/src/cli/archive"
import {
  deriveBitcoinWalletAction,
  parseAddresses,
} from "@/src/cli/deriveBitcoinWallet"
import {
  derivePasswordAction,
  parseClear,
  parseLength,
} from "@/src/cli/derivePassword"
import { provisionYubikeyAction } from "@/src/cli/provisionYubikey"
import { bold } from "@/src/cli/utilities/style"
import { setLocale as setLocaleI18n } from "@/src/i18n"
import {
  attachContextMenu,
  clearWindowModes,
  serveWindow,
  setMenu,
} from "@/src/menu"
import { registerHandlers, registerSyncHandlers } from "@/src/registerHandlers"
import { defaultClipboardClearSeconds } from "@/src/shared/clipboardClearSeconds"
import { Locale, defaultLocale, locales } from "@/src/shared/i18n"
import { get as getConfig, set as setConfig } from "@/src/utilities/config"
import {
  clearLeaveGuard,
  holdQuit,
  holdWindowClose,
  noteSessionEnding,
  setWindowResponsive,
} from "@/src/utilities/ipc/leaveGuard"
import { stopSenderRuns } from "@/src/utilities/ipc/senderRun"
import { sendEvent } from "@/src/utilities/ipc/sendEvent"
import { matchesUrlOrigin } from "@/src/utilities/matchesUrlOrigin"
import { isPermissionAllowed } from "@/src/utilities/permissions"
import {
  isRendererUrl,
  rendererScheme,
  resolveRendererFile,
} from "@/src/utilities/rendererProtocol"
import sleep from "@/src/utilities/sleep"
import { isSuperbackedOs } from "@/src/utilities/superbackedOs"

declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string
declare const MAIN_WINDOW_WEBPACK_ENTRY: string

// How long quitting waits for archive work to stop and clean up after
// itself, in milliseconds
const quitWaitDuration = 5000

// #if process.env.ENV === "production"
// The renderer’s scheme (see src/utilities/rendererProtocol.ts) must be
// declared before ready: standard so relative URLs in the bundle resolve
// and the origin behaves like a web one, secure so the pages count as a
// secure context, fetch so the pages can request their own assets.
// See https://www.electronjs.org/docs/latest/tutorial/security#18-avoid-usage-of-the-file-protocol-and-prefer-usage-of-custom-protocols
protocol.registerSchemesAsPrivileged([
  {
    privileges: { secure: true, standard: true, supportFetchAPI: true },
    scheme: rendererScheme,
  },
])
// #endif

// Electron’s asar filesystem shim constructs fs.Stats (DEP0180), spilling
// deprecation warnings into command-line interface output — suppress them
// in packaged builds only, so development keeps surfacing them
if (app.isPackaged) {
  process.noDeprecation = true
}

// KDE Plasma’s “Application menus daemon” owns the D-Bus menu registrar
// (com.canonical.AppMenu.Registrar), so Electron exports the menu to it
// and drops the in-window bar — but Plasma never shows a menu exported
// by an Xwayland window (see electron/electron#34335), leaving the app
// with no menu and no menu shortcuts at all on a Plasma Wayland session.
// Electron reads this variable when the menu is set (see
// ShouldUseGlobalMenuBar in shell/browser/ui/x/x_window_utils.cc), so
// setting it here holds on every launch path and keeps the bar in the
// window on every Linux desktop — which is where native Wayland, having
// no global menu path, already puts it
if (process.platform === "linux") {
  process.env.ELECTRON_FORCE_WINDOW_MENU_BAR = "1"
}

// Superbacked OS is Wayland-only and every bundled app pins Wayland: the
// desktop entry sets ELECTRON_OZONE_PLATFORM_HINT, but a terminal launch
// inherits the session’s DISPLAY and Chromium would reach for Xwayland,
// whose clients share one flat trust domain — so the pin is applied from
// inside as well and holds on every launch path (elsewhere the platform
// stays Chromium’s choice, as X11-only desktops must keep working)
if (isSuperbackedOs()) {
  app.commandLine.appendSwitch("ozone-platform", "wayland")
  // Chromium logs an error whenever native Vulkan is requested on
  // Wayland, then carries on. The request comes from WebGPU’s
  // Vulkan-via-GL interop — enabled by GL rendering itself, with no
  // feature flag, and off only when WebGPU is pointed at the OpenGL ES
  // adapter (see GetWebGPUOnVulkanViaGLInterop in Chromium’s
  // gpu/config/gpu_util.cc). The app uses no WebGPU, so nothing
  // changes but the log line
  app.commandLine.appendSwitch("use-webgpu-adapter", "opengles")
  // The AppArmor profile denies the accessibility bus (see
  // superbacked-os-bootstrap-assets/apparmor/superbacked for why), so
  // Chromium’s AT-SPI bridge is switched off instead of failing the
  // handshake with a warning on every launch. NO_AT_BRIDGE is no lever
  // in Electron — Chromium sets it for GTK and unsets it before its
  // own bridge — but this variable is consulted first, when the first
  // window’s accessibility tree is created, long after this script
  // (see ShouldEnableAccessibility in Chromium’s
  // ui/accessibility/platform/atk_util_auralinux.cc)
  process.env.GNOME_ACCESSIBILITY = "0"
}

app.setName("Superbacked")

cli.name("superbacked")
cli.version(app.getVersion(), "--version", "output version")

cli.helpOption("-h, --help", "display help")

// Root so one flag serves every command, the way the Settings toggle
// serves the app — creation and derivation stretch at the paranoid
// profile and restoration trials it (see src/shared/kdfProfiles.ts)
cli.option(
  "--paranoid",
  "harden key derivation (requires at least 1 GiB of memory and --paranoid to restore or derive again)"
)

// Shipped as create-standalone-archive and restore-standalone-archive —
// both names stay declared, hidden from help, so existing scripts keep
// working. A deprecated name prints a warning first — to stderr, so the
// path scripts read from stdout is unchanged
const archiveCommands: {
  create: string
  restore: string
  deprecated: boolean
}[] = [
  { create: "create-archive", restore: "restore-archive", deprecated: false },
  {
    create: "create-standalone-archive",
    restore: "restore-standalone-archive",
    deprecated: true,
  },
]

const warnDeprecated = (name: string, replacement: string) => {
  return () => {
    // A blank line separates the warning from the prompt that follows
    console.error(
      `${bold(`Warning: ${name} is deprecated — use ${replacement} instead`)}\n`
    )
  }
}

for (const command of archiveCommands) {
  const createArchive = cli
    .command(command.create, { hidden: command.deprecated })
    .description("create archive")
    .argument("<path...>", "one or more files or directories to encrypt")
    .requiredOption(
      "-o, --output <archive>",
      "archive path (.superbacked appended if absent)"
    )
    .option(
      "--allow-weak-passphrase",
      "allow weak passphrase without confirmation (dangerous)"
    )
    .option("-f, --force", "overwrite archive if it already exists")
    .addOption(
      new CommanderOption("-s, --slot <slot>", "challenge-response slot")
        .choices(["1", "2"])
        .default("2")
    )
    .option(
      "--yubikey",
      "protect archive with YubiKey (restoring requires a YubiKey provisioned with the same challenge-response secret)"
    )
    .action(createArchiveAction)
  if (command.deprecated === true) {
    createArchive.hook(
      "preAction",
      warnDeprecated(command.create, "create-archive")
    )
  }

  const restoreArchive = cli
    .command(command.restore, { hidden: command.deprecated })
    .description("restore archive")
    .argument("<archive>", "archive path")
    .requiredOption(
      "-o, --output <directory>",
      "directory archive is extracted to"
    )
    .addOption(
      new CommanderOption("-s, --slot <slot>", "challenge-response slot")
        .choices(["1", "2"])
        .default("2")
    )
    .option("--yubikey", "restore archive protected with YubiKey")
    .action(restoreArchiveAction)
  if (command.deprecated === true) {
    restoreArchive.hook(
      "preAction",
      warnDeprecated(command.restore, "restore-archive")
    )
  }
}

cli
  .command("provision-yubikey")
  .description("provision YubiKey slot with challenge-response secret")
  .option("-g, --generate", "generate and print challenge-response secret")
  .addOption(
    new CommanderOption("-s, --slot <slot>", "slot to provision")
      .choices(["1", "2"])
      .default("2")
  )
  .option("--no-touch", "compute responses without touch (weaker)")
  .action(provisionYubikeyAction)

cli
  .command("derive-bitcoin-wallet")
  .description(
    "derive Bitcoin wallet from master passphrase and YubiKey, printing its extended public key"
  )
  .argument(
    "[label]",
    "memorized label (for example hotwallet), prompted when omitted"
  )
  .option(
    "--addresses <count>",
    "print first receive addresses",
    parseAddresses
  )
  .option(
    "--allow-weak-passphrase",
    "allow weak master passphrase without confirmation (dangerous)"
  )
  .option(
    "--clear <seconds>",
    "seconds before revealed secret is cleared from clipboard",
    parseClear,
    defaultClipboardClearSeconds
  )
  .option(
    "--confirm-passphrase",
    "confirm master passphrase (recommended when creating wallets)"
  )
  .addOption(
    new CommanderOption(
      "--derivation-version <version>",
      "derivation scheme version"
    )
      .choices(["1"])
      .default("1")
  )
  .option(
    "-p, --print",
    "print revealed secret instead of copying it to clipboard"
  )
  .addOption(
    new CommanderOption(
      "--reveal <secret>",
      "copy mnemonic or extended private key to clipboard"
    ).choices(["mnemonic", "zprv"])
  )
  .addOption(
    new CommanderOption("-s, --slot <slot>", "challenge-response slot")
      .choices(["1", "2"])
      .default("2")
  )
  .addOption(
    new CommanderOption("--words <words>", "mnemonic length in words")
      .choices(["12", "24"])
      .default("24")
  )
  .action(deriveBitcoinWalletAction)

cli
  .command("derive-password")
  .description("derive password from master passphrase and YubiKey")
  .argument(
    "[label]",
    "memorized label (for example github or proton), prompted when omitted"
  )
  .option(
    "--allow-weak-passphrase",
    "allow weak master passphrase without confirmation (dangerous)"
  )
  .option(
    "--clear <seconds>",
    "seconds before copied password is cleared from clipboard",
    parseClear,
    defaultClipboardClearSeconds
  )
  .option(
    "--confirm-passphrase",
    "confirm master passphrase (recommended when creating passwords)"
  )
  .addOption(
    new CommanderOption(
      "--derivation-version <version>",
      "derivation scheme version"
    )
      .choices(["1"])
      .default("1")
  )
  .option("-l, --length <length>", "password length", parseLength, 16)
  .option("-p, --print", "print password instead of copying it to clipboard")
  .addOption(
    new CommanderOption("-s, --slot <slot>", "challenge-response slot")
      .choices(["1", "2"])
      .default("2")
  )
  .action(derivePasswordAction)

// See https://www.electronjs.org/docs/latest/tutorial/security#13-disable-or-limit-navigation
app.on("web-contents-created", (_event, contents) => {
  contents.on("will-navigate", (event) => {
    event.preventDefault()
  })
})

// See https://www.electronjs.org/docs/latest/tutorial/security#14-disable-or-limit-creation-of-new-windows
app.on("web-contents-created", (_event, contents) => {
  contents.setWindowOpenHandler(() => {
    return { action: "deny" }
  })
})

export let locale: Locale = defaultLocale

const preferredSystemLanguages = app.getPreferredSystemLanguages()
const preferredLanguage = preferredSystemLanguages[0]
if (preferredLanguage !== undefined && preferredLanguage !== "") {
  const systemLocale = preferredLanguage.split("-")[0] as Locale
  if (locales.includes(systemLocale)) {
    locale = systemLocale
  }
}

await setLocaleI18n(locale)

export const setLocale = async (updatedLocale: Locale) => {
  locale = updatedLocale
  await setLocaleI18n(updatedLocale)
  const windows = BrowserWindow.getAllWindows()
  for (const window of windows) {
    sendEvent(window, "systemLocaleChange", updatedLocale)
  }
}

let mainWindowId: null | number = null

// Have a window ask whether to lose what its view holds before it
// closes — brought into view first, as it may be minimized or behind
// another when it is the app quitting that makes it ask (see
// src/utilities/ipc/leaveGuard.ts)
const askBeforeClosing = (window: BrowserWindow) => {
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

// Run Electron app
cli.option("--no-sandbox", "disable sandbox").action(() => {
  // The flag belongs to the commands — the app follows the persisted
  // kdfProfile setting (see src/utilities/config.ts) — so a launch
  // without a command refuses it rather than discarding it silently
  if (cli.opts().paranoid === true) {
    console.error("Error: --paranoid requires a command")
    process.exit(1)
  }

  setMenu()

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow()
    }
  })

  app.on("ready", async () => {
    // A system that shuts down is never kept waiting for a window to
    // ask before closing (see src/utilities/ipc/leaveGuard.ts) —
    // listened for here, as the power monitor needs the app ready
    powerMonitor.on("shutdown", noteSessionEnding)
    // Disable DNS-over-HTTPS (disables extraneous bootstrap requests that trigger Little Snitch warnings)
    app.configureHostResolver({
      secureDnsMode: "off",
    })
    // #if process.env.ENV === "production"
    // Serve the renderer bundle (.webpack/renderer, beside this bundle in
    // app.asar) from its own origin. Only files inside the bundle with an
    // extension it ships are served, read through fs so no file:// request
    // exists for a page to ride on; everything else is not found. Pages
    // carry the Content Security Policy as a header. With the file
    // protocol fuse off (see builder.config.ts) a page from this origin
    // cannot read the filesystem at all.
    const rendererPath = join(__dirname, "../renderer")
    protocol.handle(rendererScheme, async (request) => {
      const file = resolveRendererFile(rendererPath, request.url)
      if (file === null) {
        return new Response(null, { status: 404 })
      }
      try {
        const body = await readFile(file.path)
        return new Response(new Uint8Array(body), { headers: file.headers })
      } catch {
        return new Response(null, { status: 404 })
      }
    })
    // #endif
    // Limit networking to trusted URLs — registered before any window loads
    // so every page (including the main window) goes through the filter.
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      const allowed =
        // #if process.env.ENV === "development"
        matchesUrlOrigin(details.url, "http://localhost:3000") ||
        matchesUrlOrigin(details.url, "ws://localhost:3000") ||
        // #endif
        // #if process.env.ENV === "production"
        isRendererUrl(details.url) ||
        // #endif
        /^devtools:\/\//.test(details.url)
      callback({ cancel: !allowed })
    })
    // Permissions default to granted for any page that asks. Only our own
    // renderer can ask here, and it gets exactly what it uses (see
    // src/utilities/permissions.ts); the check handler answers the
    // synchronous queries (device enumeration, clipboard checks) from the
    // same table.
    // See https://www.electronjs.org/docs/latest/tutorial/security#5-handle-session-permission-requests-from-remote-content
    session.defaultSession.setPermissionRequestHandler(
      (webContents, permission, callback, details) => {
        const mediaTypes =
          "mediaTypes" in details ? (details.mediaTypes ?? []) : []
        callback(
          validateSender(webContents.mainFrame) === true &&
            isPermissionAllowed(permission, mediaTypes)
        )
      }
    )
    session.defaultSession.setPermissionCheckHandler(
      (webContents, permission, _requestingOrigin, details) => {
        if (webContents === null) {
          return false
        }
        const mediaTypes =
          details.mediaType === undefined ? [] : [details.mediaType]
        return (
          validateSender(webContents.mainFrame) === true &&
          isPermissionAllowed(permission, mediaTypes)
        )
      }
    )
    await createWindow()
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })

  // Quitting closes every window, so it is held before any closes while
  // a window that would lose something asks — its answer resumes the
  // quit or calls it off with every window still open (see
  // src/utilities/ipc/leaveGuard.ts)
  let waitedForRuns = false
  app.on("before-quit", (event) => {
    const window = holdQuit()
    if (window !== null) {
      event.preventDefault()
      // A quit that is held may be called off, and the next one waits
      // for archive work like any other (see below)
      waitedForRuns = false
      askBeforeClosing(window)
    }
  })

  // An archive being written is stopped and removed before the app is
  // gone — quitting waits for that, then goes on (see
  // src/utilities/ipc/senderRun.ts). Not for long, and once for each
  // quit: work that cannot be stopped where it stands (a passphrase
  // being stretched, a YubiKey awaiting touch) must not keep an app
  // without windows alive
  app.on("will-quit", (event) => {
    const stopped = waitedForRuns === true ? null : stopSenderRuns()
    if (stopped !== null) {
      waitedForRuns = true
      event.preventDefault()
      void Promise.race([stopped, sleep(quitWaitDuration)]).then(() => {
        app.quit()
      })
    }
  })

  ipcMain.on("newWindow", async () => {
    await createWindow()
  })

  registerSyncHandlers()
  registerHandlers()
})

// Subcommands never open a window, but Electron still boots Chromium in
// the background, whose GPU process can spill errors into interactive
// prompts (for example Chromium’s Wayland/Vulkan complaint, silenced
// above on Superbacked OS but not elsewhere) — drop GPU work and
// non-fatal Chromium logging before any subcommand runs (parsing is
// synchronous, so the switches land before Chromium is ready)
cli.hook("preSubcommand", () => {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch("disable-gpu")
  // The GPU process starts even with the GPU disabled (it hosts the
  // display compositor) and enumerates hardware video codecs on the way
  // up — on hardware without a matching libva driver the VA-API probe
  // itself logs an error (vaInitialize failed). Subcommands decode no
  // media, so the probes are skipped outright
  app.commandLine.appendSwitch("disable-accelerated-video-decode")
  app.commandLine.appendSwitch("disable-accelerated-video-encode")
  // log-level only takes effect alongside enable-logging (whose stderr
  // value also keeps Chromium from considering log files)
  app.commandLine.appendSwitch("enable-logging", "stderr")
  app.commandLine.appendSwitch("log-level", "3")
  // Chromium catches SIGINT and SIGTERM and shuts down cleanly with exit
  // code 0, so an interrupted prompt reads as success to the shell —
  // pipefail sees nothing and bash continues the script, treating the
  // interrupt as handled. Exit with the shell convention for
  // death-by-signal (128 + signal number) instead; terminal echo is
  // restored by the prompt guard on any exit path (see
  // src/cli/utilities/readPassphrase.ts). Registration must wait for
  // ready: the last sigaction installed wins, Chromium's shutdown
  // detector installs its own during browser main loop startup, and
  // libuv installs the process-level handler only when the first
  // listener for a signal is added — registering here at parse time
  // would be silently overwritten moments later
  void app.whenReady().then(() => {
    process.on("SIGINT", () => process.exit(130))
    process.on("SIGTERM", () => process.exit(143))
  })
})

cli.parse()
