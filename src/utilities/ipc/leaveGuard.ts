import { BrowserWindow, app } from "electron"

import { getSenderWebContents } from "@/src/utilities/ipc/handleContext"

// Closing a window or quitting the app discards the view like leaving
// it does, so a window whose view would lose something (see
// useLeavePrompt in src/main/components/MenuEvents.tsx) is asked first:
// its close is held, the window asks, and its answer either closes it
// or lets it be. Only when the user is the one closing — a system that
// shuts down or ends the session is never kept waiting for an answer

// How long a shutdown or session end that was announced counts — one
// that was called off (another app refused it) must not leave windows
// closing without asking for the rest of the session
const sessionEndingDuration = 60 * 1000

// Windows that would lose something, by the id of their web contents
const guarded = new Set<number>()
// Windows whose answer was to close, let through the next time
const confirmed = new Set<number>()
// Windows that are asking, each with whether it is the app quitting
// that made it ask — which resumes once the window agrees
const asking = new Map<number, boolean>()
let sessionEndingAt: null | number = null

const isSessionEnding = (): boolean => {
  return (
    sessionEndingAt !== null &&
    Date.now() - sessionEndingAt < sessionEndingDuration
  )
}

// Windows whose page no longer answers — one that cannot ask is not
// kept from closing, and asks again once it answers
const unresponsive = new Set<number>()

const asks = (webContentsId: number): boolean => {
  return (
    guarded.has(webContentsId) === true &&
    confirmed.has(webContentsId) === false &&
    unresponsive.has(webContentsId) === false
  )
}

/**
 * Record whether a window’s page answers
 * @param webContentsId id of the window’s web contents
 * @param responsive page answers
 */
export const setWindowResponsive = (
  webContentsId: number,
  responsive: boolean
): void => {
  if (responsive === true) {
    unresponsive.delete(webContentsId)
  } else {
    unresponsive.add(webContentsId)
  }
}

/**
 * Record whether the window that invoked the handler would lose
 * something by closing
 * @param active window would lose something
 */
export const setLeaveGuard = (active: boolean): void => {
  const sender = getSenderWebContents()
  if (sender === null) {
    return
  }
  if (active === true) {
    guarded.add(sender.id)
  } else {
    guarded.delete(sender.id)
  }
}

/**
 * Tell whether a window’s close is to be held while the window asks —
 * and note, when it is, that the window is asking
 * @param webContentsId id of the window’s web contents
 * @returns `true` when the window is to ask first
 */
export const holdWindowClose = (webContentsId: number): boolean => {
  if (isSessionEnding() === true || asks(webContentsId) === false) {
    return false
  }
  // Kept when the window is already asking because the app is quitting
  // (see holdQuit below), so its answer still resumes the quit
  asking.set(webContentsId, asking.get(webContentsId) === true)
  return true
}

/**
 * Tell whether the app’s quit is to be held while a window asks — and
 * note, when it is, that the window is asking. Quitting closes every
 * window, so it is held before any closes: declining then leaves them
 * all as they were, the ones with nothing to lose included. One window
 * asks at a time, the one in front first — the quit is tried again
 * each time one agrees, and goes through once none is left to ask
 * @returns window that is to ask first, or `null` when the quit goes on
 */
export const holdQuit = (): null | BrowserWindow => {
  if (isSessionEnding() === true) {
    return null
  }
  const windows = BrowserWindow.getAllWindows().filter((window) => {
    return asks(window.webContents.id) === true
  })
  const window =
    windows.find((candidate) => {
      return candidate.isFocused() === true
    }) ?? windows[0]
  if (window === undefined) {
    return null
  }
  asking.set(window.webContents.id, true)
  return window
}

/**
 * Close the window that invoked the handler, its user having agreed to
 * lose what it held — or go on quitting, when that is what closed it
 */
export const confirmWindowClose = (): void => {
  const sender = getSenderWebContents()
  if (sender === null) {
    return
  }
  const quitting = asking.get(sender.id) === true
  asking.delete(sender.id)
  confirmed.add(sender.id)
  if (quitting === true) {
    app.quit()
  } else {
    BrowserWindow.fromWebContents(sender)?.close()
  }
}

/**
 * Let the window that invoked the handler be, its user having declined
 * or moved on — a quit that closed it is called off with it
 */
export const cancelWindowClose = (): void => {
  const sender = getSenderWebContents()
  if (sender !== null) {
    asking.delete(sender.id)
  }
  // A window that agreed and is still open (the quit stopped before
  // reaching it) asks again the next time
  confirmed.clear()
}

/**
 * Forget a window — called when its page loads again or its renderer is
 * gone, neither of which leaves anything to ask about or anyone to ask,
 * and when the window closes
 * @param webContentsId id of the window’s web contents
 */
export const clearLeaveGuard = (webContentsId: number): void => {
  // A quit that was waiting on this window’s answer goes no further, so
  // the windows that agreed to it and are still open ask again the next
  // time
  if (asking.get(webContentsId) === true) {
    confirmed.clear()
  }
  guarded.delete(webContentsId)
  confirmed.delete(webContentsId)
  unresponsive.delete(webContentsId)
  asking.delete(webContentsId)
}

/**
 * Note that the system is shutting down or ending the session — no
 * window holds its close for a while from then on
 */
export const noteSessionEnding = (): void => {
  sessionEndingAt = Date.now()
}
