import styled from "@emotion/styled"
import { Space } from "@mantine/core"
import { FunctionComponent } from "react"

import QrCode from "@/src/block/components/QrCode"
import ActionBadge from "@/src/main/components/ActionBadge"
import EscapeHint from "@/src/main/components/EscapeHint"
import Modal from "@/src/main/components/Modal"

const size = 330

// The tile carries the radius and shadow the modal content would
// otherwise provide — the content itself is transparent (see below)
const ModalContainer = styled.div`
  position: relative;
  height: ${size}px;
  background-color: white;
  border-radius: var(--mantine-radius-default);
  box-shadow: var(--mantine-shadow-xl);
  padding: 10px;
`

interface QrCodeModalProps {
  opened: boolean
  onClose: () => void
  value: string
}

const QrCodeModal: FunctionComponent<QrCodeModalProps> = (props) => {
  return (
    <Modal
      centered
      layer="viewer"
      onClose={props.onClose}
      opened={props.opened}
      padding={0}
      size={`${size}px`}
      // The modal has no header or close button, so a badge says how to
      // leave and holds the link that does — same hint as the scanner’s
      // (see src/main/components/EscapeHint.tsx), but under the tile
      // rather than over it, as nothing may cover a QR code. The
      // content is transparent so the badge floats on the overlay, and
      // does not clip (it scrolls by default), so the tile’s shadow
      // spreads past its edges
      styles={{
        content: {
          backgroundColor: "transparent",
          boxShadow: "none",
          overflow: "visible",
        },
      }}
      withCloseButton={false}
    >
      <ModalContainer>
        {/* Deliberately independent of qrCodeEcc — selection QR codes
            are displayed on screen, not printed or saved as files */}
        <QrCode ecc="low" value={props.value} />
      </ModalContainer>
      <Space h="md" />
      <ActionBadge color="dark" inline>
        <EscapeHint
          i18nKey="components.qrCodeModal.pressEscToClose"
          onAction={props.onClose}
        />
      </ActionBadge>
    </Modal>
  )
}

export default QrCodeModal
