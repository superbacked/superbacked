import { Fragment, FunctionComponent } from "react"
import { Trans } from "react-i18next"

import HintLink from "@/src/main/components/HintLink"

interface EscapeHintProps {
  // A sentence whose `<action>` tag marks the word for what Escape does
  // there — the hints are few, so they are named here
  i18nKey:
    | "components.qrCodeModal.close"
    | "routes.restore.scanBlockOrStopCamera"
    | "routes.restore.scanBlockOrStopScreenRecording"
    | "routes.restore.scanNextBlockOrStopCamera"
    | "routes.restore.scanNextBlockOrStopScreenRecording"
  // What Escape does there — left out where the hint only says so, and
  // the word for it is then plain text (a notification, which offers
  // the action as a button, see
  // src/main/utilities/notificationWithButton.tsx)
  onAction?: () => void
}

// A hint that offers what Escape does there, by name: the word for it
// is a link. Where nothing else shows a way out (a scan under way, a
// modal with no close button), the hint is the one place that does.
// Escape itself goes unmentioned — it is what one tries anyway, and the
// link is there for everyone else
const EscapeHint: FunctionComponent<EscapeHintProps> = (props) => {
  return (
    <Trans
      components={{
        action:
          props.onAction === undefined ? (
            <Fragment />
          ) : (
            <HintLink onClick={props.onAction} />
          ),
      }}
      i18nKey={props.i18nKey}
    />
  )
}

export default EscapeHint
