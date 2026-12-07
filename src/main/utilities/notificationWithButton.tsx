import { Button, Group } from "@mantine/core"
import { randomId } from "@mantine/hooks"
import { NotificationData, notifications } from "@mantine/notifications"

interface NotificationWithButtonData extends NotificationData {
  buttonLabel: string
  buttonOnClick: () => void
}

// A notification that offers an action: the message says what happened
// or what is needed, in plain text, and one button at the right does
// something about it. Using the button dismisses the notification, as
// it has been answered (and what it says may no longer hold — a scan
// that was just cancelled). The button does not take the focus when
// clicked: the notification goes away, and the focus would go with it
export const showNotificationWithButton = ({
  buttonLabel,
  buttonOnClick,
  ...notificationData
}: NotificationWithButtonData) => {
  const id = notificationData.id ?? randomId()
  notifications.show({
    ...notificationData,
    id: id,
    message: (
      <Group gap="xs" justify="space-between">
        {notificationData.message}
        <Button
          onClick={() => {
            buttonOnClick()
            notifications.hide(id)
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
  })
}
