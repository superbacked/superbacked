import { Button, Group, Space, Text } from "@mantine/core"
import { FunctionComponent, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"

interface WeakPassphraseDisclaimerModalProps {
  // Which of the two warnings shows — the wording is the only
  // difference, both kinds need the same answer (see
  // computeEasyToBruteForce in src/shared/utilities/zxcvbn.ts)
  easyToBruteForce: boolean
  onAllow: () => void
  // Also the dismissal (Escape, click outside) — nothing is cancelled,
  // the user returns to the field
  onEditPassphrase: () => void
  opened: boolean
}

// The strength gate override (see
// docs/technical-documentation/passphrase-strength.md) — shared by every
// form accepting a new passphrase. Changing the passphrase is the primary
// action: it is the expected outcome, allowing it the exception.
//
// Where the focus goes is the modal’s own to decide, as an exception to
// what a failed validation does elsewhere (the caret to the field at
// fault, see focusFirstInvalidField in src/main/utilities/focus.ts): a
// weak passphrase is a question, not a fault. Changing it puts the
// caret in the passphrase field (the host does). Using it as it is
// gives the focus back to where it was when the question came up — the
// button that was clicked, or the field Enter was pressed in — and
// never moves it to a field the user has just declined to change
const WeakPassphraseDisclaimerModal: FunctionComponent<
  WeakPassphraseDisclaimerModalProps
> = (props) => {
  const { t } = useTranslation()
  // What had the focus when the question came up, read as the modal
  // opens and before it takes the focus itself
  const previousFocusRef = useRef<null | HTMLElement>(null)
  const opened = props.opened
  useEffect(() => {
    if (opened === true) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
    }
  }, [opened])
  return (
    <Modal
      centered
      layer="decision"
      onClose={props.onEditPassphrase}
      opened={props.opened}
      // Mantine’s own return of the focus is off: it would follow either
      // answer, and take the caret from the passphrase field the host
      // has just put it in when the answer is to change it
      returnFocus={false}
      size="sm"
      title={t("components.weakPassphraseDisclaimerModal.weakPassphrase")}
    >
      <Text size="sm">
        {t(
          props.easyToBruteForce === true
            ? "components.weakPassphraseDisclaimerModal.easyToBruteForceWarning"
            : "components.weakPassphraseDisclaimerModal.easierToBruteForceWarning"
        )}
      </Text>
      <Space h="xl" />
      <Group justify="flex-end">
        <Button
          onClick={() => {
            props.onAllow()
            previousFocusRef.current?.focus()
          }}
          variant="default"
        >
          {t("components.weakPassphraseDisclaimerModal.useWeakPassphrase")}
        </Button>
        <Button
          data-autofocus
          onClick={props.onEditPassphrase}
          variant="signatureGradient"
        >
          {t("components.weakPassphraseDisclaimerModal.change")}
        </Button>
      </Group>
    </Modal>
  )
}

export default WeakPassphraseDisclaimerModal
