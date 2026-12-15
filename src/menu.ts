import {
  BrowserWindow,
  Menu,
  MenuItemConstructorOptions,
  app,
  systemPreferences,
  webContents,
} from "electron"

import { t } from "i18next"

// Commented out with the language menu below — see src/shared/i18n.ts.
// import { locales, resources } from "@/src/shared/i18n"
// import { getLocale, setLocale } from "@/src/locale"
import {
  Route,
  routes,
  startsGroup,
  verifyBlockIntegrityPath,
} from "@/src/shared/routes"
import { readText } from "@/src/utilities/clipboard"
import { getSenderWebContents } from "@/src/utilities/ipc/handleContext"
import { sendEvent } from "@/src/utilities/ipc/sendEvent"

if (process.platform === "darwin") {
  systemPreferences.setUserDefault(
    "NSDisabledDictationMenuItem",
    "boolean",
    true
  )
  systemPreferences.setUserDefault(
    "NSDisabledCharacterPaletteMenuItem",
    "boolean",
    true
  )
}

// What a window reports so the menu can draw itself: a field taking
// inserts has the focus, the concealed secrets feature is on (see
// src/main/components/ConcealedSecrets.tsx) and its launch terms are
// accepted (see src/main/components/Disclaimer.tsx)
type Mode = "concealedSecretsEnabled" | "insert" | "ready"

// The menu is one for every window while the modes are each window’s
// own, so they are kept per window (by the id of its web contents) and
// the menu is drawn from those of the window it serves — the one that
// took the focus last, so the menu does not go back to its defaults
// when that window loses the focus to another app or to the menu
// itself. Items act on the window focused when they are clicked
const windowModes = new Map<number, Set<Mode>>()

// The window a menu item acts on, or `null` when none has the focus (the
// menu stays usable on macOS with every window closed) — `null` whatever
// Electron answers then, as its types say `null` and are not relied on
const getFocusedWindow = (): null | BrowserWindow => {
  return BrowserWindow.getFocusedWindow() ?? null
}
let menuWindowId: null | number = null

// What File → New Window does, handed over by the entry point before
// the menu is first set (see src/index.ts) — windows report to the menu
// (see src/windows.ts), so the menu imports nothing from them
let newWindowAction: null | (() => void) = null

/**
 * Set what File → New Window does
 * @param action opens a window
 */
export const setNewWindowAction = (action: () => void): void => {
  newWindowAction = action
}

