import { IpcMainEvent, ipcMain } from "electron"

import { IpcSyncHandlers } from "@/src/registerHandlers"
import { runWithHandleContext } from "@/src/utilities/ipc/handleContext"
import { validateSender } from "@/src/windows"

// Extract channel names from IpcSyncHandlers
type HandleSyncChannel = keyof IpcSyncHandlers

// Extract handler signature for a specific channel
type SyncHandler<Channel extends HandleSyncChannel> = IpcSyncHandlers[Channel]

// Extract parameters from handler
type SyncHandlerParams<Channel extends HandleSyncChannel> =
  SyncHandler<Channel> extends (...args: infer Params) => unknown
    ? Params
    : never

/**
 * Type-safe handleSync utility for main process synchronous IPC handler registration.
 * Automatically validates channel names, parameter types, and sender.
 * Wraps ipcMain.on with type inference and security validation for synchronous (sendSync) calls.
 *
 * @example
 * handleSync("getLocale", () => {
 *   return locale
 * })
 *
 * @example
 * handleSync("generateMnemonic", (...args) => {
 *   return generateMnemonic(...args)
 * })
 */
export function handleSync<Channel extends HandleSyncChannel>(
  channel: Channel,
  handler: (...args: SyncHandlerParams<Channel>) => unknown
): void {
  ipcMain.on(channel as string, (event: IpcMainEvent, ...args: unknown[]) => {
    // A frame with no sender frame left is refused too (see
    // src/utilities/ipc/handle.ts)
    if (
      event.senderFrame === null ||
      validateSender(event.senderFrame) !== true
    ) {
      throw new Error("Wrong sender")
    }
    // Run knowing who asks, as awaited handlers are — a handler would
    // otherwise answer for the window created last (see
    // src/handlers/isWindowFocused.ts)
    event.returnValue = runWithHandleContext({ event: event }, () =>
      handler(...(args as SyncHandlerParams<Channel>))
    )
  })
}
