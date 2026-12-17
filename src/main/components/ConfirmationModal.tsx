import { Button, Group, Space, Text } from "@mantine/core"
import { FunctionComponent, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import { FocusReturn } from "@/src/main/utilities/focus"
import { ModalLayer } from "@/src/main/utilities/layers"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"

interface ConfirmationModalProps {
  // The button that stands out and takes focus, so Enter answers with
  // it: “cancel” when confirming loses something or cannot be undone,
  // so the safe answer is the prominent one, and “confirm” when the
  // modal only explains what is about to happen
  callToAction: "cancel" | "confirm"
  confirmLabel: string
  description: ReactNode
  layer: ModalLayer
  // Also the dismissal (Escape, click outside, close button)
  onCancel: () => void
  onConfirm: () => void
  opened: boolean
  // The confirmed action is under way — it shows on the confirm button
  // and the modal can no longer be answered or dismissed
  pending?: boolean
  // Where the focus goes as the modal closes, when confirming changes
  // what is under it and the focus should follow (see
  // src/main/components/Modal.tsx) — back to where it was otherwise
  returnFocusTo?: FocusReturn
  title: string
}

// Every question the app asks before acting: a title naming the action,
// a sentence on what it means and two answers, the call to action on
// the right and cancel worded the same way everywhere
const ConfirmationModal: FunctionComponent<ConfirmationModalProps> = (
  props
) => {
  const { t } = useTranslation()
  const pending = props.pending === true
  // A confirmation may be opened by a file drop, on a window that does
  // not hold the keyboard yet — its button takes the focus only once
  // the window does (see src/main/utilities/windowFocus.ts)
  const trapFocus = useTrapFocusOnceWindowFocused(props.opened)

  return (
    <Modal
      centered
      closeButtonProps={{ disabled: pending }}
      closeOnClickOutside={pending === false}
      closeOnEscape={pending === false}
      layer={props.layer}
      onClose={props.onCancel}
      opened={props.opened}
      returnFocusTo={props.returnFocusTo}
      size="sm"
      title={props.title}
      trapFocus={trapFocus}
    >
      <Text size="sm">{props.description}</Text>
      <Space h="xl" />
      {props.callToAction === "cancel" ? (
        <Group justify="flex-end">
          <Button
            disabled={pending}
            loading={pending}
            onClick={props.onConfirm}
            variant="default"
          >
            {props.confirmLabel}
          </Button>
          <Button
            data-autofocus
            disabled={pending}
            onClick={props.onCancel}
            variant="signatureGradient"
          >
            {t("common.cancel")}
          </Button>
        </Group>
      ) : (
        <Group justify="flex-end">
          <Button disabled={pending} onClick={props.onCancel} variant="default">
            {t("common.cancel")}
          </Button>
          <Button
            data-autofocus
            disabled={pending}
            loading={pending}
            onClick={props.onConfirm}
            variant="signatureGradient"
          >
            {props.confirmLabel}
          </Button>
        </Group>
      )}
    </Modal>
  )
}

export default ConfirmationModal
