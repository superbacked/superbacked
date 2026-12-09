import {
  NotificationData,
  notifications,
  notificationsStore,
} from "@mantine/notifications"

// A slot holds one notification at a time, for what is said again or
// said anew while the one before may still be showing (a second file
// refused, a print cancelled). The slot’s name is the notification’s
// id. What is said while the slot is empty is shown like any other
// notification, and what is said while it is taken is said in place of
// what shows — the notification stays where it is and says something
// else, with two things Mantine’s own update leaves out:
//
// - a sign: it comes in again the way Mantine brings a notification in
//   (see the keyframes in src/main/App.tsx), so that what is said
//   twice over is seen to be said again
// - its time anew: Mantine starts a notification’s time when it shows
//   and again only when the time it is given changes, so the time
//   given differs by a millisecond from one showing to the next
//
// Both turn on the same count, as an animation starts again only when
// its name changes too

// Every notification that can be said again while it shows has a slot,
// so that all of them are said again the same way — one that has none
// would stack, or would not be said again at all under an id of its
// own. The slots of what more than one view says are named here
export const archiveCreatedNotificationSlot = "archiveCreated"
export const archiveRestoredNotificationSlot = "archiveRestored"

// The time Mantine gives a notification by default, in milliseconds
const autoCloseMs = 4000

// The time and the curve are those Mantine brings a notification in
// with — in one go, as the curve is what swings it past where it rests
// and back
const again = (name: "a" | "b"): string => {
  return `sb-notification-again-${name} 250ms cubic-bezier(.51,.3,0,1.21)`
}

let shown = 0

/**
 * Hide what a slot shows, if anything
 * @param slot slot’s name
 */
export const hideNotificationSlot = (slot: string) => {
  notifications.hide(slot)
}

/**
 * Show a notification in a slot, in place of the one showing there if
 * any
 * @param slot slot’s name
 * @param data notification to show, whose id is the slot’s
 */
export const showInNotificationSlot = (
  slot: string,
  data: NotificationData
) => {
  shown += 1
  const parity = shown % 2
  const autoClose =
    data.autoClose === false
      ? false
      : (typeof data.autoClose === "number" ? data.autoClose : autoCloseMs) +
        parity
  const state = notificationsStore.getState()
  const taken = [...state.notifications, ...state.queue].some((item) => {
    return item.id === slot
  })
  if (taken === false) {
    notifications.show({ ...data, autoClose: autoClose, id: slot })
    return
  }
  // Put in the place of the one showing whole, so that nothing of it
  // stays on (Mantine’s update keeps what the next does not set — a
  // notification without a close button would hand that down)
  const next: NotificationData = {
    ...data,
    autoClose: autoClose,
    id: slot,
    style: { animation: again(parity === 0 ? "a" : "b") },
  }
  notifications.updateState(notificationsStore, (current) => {
    return current.map((item) => {
      return item.id === slot ? next : item
    })
  })
}
