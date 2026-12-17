import styled from "@emotion/styled"
import { Button, Group, Space, Text } from "@mantine/core"
import { IconQrcode } from "@tabler/icons-react"
import { Fragment, useCallback, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { floatingActionBadgeClearance } from "@/src/main/components/ActionBadge"
import BlockFileDropzone from "@/src/main/components/BlockFileDropzone"
import BlockHashText from "@/src/main/components/BlockHashText"
import Frame from "@/src/main/components/Frame"
import { useMenuTrigger } from "@/src/main/components/MenuEvents"
import QrCodeModal from "@/src/main/components/QrCodeModal"
import VerifyIntegrity from "@/src/main/components/VerifyIntegrity"
import Restore, { HandlePayload, parsePayload } from "@/src/main/routes/Restore"
import { copySecretText } from "@/src/main/utilities/clipboard"
import { playConfirmationSound } from "@/src/main/utilities/confirmationSound"
import { decodeQrCode } from "@/src/main/utilities/decodeQrCode"
import { fileToImageData } from "@/src/main/utilities/fileToImageData"
import { useFocusOnShow } from "@/src/main/utilities/focus"
import {
  hideNotificationSlot,
  showInNotificationSlot,
} from "@/src/main/utilities/notificationSlot"
import { showRefusalNotification } from "@/src/main/utilities/refusalNotification"
import { startScreenPath } from "@/src/main/utilities/routes"

const Container = styled(Frame)`
  align-items: center;
  height: auto;
  min-height: 100vh;
  user-select: text;
`

// The slot of the notification that says a block was scanned already,
// said again in its place for the next one
const blockNotificationSlot = "verifyBlock"

// The largest block file read, as for one dropped on the scanner (see
// src/main/components/Scanner.tsx)
const maxBlockFileSize = 1024 ** 2

// The text the QR code of a block saved as a file holds — `null` when
// the file is not a block as the app saves them: another type, too
// large, with no QR code or with one that holds anything but a block
const readBlockFile = async (file: File): Promise<null | string> => {
  if (file.size > maxBlockFileSize) {
    return null
  }
  try {
    const code = await decodeQrCode(await fileToImageData(file))
    return code !== null && parsePayload(code) !== null ? code : null
  } catch {
    return null
  }
}

// Shows the hash of blocks and verifies them against the hashes saved
// when they were created, with no passphrase and nothing restored — for
// whoever keeps a block or the hashes (a custodian, an attorney, a
// notary) and for verifying blocks before they are restored (see
// Integrity in docs/technical-documentation/block.md).
//
// A block comes first: scanned, dropped or chosen, it shows its hash,
// which is all there is to do for a block whose hashes were lost or
// never saved. More blocks add theirs, one at a time — scanned, or
// dropped or chosen where the hashes show. Verifying is the step after,
// for whoever has saved hashes to give. Reached from the File menu
// alone
const VerifyBlockIntegrity = () => {
  const { t } = useTranslation()
  const trigger = useMenuTrigger()
  const [blockHashes, setBlockHashes] = useState<string[]>([])
  const [scanningBlock, setScanningBlock] = useState(true)
  const [verifying, setVerifying] = useState(false)
  // Closing only flips showQrCodeModal — the hash survives so the QR
  // code stays while the modal fades out
  const [qrCodeHash, setQrCodeHash] = useState("")
  const [showQrCodeModal, setShowQrCodeModal] = useState(false)
  const containerRef = useFocusOnShow<HTMLDivElement>(
    `${scanningBlock}:${verifying}`
  )

  // The blocks listed, as a block is added — read where a second block
  // may come before the list is rendered again
  const blockHashesRef = useRef<string[]>([])

  // A block given a second time is listed once and said to have been
  // scanned already, as where blocks are restored (see
  // src/main/routes/Restore.tsx) — it was read, and nothing changes
  const addBlockHash = useCallback(
    (blockHash: string) => {
      if (blockHashesRef.current.includes(blockHash) === true) {
        showInNotificationSlot(blockNotificationSlot, {
          message: t("components.verifyIntegrity.blockAlreadyScanned"),
        })
        return
      }
      hideNotificationSlot(blockNotificationSlot)
      blockHashesRef.current = [...blockHashesRef.current, blockHash]
      setBlockHashes(blockHashesRef.current)
    },
    [t]
  )

  const handlePayload: HandlePayload = useCallback(
    async (_payload, code) => {
      const [computedHash] = await window.api.invoke.computeBlockHashes([code])
      if (computedHash === undefined) {
        return false
      }
      addBlockHash(computedHash)
      setScanningBlock(false)
      return true
    },
    [addBlockHash]
  )

  // A block dropped or chosen where the hashes show adds its own, with
  // the sound of a block read — the scanner’s, which it does not go
  // through. A file that is not a block is said not to be, as the
  // scanner says it
  const handleBlockFile = async (file: File) => {
    const code = await readBlockFile(file)
    if (code === null) {
      showRefusalNotification("components.blockFileDropzone.fileNotABlock")
      return
    }
    void playConfirmationSound()
    const [computedHash] = await window.api.invoke.computeBlockHashes([code])
    if (computedHash !== undefined) {
      addBlockHash(computedHash)
    }
  }

  // With blocks scanned already, the next one can be done without — the
  // scanner then offers the way back to where it was asked for
  if (scanningBlock === true) {
    return (
      <Restore
        exportMode
        handlePayload={handlePayload}
        onBack={
          blockHashes.length > 0
            ? () => {
                setScanningBlock(false)
              }
            : undefined
        }
      />
    )
  }

  if (verifying === true) {
    return (
      <VerifyIntegrity
        blockHashes={blockHashes}
        onBack={() => {
          setVerifying(false)
        }}
        onDone={() => {
          trigger(startScreenPath)
        }}
      />
    )
  }

  return (
    <Fragment>
      <BlockFileDropzone onFile={handleBlockFile} />
      <Container
        ref={containerRef}
        style={{ paddingBlock: floatingActionBadgeClearance }}
      >
        {/* One line per block: its hash, whose first characters are
            the short hash printed on the block and stand out, then
            what copies it and what shows it as a QR code, which
            carries it off a computer that is offline */}
        {blockHashes.map((blockHash, index) => (
          <Fragment key={blockHash}>
            {index > 0 ? <Space h="xs" /> : null}
            <Group gap="xs" wrap="nowrap">
              <Text
                ff="monospace"
                lh="30px"
                size="xs"
                style={{ whiteSpace: "nowrap" }}
              >
                <BlockHashText hash={blockHash} />
              </Text>
              <Button.Group>
                <Button
                  onClick={async () => {
                    await copySecretText(blockHash)
                  }}
                  size="xs"
                  variant="default"
                >
                  {t("common.copy")}
                </Button>
                <Button
                  onClick={() => {
                    setQrCodeHash(blockHash)
                    setShowQrCodeModal(true)
                  }}
                  rightSection={<IconQrcode size={14} />}
                  size="xs"
                  variant="default"
                >
                  {t("routes.restore.showAsQrCode")}
                </Button>
              </Button.Group>
            </Group>
          </Fragment>
        ))}
        <Space h="lg" />
        <Button.Group sx={{ display: "inline-block" }}>
          <Button
            onClick={() => {
              setScanningBlock(true)
            }}
            variant="default"
          >
            {t("components.verifyIntegrity.scanAnotherBlock")}
          </Button>
          <Button
            data-autofocus
            onClick={() => {
              setVerifying(true)
            }}
            variant="default"
          >
            {t("routes.restore.verifyIntegrity")}
          </Button>
          <Button
            onClick={() => {
              trigger(startScreenPath)
            }}
            variant="default"
          >
            {t("common.done")}
          </Button>
        </Button.Group>
      </Container>
      <QrCodeModal
        onClose={() => {
          setShowQrCodeModal(false)
        }}
        opened={showQrCodeModal}
        value={qrCodeHash}
      />
    </Fragment>
  )
}

export default VerifyBlockIntegrity
