import { FunctionComponent } from "react"
import { Trans } from "react-i18next"

import HintLink from "@/src/main/components/HintLink"

interface EscapeHintProps {
  // A sentence that says Escape does something, whose `<action>` tag
  // marks the word for it — the hints are few, so they are named here
  i18nKey:
    | "components.qrCodeModal.pressEscToClose"
    | "routes.restore.pressEscToCancel"
    | "routes.restore.scanNextBlockOrPressEscToCancel"
  // What Escape does there
  onAction: () => void
}

// A hint that says what Escape does and offers the pointer’s way to the
// same: the word for it is a link. Where Escape is the only way out (a
// scan under way, a modal with no close button), the hint is the one
// place that says so — and without the link, the pointer has none
const EscapeHint: FunctionComponent<EscapeHintProps> = (props) => {
  return (
    <Trans
      components={{
        action: <HintLink onClick={props.onAction} />,
      }}
      i18nKey={props.i18nKey}
    />
  )
}

export default EscapeHint
