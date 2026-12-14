import { FunctionComponent, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"

import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import {
  answerCopyConfirmation,
  isCopyConfirmationPending,
  subscribeToCopyConfirmation,
} from "@/src/main/utilities/clipboard"

// Asks before text is copied where the clipboard cannot be cleared —
// Wayland without wl-clipboard, which an AppImage does not bring and an
// offline install of the deb leaves out. The text would stay on the
// clipboard until something else is copied, where the app otherwise
// clears it, so it is asked about every time. “Cancel” is the answer
// that stands out, as copying is what gives something up.
//
// Mounted once for the window: copies come from every view, by their
// buttons and by hand (see src/main/utilities/clipboard.ts)
const CopyWithoutClearingClipboard: FunctionComponent = () => {
  const { t } = useTranslation()
  const opened = useSyncExternalStore(
    subscribeToCopyConfirmation,
    isCopyConfirmationPending
  )
  return (
    <ConfirmationModal
      callToAction="cancel"
      confirmLabel={t("common.copy")}
      description={t(
        "components.copyWithoutClearingClipboard.copyWithoutClearingDescription"
      )}
      layer="decision"
      onCancel={() => {
        answerCopyConfirmation(false)
      }}
      onConfirm={() => {
        answerCopyConfirmation(true)
      }}
      opened={opened}
      title={t("components.copyWithoutClearingClipboard.copyWithoutClearing")}
    />
  )
}

export default CopyWithoutClearingClipboard
