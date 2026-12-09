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
// - its time anew
//
// The time a notification shows for is kept here, not by Mantine, whose
// own count does not hold up to a notification that changes in place:
// it starts one as the notification shows and another as the pointer
// leaves it, without ending the first when the pointer was on the
// notification all along (it was, for one that takes the place of the
// one whose button was just clicked) — and the first then hides
// whatever shows under that id when it runs out, a notification that
// was to stay included (a print started again right after one was
// cancelled). So Mantine is told every notification stays, and the
// slot hides it when its time is up

// Every notification that can be said again while it shows has a slot,
// so that all of them are said again the same way — one that has none
// would stack, or would not be said again at all under an id of its
// own. The slots of what more than one view says are named here
export const archiveCreatedNotificationSlot = "archiveCreated"
export const archiveRestoredNotificationSlot = "archiveRestored"

// Where a notification sits above the window’s bottom edge (Mantine’s
// md spacing) and how tall one line of it is — its close button, 28,
// with the padding above and below it, 10 each — in pixels. Every
// notification is at least that tall, one without a close button
// included (see the Notification theme entry in src/main/App.tsx), so
// that what shows beside them can be centered on them (see
// src/main/components/ActionBadge.tsx)
export const notificationOffset = 16
export const notificationHeight = 48

// The time a notification shows for unless it says otherwise, in
// milliseconds — Mantine’s own default, which it keeps to itself (the
// time is a prop of its component, on record nowhere a slot could read
// it from), so it is set here and handed to Mantine too (see
// src/main/App.tsx): one figure, whoever counts
export const notificationAutoCloseMs = 4000

// The time and the curve are those Mantine brings a notification in
// with — in one go, as the curve is what swings it past where it rests
// and back. Two names for the same keyframes, taken in turn, as an
// animation starts again only when its name changes
const again = (name: "a" | "b"): string => {
  return `sb-notification-again-${name} 250ms cubic-bezier(.51,.3,0,1.21)`
}

let shown = 0

// The time each slot’s notification has left, running
const timers = new Map<string, number>()

// The slots whose notification the pointer is on — its time does not
// run meanwhile, as Mantine’s does not
const hovered = new Set<string>()

const stopTimer = (slot: string) => {
  window.clearTimeout(timers.get(slot))
  timers.delete(slot)
}

const startTimer = (slot: string, duration: number) => {
  stopTimer(slot)
  timers.set(
    slot,
    window.setTimeout(() => {
      timers.delete(slot)
      notifications.hide(slot)
    }, duration)
  )
}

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
  const duration =
    data.autoClose === false
      ? null
      : typeof data.autoClose === "number"
        ? data.autoClose
        : notificationAutoCloseMs
  const state = notificationsStore.getState()
  const taken = [...state.notifications, ...state.queue].some((item) => {
    return item.id === slot
  })
  const next: NotificationData = {
    ...data,
    autoClose: false,
    id: slot,
    // However the notification goes — its time is up, its close button,
    // the slot hidden — nothing of it is left running
    onClose: (closed) => {
      stopTimer(slot)
      hovered.delete(slot)
      data.onClose?.(closed)
    },
    // The pointer’s events, as Mantine takes the mouse’s for its own
    // count
    onPointerEnter: () => {
      hovered.add(slot)
      stopTimer(slot)
    },
    onPointerLeave: () => {
      hovered.delete(slot)
      if (duration !== null) {
        startTimer(slot, duration)
      }
    },
    // The sign, for one said in place of another only — one shown
    // while the slot is empty comes in as Mantine brings it in
    style:
      taken === true
        ? { animation: again(shown % 2 === 0 ? "a" : "b") }
        : undefined,
  }
  if (taken === false) {
    // The pointer is not on one that is not there yet — whatever was
    // on record of the one before, had it gone unseen (notifications
    // cleared all at once say nothing of it)
    hovered.delete(slot)
    notifications.show(next)
  } else {
    // Put in the place of the one showing whole, so that nothing of it
    // stays on (Mantine’s update keeps what the next does not set — a
    // notification without a close button would hand that down)
    notifications.updateState(notificationsStore, (current) => {
      return current.map((item) => {
        return item.id === slot ? next : item
      })
    })
  }
  // Its time starts now, or once the pointer leaves it when the pointer
  // is on it — the one it takes the place of included, whose button may
  // just have been clicked
  if (duration === null || hovered.has(slot) === true) {
    stopTimer(slot)
  } else {
    startTimer(slot, duration)
  }
}
