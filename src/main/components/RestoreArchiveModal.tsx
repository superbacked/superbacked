import { FunctionComponent } from "react"
import { useTranslation } from "react-i18next"

import PassphraseModal from "@/src/main/components/PassphraseModal"
import { FocusReturn } from "@/src/main/utilities/focus"
import { TranslationKey } from "@/src/shared/types/i18n"
import { SlotOption } from "@/src/shared/yubikeySlot"

interface RestoreArchiveModalProps {
  error: null | TranslationKey
  isUnlocking: boolean
  onAddToArchive: () => void
  onClose: () => void
  onReset?: () => void
  onSubmit: (
    passphrase: string,
    options: { slot: SlotOption; yubikey: boolean }
  ) => void
  opened: boolean
  // Where the focus goes as the modal closes, when a way out of it
  // leaves something showing that should take it (see
  // src/main/components/Modal.tsx)
  returnFocusTo?: FocusReturn
}

// The passphrase modal in an archive’s words, with one way out of its
// own: an archive dropped to be restored can be added to a new archive
// instead, like any other file
const RestoreArchiveModal: FunctionComponent<RestoreArchiveModalProps> = (
  props
) => {
  const { t } = useTranslation()
  return (
    <PassphraseModal
      error={props.error}
      isUnlocking={props.isUnlocking}
      onClose={props.onClose}
      onReset={props.onReset}
      onSubmit={props.onSubmit}
      opened={props.opened}
      returnFocusTo={props.returnFocusTo}
      secondaryAction={{
        label: t("components.fileManager.addToArchive"),
        onClick: props.onAddToArchive,
      }}
      submitLabel={t("components.restoreArchiveModal.restore")}
      title={t("components.restoreArchiveModal.restoreArchive")}
      yubiKeyLabel={t("components.restoreArchiveModal.yubiKeyProtected")}
    />
  )
}

export default RestoreArchiveModal
