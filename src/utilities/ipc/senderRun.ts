import { getSenderWebContents } from "@/src/utilities/ipc/handleContext"

// Work a window started and may stop: a handler runs it with a signal,
// which a later call from the same window aborts — and so does the
// window going away (closed or reloaded), as nothing is left to stop
// the work or to show what it made. One run per window at a time, which
// is all archive creation and restoration need (see
// src/registerHandlers.ts) — a window that starts another stops the one
// it had, which stays here until it has cleaned up after itself
interface Run {
  controller: AbortController
  // Settles once the work has stopped and cleaned up after itself
  settled: Promise<void>
  webContentsId: number
}

const runs = new Set<Run>()

const abortRuns = (webContentsId: number) => {
  for (const run of runs) {
    if (run.webContentsId === webContentsId) {
      run.controller.abort()
    }
  }
}

/**
 * Run work for the window that invoked the handler
 * @param work work to do, stopping when its signal aborts
 * @returns what the work returns
 */
export const runForSender = async <T>(
  work: (signal: AbortSignal) => Promise<T>
): Promise<T> => {
  const webContents = getSenderWebContents()
  if (webContents === null) {
    throw new Error("Could not get sender")
  }
  const controller = new AbortController()
  const abort = () => {
    controller.abort()
  }
  const abortOnNavigation = (details: {
    isMainFrame: boolean
    isSameDocument: boolean
  }) => {
    if (details.isMainFrame === true && details.isSameDocument === false) {
      abort()
    }
  }
  abortRuns(webContents.id)
  const result = work(controller.signal)
  const run: Run = {
    controller: controller,
    settled: result.then(
      () => {},
      () => {}
    ),
    webContentsId: webContents.id,
  }
  runs.add(run)
  webContents.once("destroyed", abort)
  webContents.on("did-start-navigation", abortOnNavigation)
  try {
    return await result
  } finally {
    runs.delete(run)
    if (webContents.isDestroyed() === false) {
      webContents.off("destroyed", abort)
      webContents.off("did-start-navigation", abortOnNavigation)
    }
  }
}

/**
 * Stop the work under way for the window that invoked the handler, when
 * there is any
 */
export const cancelSenderRun = (): void => {
  const webContents = getSenderWebContents()
  if (webContents !== null) {
    abortRuns(webContents.id)
  }
}

/**
 * Stop the work under way for every window — called before the app
 * quits, which must wait for the work to remove what it was writing
 * @returns promise settling once all work has stopped, or `null` when
 * none is under way
 */
export const stopSenderRuns = (): null | Promise<void> => {
  if (runs.size === 0) {
    return null
  }
  const settled = [...runs].map((run) => {
    run.controller.abort()
    return run.settled
  })
  return Promise.all(settled).then(() => {})
}