export const setMenu = () => {
  const enabledModes: ReadonlySet<Mode> =
    (menuWindowId === null ? undefined : windowModes.get(menuWindowId)) ??
    new Set()
  const runningMacOS = process.platform === "darwin"
  const debuggingModeEnabled = app.isPackaged === false
  // Whether the window the menu serves takes what the menu sends it —
  // not before its launch terms are accepted (and not when there is no
  // window), so the items that act on a view are disabled until then
  // rather than left to act on what the terms cover
  const ready = enabledModes.has("ready")
  // A File menu item that takes the window to a route, with the shared
  // shortcut letter under the Shift and Command (or Control) modifiers
  const routeItem = (route: Route): MenuItemConstructorOptions => {
    return {
      label: t(route.labelKey),
      accelerator: runningMacOS
        ? `Shift+Command+${route.shortcutKey}`
        : `Shift+Ctrl+${route.shortcutKey}`,
      enabled: ready,
      async click() {
        const focusedWindow = getFocusedWindow()
        if (focusedWindow !== null) {
          sendEvent(focusedWindow, "menuTriggeredRoute", route.to)
        }
      },
    }
  }
  // The language menu is commented out while English is the only locale —
  // restore this block, the imports above and the menu item below to
  // re-enable it (see src/shared/i18n.ts for the kept example language).
  // const chooseLanguageSubmenu: MenuItemConstructorOptions[] = []
  // for (const chooseLanguageSubmenuLocale of locales) {
  //   chooseLanguageSubmenu.push({
  //     label: resources[chooseLanguageSubmenuLocale].label,
  //     type: "checkbox",
  //     checked: chooseLanguageSubmenuLocale === locale ? true : false,
  //     async click() {
  //       await setLocale(chooseLanguageSubmenuLocale)
  //       setMenu()
  //     },
  //   })
  // }
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.getName(),
      submenu: [
        {
          label: `${t("menu.superbacked.about")} ${app.getName()}`,
          enabled: ready,
          async click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuAbout")
            }
          },
        },
        { type: "separator" },
        // About, separator, Settings — the macOS app menu convention
        {
          label: t("menu.superbacked.settings"),
          accelerator: "CommandOrControl+,",
          enabled: ready,
          async click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuSettings")
            }
          },
        },
        { type: "separator", visible: runningMacOS },
        {
          visible: runningMacOS,
          role: "hide",
          label: `${t("menu.superbacked.hide")} ${app.getName()}`,
        },
        { type: "separator" },
        {
          role: "quit",
          label: `${t("menu.superbacked.quit")} ${app.getName()}`,
        },
      ],
    },
    {
      label: t("menu.file.file"),
      submenu: [
        // The routes in their groups — from the shared list (see
        // src/shared/routes.ts), which the start screen renders too. The
        // start screen itself is not listed: every route is one item
        // away from anywhere, and the window has a button for it (see
        // src/main/components/StartScreenButton.tsx)
        ...routes.flatMap((route, index) => {
          const items: MenuItemConstructorOptions[] = []
          if (startsGroup(index) === true) {
            items.push({ type: "separator" })
          }
          items.push(routeItem(route))
          return items
        }),
        { type: "separator" },
        {
          label: t("menu.file.verifyBlockIntegrity"),
          accelerator: runningMacOS ? "Shift+Command+V" : "Shift+Ctrl+V",
          enabled: ready,
          async click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(
                focusedWindow,
                "menuTriggeredRoute",
                verifyBlockIntegrityPath
              )
            }
          },
        },
        { type: "separator" },
        {
          label: `${t("menu.file.newWindow")}`,
          accelerator: runningMacOS ? "Command+N" : "Ctrl+N",
          click() {
            if (newWindowAction !== null) {
              newWindowAction()
            }
          },
        },
        { type: "separator" },
        {
          label: `${t("menu.file.closeWindow")}`,
          accelerator: runningMacOS ? "Command+W" : "Ctrl+W",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              focusedWindow.close()
            }
          },
        },
      ],
    },
    {
      label: t("menu.edit.edit"),
      // Roles route through the native responder chain (macOS
      // performSelector), so the shortcuts work wherever focus sits —
      // text fields, static selections, dialogs — where a custom click
      // through webContents.getFocusedWebContents() silently missed
      // during accelerator dispatch. Roles supply the platform-correct
      // accelerators; translated labels override the built-in ones.
      submenu: [
        {
          role: "undo",
          label: t("menu.edit.undo"),
        },
        {
          role: "redo",
          label: t("menu.edit.redo"),
        },
        { type: "separator" },
        {
          role: "cut",
          label: t("menu.edit.cut"),
        },
        {
          role: "copy",
          label: t("menu.edit.copy"),
        },
        {
          role: "paste",
          label: t("menu.edit.paste"),
        },
        {
          role: "selectAll",
          label: t("menu.edit.selectAll"),
        },
      ],
    },
    {
      label: t("menu.insert.insert"),
      submenu: [
        {
          enabled: enabledModes.has("insert"),
          label: t("menu.insert.bip39Mnemonic"),
          accelerator: runningMacOS ? "Shift+Command+M" : "Shift+Ctrl+M",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuInsert", "mnemonic")
            }
          },
        },
        {
          enabled: enabledModes.has("insert"),
          label: t("menu.insert.bip39Passphrase"),
          accelerator: runningMacOS ? "Shift+Command+P" : "Shift+Ctrl+P",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuInsert", "password")
            }
          },
        },
        {
          enabled: enabledModes.has("insert"),
          label: t("menu.insert.effPassphrase"),
          accelerator: runningMacOS ? "Shift+Command+E" : "Shift+Ctrl+E",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuInsert", "passphrase")
            }
          },
        },
        {
          enabled: enabledModes.has("insert"),
          label: t("menu.insert.scanQrCode"),
          accelerator: runningMacOS ? "Shift+Command+S" : "Shift+Ctrl+S",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuInsert", "scanQrCode")
            }
          },
        },
      ],
    },
    {
      label: t("menu.view.view"),
      submenu: [
        // {
        //   label: t("menu.view.chooseLanguage"),
        //   submenu: chooseLanguageSubmenu,
        // },
        // { type: "separator" },
        // A feature few users need, so it lives here rather than in the
        // window — a choice for the session, so available from any view
        // and named for what pressing it does
        {
          label: t(
            enabledModes.has("concealedSecretsEnabled")
              ? "menu.view.disableConcealedSecrets"
              : "menu.view.enableConcealedSecrets"
          ),
          enabled: ready,
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              sendEvent(focusedWindow, "menuToggleConcealedSecrets")
            }
          },
        },
        { type: "separator" },
        // Shows what the clipboard holds as a QR code, which carries it
        // to a phone or off a computer that is offline. The clipboard is
        // read here, as the item is chosen, and handed to the window:
        // a window that could ask for the clipboard could read it at
        // any time. One that cannot be read is said to be so, and is
        // not taken for an empty one
        {
          label: t("menu.view.showClipboardAsQrCode"),
          enabled: ready,
          async click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow === null) {
              return
            }
            let text: null | string = null
            try {
              text = await readText()
            } catch {
              // Unreadable — wl-clipboard missing on Wayland
            }
            // The window may have closed while the clipboard was read
            if (focusedWindow.isDestroyed() === false) {
              sendEvent(focusedWindow, "menuShowClipboardAsQrCode", text)
            }
          },
        },
        {
          type: "separator",
          visible: debuggingModeEnabled,
        },
        {
          visible: debuggingModeEnabled,
          label: t("menu.view.reload"),
          accelerator: runningMacOS ? "Command+R" : "Ctrl+R",
          click() {
            webContents.getFocusedWebContents()?.reload()
          },
        },
        {
          visible: debuggingModeEnabled,
          label: t("menu.view.toggleDeveloperTools"),
          accelerator: runningMacOS ? "Alt+Command+I" : "Ctrl+Shift+I",
          click() {
            const focusedWindow = getFocusedWindow()
            if (focusedWindow !== null) {
              focusedWindow.webContents.toggleDevTools()
            }
          },
        },
      ],
    },
  ]
  // See https://github.com/electron/electron/issues/39460
  const filteredTemplate = template.map((menu) => {
    if (menu.submenu instanceof Array) {
      return {
        ...menu,
        submenu: menu.submenu.filter((item) => {
          return item.submenu instanceof Array ? true : item.visible !== false
        }),
      }
    } else {
      return menu
    }
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate(filteredTemplate))
}

