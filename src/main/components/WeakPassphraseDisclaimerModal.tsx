import { Button, Group, Space, Text } from "@mantine/core"
import { FunctionComponent } from "react"
import { Trans, useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import { FocusReturnTarget } from "@/src/main/utilities/focus"

interface WeakPassphraseDisclaimerModalProps {
  // Which of the two warnings shows — the wording is the only
  // difference, both kinds need the same answer (see
  // computeEasyToBruteForce in src/shared/utilities/zxcvbn.ts)
  easyToBruteForce: boolean
  // Where the focus goes when the modal closes — the host names the
  // passphrase field when the answer is to change the passphrase
  focusReturn: FocusReturnTarget
  onAllow: () => void
  // Also the dismissal (Escape, the close button, click outside) —
  // nothing is cancelled, the user returns to the field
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
// caret in the passphrase field (the host names it). Using it as it is
// gives the focus back to where it was when the question came up — the
// button that was clicked, or the field Enter was pressed in — and
// never moves it to a field the user has just declined to change
const WeakPassphraseDisclaimerModal: FunctionComponent<
  WeakPassphraseDisclaimerModalProps
> = (props) => {
  const { t } = useTranslation()
  return (
    <Modal
      centered
      layer="decision"
      onClose={props.onEditPassphrase}
      opened={props.opened}
      // To the field the host named, else back to where the focus was
      returnFocusTo={props.focusReturn}
      size="sm"
      title={t("components.weakPassphraseDisclaimerModal.weakPassphrase")}
    >
      {/* What not to do with it stands out in bold, in the color of the
          text around it — like the warning about a blockset with no
          passphrase (see src/main/routes/Create.tsx) */}
      <Text size="sm">
        <Trans
          components={{
            bold: <Text fw="bold" inherit span />,
          }}
          i18nKey={
            props.easyToBruteForce === true
              ? "components.weakPassphraseDisclaimerModal.easyToBruteForceWarning"
              : "components.weakPassphraseDisclaimerModal.easierToBruteForceWarning"
          }
        />
      </Text>
      <Space h="xl" />
      <Group justify="flex-end">
        <Button onClick={props.onAllow} variant="default">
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
