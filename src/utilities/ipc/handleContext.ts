import {
  BrowserWindow,
  IpcMainEvent,
  IpcMainInvokeEvent,
  WebContents,
} from "electron"
import { AsyncLocalStorage } from "node:async_hooks"

// The call a handler is answering, whichever way it was made — awaited
// (see src/utilities/ipc/handle.ts) or answered at once (see
// src/utilities/ipc/handleSync.ts)
interface HandleContext {
  event: IpcMainEvent | IpcMainInvokeEvent
}

const storage = new AsyncLocalStorage<HandleContext>()

export const runWithHandleContext = <T>(
  context: HandleContext,
  fn: () => T
): T => {
  return storage.run(context, fn)
}

export const getSenderWindow = (): null | BrowserWindow => {
  const context = storage.getStore()
  if (context === undefined) {
    return null
  }
  // `null` whatever Electron answers for web contents with no window —
  // its types say `null`, which is not relied on
  return BrowserWindow.fromWebContents(context.event.sender) ?? null
}

export const getSenderWebContents = (): null | WebContents => {
  const context = storage.getStore()
  if (context === undefined) {
    return null
  }
  return context.event.sender
}
