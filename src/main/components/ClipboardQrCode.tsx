import encodeQR from "qr"
import { FunctionComponent, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { useUtilityModal } from "@/src/main/components/ModalLayers"
import QrCodeModal from "@/src/main/components/QrCodeModal"
import {
  hideNotificationSlot,
  showInNotificationSlot,
} from "@/src/main/utilities/notificationSlot"

// The slot of the notification that says why the clipboard is not
// shown, said again in its place the next time
const clipboardNotificationSlot = "clipboardQrCode"

// Whether a QR code holds a text, at the error correction the modal
// shows a QR code with (see src/main/components/QrCodeModal.tsx) — the
// `qr` library refuses one that is too long for any QR code
const fitsQrCode = (text: string): boolean => {
  try {
    encodeQR(text, "raw", { ecc: "low" })
    return true
  } catch {
    return false
  }
}

// Shows what the clipboard holds as a QR code, which carries it to a
// phone or off a computer that is offline — in the modal that shows
// anything else as a QR code. Opened from the View menu at any moment,
// so on the layer of the settings (see src/main/utilities/layers.ts).
//
// A clipboard with nothing to show is said to be so in a notification,
// and no modal opens: one that cannot be read (Wayland without
// wl-clipboard), one that is empty (or holds something that is not
// text) and one that is too long for a QR code. The text is held while
// the modal shows and no longer
const ClipboardQrCode: FunctionComponent = () => {
  const { t } = useTranslation()
  const { close, open, opened } = useUtilityModal("clipboardQrCode")
  const [text, setText] = useState("")
  useEffect(() => {
    const removeListener = window.api.events.menuShowClipboardAsQrCode(
      (clipboardText) => {
        if (clipboardText === null) {
          showInNotificationSlot(clipboardNotificationSlot, {
            message: t("components.clipboardQrCode.clipboardUnreadable"),
          })
          return
        }
        if (clipboardText === "") {
          showInNotificationSlot(clipboardNotificationSlot, {
            message: t("components.clipboardQrCode.clipboardEmpty"),
          })
          return
        }
        if (fitsQrCode(clipboardText) === false) {
          showInNotificationSlot(clipboardNotificationSlot, {
            message: t("components.clipboardQrCode.clipboardTooLong"),
          })
          return
        }
        hideNotificationSlot(clipboardNotificationSlot)
        setText(clipboardText)
        open()
      }
    )
    return () => {
      removeListener()
    }
  }, [open, t])
  // The text is let go of once the modal has closed and faded out,
  // whatever closed it — another modal opening or the view changing
  // close it too (see src/main/components/ModalLayers.tsx). Until then
  // the QR code still shows, and would change as it fades
  return (
    <QrCodeModal
      layer="utility"
      onClose={close}
      onExitTransitionEnd={() => {
        setText("")
      }}
      opened={opened}
      value={text}
    />
  )
}

export default ClipboardQrCode
