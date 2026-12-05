import styled from "@emotion/styled"
import { Box, Space } from "@mantine/core"
import { FunctionComponent } from "react"
import { useTranslation } from "react-i18next"

import QrCode from "@/src/block/components/QrCode"
import ActionBadge from "@/src/main/components/ActionBadge"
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
  const { t } = useTranslation()
  return (
    <Modal
      centered
      layer="viewer"
      onClose={props.onClose}
      opened={props.opened}
      padding={0}
      size={`${size}px`}
      // The modal has no header or close button, so a badge says how to
      // leave — same visual language as the scanner’s, but under the
      // tile rather than over it, as nothing may cover a QR code. The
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
      {/* Nothing here is interactive, so a click anywhere closes — on
          the tile and badge as well as on the overlay around them, which
          is what keeps the badge’s “click” true wherever it lands */}
      <Box onClick={props.onClose}>
        <ModalContainer>
          {/* Deliberately independent of qrCodeEcc — selection QR codes
              are displayed on screen, not printed or saved as files */}
          <QrCode ecc="low" value={props.value} />
        </ModalContainer>
        <Space h="md" />
        <ActionBadge color="dark" inline>
          {t("components.qrCodeModal.clickOrPressEscToClose")}
        </ActionBadge>
      </Box>
    </Modal>
  )
}

export default QrCodeModal
