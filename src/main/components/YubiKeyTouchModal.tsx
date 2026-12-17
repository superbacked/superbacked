import { FunctionComponent } from "react"

import Modal from "@/src/main/components/Modal"
import YubiKeyTouchPrompt from "@/src/main/components/YubiKeyTouchPrompt"

interface YubiKeyTouchModalProps {
  opened: boolean
}

// The YubiKey touch step for a view, which has no modal of its own to
// show it in (the passphrase modals show it in place of their form) —
// shown while the hardware is awaiting touch and dismissed by the touch
// itself or its timeout, never by the user
const YubiKeyTouchModal: FunctionComponent<YubiKeyTouchModalProps> = (
  props
) => {
  return (
    <Modal
      centered
      closeOnClickOutside={false}
      closeOnEscape={false}
      layer="decision"
      onClose={() => {}}
      opened={props.opened}
      size="sm"
      withCloseButton={false}
    >
      <YubiKeyTouchPrompt />
    </Modal>
  )
}

export default YubiKeyTouchModal
