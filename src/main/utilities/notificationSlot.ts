import { randomId } from "@mantine/hooks"
import { notifications } from "@mantine/notifications"

// A slot holds one notification at a time, for what is said again or
// said anew while the one before may still be showing (a second file
// refused, a print cancelled). The next takes the place of the one
// showing under an id of its own, so the one goes as the other comes —
// which is seen, where a notification shown again under the same id is
// neither replaced nor given its time again, and one updated in place
// changes without a sign
const shownIds = new Map<string, string>()

// Hide what the slot shows, if anything — one that has gone on its own
// is still on record, and hiding it again does nothing
export const hideNotificationSlot = (slot: string) => {
  const shownId = shownIds.get(slot)
  if (shownId !== undefined) {
    notifications.hide(shownId)
    shownIds.delete(slot)
  }
}

// Hide what the slot shows and return the id to show the next under
export const takeNotificationSlot = (slot: string): string => {
  hideNotificationSlot(slot)
  const id = randomId()
  shownIds.set(slot, id)
  return id
}
