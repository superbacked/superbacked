import { notifications } from "@mantine/notifications"
import { t } from "i18next"

import { TranslationKey } from "@/src/shared/types/i18n"

// A file dropped or chosen and turned away — too many, not a block, not
// the archive awaited — is said in a notification: nothing ran and
// nothing changed, so there is nothing to answer, and what puts it
// right is to drop or choose again, which a modal would stand in the
// way of (see src/main/components/Dropzone.tsx). It goes away on its
// own, like the notification that asks for the next block. What failed
// once work ran, or what names something to be read and put right (a
// camera to allow, a link to fix), stays a modal (see
// src/main/components/ErrorModal.tsx)
let shownId: null | string = null

// Retire the refusal showing, if any — what it says no longer holds
// once files are dropped again
export const hideRefusalNotification = () => {
  if (shownId !== null) {
    notifications.hide(shownId)
    shownId = null
  }
}

// One refusal shows at a time: the next takes the place of the one
// showing, under an id of its own — shown again under the same id, a
// notification is neither replaced nor given its time again
export const showRefusalNotification = (message: TranslationKey) => {
  hideRefusalNotification()
  shownId = notifications.show({ message: t(message) })
}