/**
 * Draw the menu for a window — called when it takes the focus
 * @param webContentsId id of the window’s web contents
 */
export const serveWindow = (webContentsId: number) => {
  if (menuWindowId !== webContentsId) {
    menuWindowId = webContentsId
    setMenu()
  }
}

// Record what the window that invoked the handler reports — the menu is
// drawn again only when the change is to the window it serves
const setSenderModes = (modes: Mode[], enabled: boolean) => {
  const sender = getSenderWebContents()
  if (sender === null) {
    return
  }
  // A window that reports before its focus event arrives is served at
  // once all the same. The window is Electron’s to give, typed `null`
  // when there is none and not relied on to be — hence the optional
  // chain, which takes `undefined` too (see CLAUDE.md)
  if (
    menuWindowId !== sender.id &&
    BrowserWindow.fromWebContents(sender)?.isFocused() === true
  ) {
    serveWindow(sender.id)
  }
  const enabledModes = windowModes.get(sender.id) ?? new Set<Mode>()
  windowModes.set(sender.id, enabledModes)
  let changed = false
  for (const mode of modes) {
    if (enabledModes.has(mode) !== enabled) {
      if (enabled === true) {
        enabledModes.add(mode)
      } else {
        enabledModes.delete(mode)
      }
      changed = true
    }
  }
  if (changed === true && menuWindowId === sender.id) {
    setMenu()
  }
}

export const enableModes = (modes: Mode[]) => {
  setSenderModes(modes, true)
}

export const disableModes = (modes: Mode[]) => {
  setSenderModes(modes, false)
}

/**
 * Forget what a window reported — called when its page loads again,
 * which starts with none of the modes the previous one reported and
 * never sent the messages that would have withdrawn them, and when the
 * window closes
 * @param webContentsId id of the window’s web contents
 * @param closed window is going away, so the menu no longer serves it
 */
export const clearWindowModes = (webContentsId: number, closed: boolean) => {
  const reported = windowModes.delete(webContentsId)
  if (menuWindowId === webContentsId) {
    if (closed === true) {
      menuWindowId = null
    }
    if (reported === true) {
      setMenu()
    }
  }
}

// Right-click menu for editable fields — a subset of the Edit menu
// (cut, copy, paste, select all) with the same roles and labels, no new
// capability (undo/redo and Insert deliberately stay out, and static
// text shows no menu — the Edit menu and its shortcuts still cover
// copying a revealed secret). Electron ships no
// default context menu, so without this right-click does nothing. Built
// at popup time, so labels follow the active language and enabled
// states follow the target through editFlags
export const attachContextMenu = (window: BrowserWindow) => {
  window.webContents.on("context-menu", (_event, params) => {
    const template: MenuItemConstructorOptions[] = []
    if (params.isEditable === true) {
      template.push(
        {
          role: "cut",
          label: t("menu.edit.cut"),
          enabled: params.editFlags.canCut,
        },
        {
          role: "copy",
          label: t("menu.edit.copy"),
          enabled: params.editFlags.canCopy,
        },
        {
          role: "paste",
          label: t("menu.edit.paste"),
          enabled: params.editFlags.canPaste,
        },
        {
          role: "selectAll",
          label: t("menu.edit.selectAll"),
          enabled: params.editFlags.canSelectAll,
        }
      )
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window })
    }
  })
}
