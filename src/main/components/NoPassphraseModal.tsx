import { Button, Group, Space, Text } from "@mantine/core"
import { FunctionComponent } from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"

interface NoPassphraseModalProps {
  // Also the dismissal (Escape, the close button, click outside) — the
  // block is skipped
  onCancel: () => void
  onContinue: () => void
  onEnterPassphrase: () => void
  opened: boolean
}

// Shown in place of the passphrase prompt for the first block of a
// blockset with no passphrase (see src/main/routes/Restore.tsx): the
// user is told why no passphrase is asked for before the block is
// restored. “Continue” is the highlighted button, as it is what the
// blockset was created for. “Enter passphrase” is how a concealed
// secret is reached — offered for every such blockset, as nothing
// tells whether one holds concealed secrets
const NoPassphraseModal: FunctionComponent<NoPassphraseModalProps> = (
  props
) => {
  const { t } = useTranslation()
  // Opened by a drop as often as by a scan — the button takes the focus
  // only once the window has it (see src/main/utilities/windowFocus.ts)
  const trapFocus = useTrapFocusOnceWindowFocused(props.opened)
  return (
    <Modal
      centered
      layer="decision"
      onClose={props.onCancel}
      opened={props.opened}
      size="sm"
      title={t("components.noPassphraseModal.noPassphrase")}
      trapFocus={trapFocus}
    >
      <Text size="sm">{t("components.noPassphraseModal.description")}</Text>
      <Space h="xl" />
      <Group justify="flex-end">
        <Button onClick={props.onEnterPassphrase} variant="default">
          {t("components.noPassphraseModal.enterPassphrase")}
        </Button>
        <Button
          data-autofocus
          onClick={props.onContinue}
          variant="signatureGradient"
        >
          {t("components.noPassphraseModal.continue")}
        </Button>
      </Group>
    </Modal>
  )
}

export default NoPassphraseModal
