import { Button, Group } from "@mantine/core"
import { randomId } from "@mantine/hooks"
import { NotificationData, notifications } from "@mantine/notifications"

import { showInNotificationSlot } from "@/src/main/utilities/notificationSlot"

interface NotificationWithButtonData extends NotificationData {
  buttonLabel: string
  buttonOnClick: () => void
  // Leave the notification showing once its button is used, for an
  // action that says what came of it in its place (a print cancelled)
  // — defaults to `false`
  keepOnClick?: boolean
  // Show the notification in a slot, in place of the one showing there
  // if any (see src/main/utilities/notificationSlot.ts) — its id is
  // then the slot’s
  slot?: string
}

// A notification that offers an action: the message says what happened
// or what is under way, in plain text, and one button at the right
// does something about it that nothing else on screen does (show what
// was saved, cancel a print) — an action the view already offers stays
// the view’s. Using the button dismisses the notification, as it has
// been answered. The button does not take the focus when clicked: the
// notification goes away, and the focus would go with it
export const showNotificationWithButton = ({
  buttonLabel,
  buttonOnClick,
  keepOnClick,
  slot,
  ...notificationData
}: NotificationWithButtonData) => {
  const id = slot ?? notificationData.id ?? randomId()
  const data: NotificationData = {
    ...notificationData,
    id: id,
    message: (
      <Group gap="xs" justify="space-between">
        {notificationData.message}
        <Button
          onClick={() => {
            buttonOnClick()
            if (keepOnClick !== true) {
              notifications.hide(id)
            }
          }}
          onMouseDown={(event) => {
            event.preventDefault()
          }}
          size="compact-sm"
          // Set like a link in a hint, which the message beside it may
          // hold (see src/main/components/HintLink.tsx)
          variant="signatureTextGradient"
        >
          {buttonLabel}
        </Button>
      </Group>
    ),
  }
  if (slot === undefined) {
    notifications.show(data)
  } else {
    showInNotificationSlot(slot, data)
  }
}
