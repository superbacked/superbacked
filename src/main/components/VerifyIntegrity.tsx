import styled from "@emotion/styled"
import { Badge, Button, Group, Space, Text, Textarea } from "@mantine/core"
import { IconQrcode } from "@tabler/icons-react"
import { Fragment, FunctionComponent, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import ActionBadge, {
  floatingActionBadgeClearance,
} from "@/src/main/components/ActionBadge"
import BlockHashText from "@/src/main/components/BlockHashText"
import ChooseHint from "@/src/main/components/ChooseHint"
import Dropzone from "@/src/main/components/Dropzone"
import Frame from "@/src/main/components/Frame"
import Modal from "@/src/main/components/Modal"
import Scanner, { ScannerRef } from "@/src/main/components/Scanner"
import { useFocusOnShow } from "@/src/main/utilities/focus"
import { showRefusalNotification } from "@/src/main/utilities/refusalNotification"
import {
  BlockHash,
  decodeBlockHashes,
  verifyBlockHashes,
} from "@/src/shared/blockHashes"

const Container = styled(Frame)`
  align-items: center;
  height: auto;
  min-height: 100vh;
  user-select: text;
`

const ScannerContainer = styled.div`
  position: relative;
  height: 330px;
`

// The largest file read — hashes take a few hundred bytes
const maxHashFileSize = 1024 ** 2

interface VerifyIntegrityProps {
  // Hashes of the blocks to verify — the ones a secret was restored
  // from, or the ones scanned to be verified
  blockHashes: string[]
  // Leaves the view for the one that led to it
  onBack: () => void
  onDone: () => void
}

// Verifies blocks against the hashes saved when they were created —
// kept apart from the blocks, they tell whether a block was replaced or
// altered (see Integrity in docs/technical-documentation/block.md). It
// takes no passphrase, so whoever keeps a block can verify it without
// being able to unlock it.
//
// The saved hashes come first: dropped or chosen as the file they were
// saved as, scanned from the QR code they were shown as or typed, as a
// hash kept on paper is. Then every hash is said to be verified, to
// have failed or not to have been checked (see verifyBlockHashes in
// src/shared/blockHashes.ts): a block that is verified is the one that
// was created, and nothing is said of blocks that were not given
const VerifyIntegrity: FunctionComponent<VerifyIntegrityProps> = (props) => {
  const { i18n, t } = useTranslation()
  // The hashes saved when the blocks were created, once given
  const [savedHashes, setSavedHashes] = useState<null | BlockHash[]>(null)
  const containerRef = useFocusOnShow<HTMLDivElement>(`${savedHashes !== null}`)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const scannerRef = useRef<ScannerRef>(null)
  const [typedHashes, setTypedHashes] = useState("")
  const [typedHashesError, setTypedHashesError] = useState<null | string>(null)
  const [showScanner, setShowScanner] = useState(false)
  // A hash typed wrong is not a hash, or is another hash: only the
  // first can be told from a block that does not match, so it is said
  // here, before any block is compared
  const submitTypedHashes = () => {
    if (typedHashes.trim() === "") {
      setTypedHashesError(t("components.verifyIntegrity.hashesRequired"))
      return
    }
    const decodedHashes = decodeBlockHashes(typedHashes)
    if (decodedHashes === null) {
      setTypedHashesError(t("components.verifyIntegrity.hashesInvalid"))
      return
    }
    setSavedHashes(decodedHashes)
  }
  // The file holds nothing secret and nothing to decrypt, so it is read
  // here. A file that holds anything but hashes, or that cannot be read
  // (a folder), is turned away like any file that is not what the view
  // takes
  const readFile = async (file: File) => {
    let decodedHashes: null | BlockHash[] = null
    try {
      decodedHashes =
        file.size > maxHashFileSize
          ? null
          : decodeBlockHashes(await file.text())
    } catch {
      // Not a file that can be read
    }
    if (decodedHashes === null) {
      showRefusalNotification("components.verifyIntegrity.fileNotHashFile")
      return
    }
    setSavedHashes(decodedHashes)
  }
  if (savedHashes === null) {
    return (
      <Fragment>
        <Dropzone
          filesOnly
          // Everything dropped, with what the drop target turned away —
          // none of several files is looked into, as on the scanner
          onDropAny={(files, fileRejections) => {
            if (files.length + fileRejections.length > 1) {
              showRefusalNotification(
                "components.verifyIntegrity.dropOneFileAtATime"
              )
              return
            }
            const file = files[0] ?? fileRejections[0]?.file
            if (file !== undefined) {
              void readFile(file)
            }
          }}
        />
        <ActionBadge color="dark">
          <ChooseHint
            i18nKey="components.verifyIntegrity.dropOrChooseHashFileToVerifyIntegrity"
            onChooseFile={() => {
              fileInputRef.current?.click()
            }}
          />
        </ActionBadge>
        {/* The keyboard’s way to what is otherwise dropped (see
            src/main/components/ChooseHint.tsx) — the file hashes were
            saved as, or one of bare hashes */}
        <input
          accept=".json,.txt,application/json,text/plain"
          hidden
          onChange={(event) => {
            const [file] = Array.from(event.currentTarget.files ?? [])
            // Emptied so that choosing the same file again is a change
            event.currentTarget.value = ""
            if (file !== undefined) {
              void readFile(file)
            }
          }}
          ref={fileInputRef}
          type="file"
        />
        <Container
          ref={containerRef}
          style={{ paddingBlock: floatingActionBadgeClearance }}
        >
          <Text size="sm" w="100%">
            {t("components.verifyIntegrity.verifyIntegrityDescription")}
          </Text>
          <Space h="lg" />
          {/* Grows with what is typed, like the passphrase field, so
              several hashes show whole — pasted one per line or typed
              with commas or spaces between them. Enter moves on in
              place of breaking a line, as in a single-line field */}
          <Textarea
            aria-label={t("components.verifyIntegrity.typeHashes")}
            autosize
            data-autofocus
            error={typedHashesError}
            maxRows={7}
            minRows={1}
            onChange={(event) => {
              setTypedHashes(event.currentTarget.value)
              setTypedHashesError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                submitTypedHashes()
              }
            }}
            placeholder={t("components.verifyIntegrity.typeHashes")}
            spellCheck={false}
            styles={{
              input: { fontFamily: "var(--mantine-font-family-monospace)" },
            }}
            value={typedHashes}
            w="100%"
          />
          <Space h="lg" />
          {/* Back leaves the view while the other buttons act on it,
              so it sits apart */}
          <Group gap="xs" justify="center">
            <Button onClick={props.onBack} variant="default">
              {t("common.back")}
            </Button>
            <Button.Group>
              <Button
                onClick={() => {
                  setShowScanner(true)
                }}
                rightSection={<IconQrcode size={14} />}
                variant="default"
              >
                {t("components.verifyIntegrity.scanQrCode")}
              </Button>
              <Button onClick={submitTypedHashes} variant="default">
                {t("common.next")}
              </Button>
            </Button.Group>
          </Group>
        </Container>
        {/* The scanner fills its modal, so the header (which holds the
            close button alone) floats over it at the top-right corner —
            as where a QR code is scanned into a secret (see
            src/main/routes/Create.tsx) */}
        <Modal
          centered
          layer="task"
          onClose={() => {
            setShowScanner(false)
          }}
          opened={showScanner}
          padding={0}
          size="md"
          styles={{
            content: {
              position: "relative",
            },
            header: {
              backgroundColor: "transparent",
              minHeight: 0,
              padding: 0,
              position: "absolute",
              right: 24,
              top: 24,
              zIndex: 10,
            },
          }}
        >
          <ScannerContainer>
            {/* The scanner neither sounds nor stops on its own, as it
                would for a code that is turned away: a QR code that
                holds anything but hashes is passed over, the image
                taken of it let go of, and the camera goes on looking.
                Hashes sound as a block read does and stop the scanner
                (see how blocks are scanned in
                src/main/routes/Restore.tsx) */}
            <Scanner
              autoBeep={false}
              autoStop={false}
              handleCode={(code) => {
                const decodedHashes = decodeBlockHashes(code)
                if (decodedHashes === null) {
                  scannerRef.current?.clear()
                  return false
                }
                scannerRef.current?.beep()
                scannerRef.current?.stop()
                setShowScanner(false)
                setSavedHashes(decodedHashes)
                return true
              }}
              ref={scannerRef}
            />
          </ScannerContainer>
        </Modal>
      </Fragment>
    )
  }
  const verifiedBlocks = verifyBlockHashes(props.blockHashes, savedHashes)
  const blocksNotVerified = verifiedBlocks.filter((verifiedBlock) => {
    return verifiedBlock.verified === false
  })
  return (
    <Container ref={containerRef}>
      {/* One sentence says what the lines under it add up to: the
          blocks that are not verified, named by the short hash printed
          on them, as they are what to act on — else that every block
          is verified */}
      {blocksNotVerified.length > 0 ? (
        <Text c="var(--mantine-color-error)" fw="bold" size="sm" w="100%">
          {t("components.verifyIntegrity.blockNotVerified", {
            count: blocksNotVerified.length,
            shortHashes: new Intl.ListFormat(i18n.language, {
              type: "conjunction",
            }).format(
              blocksNotVerified.map((verifiedBlock) => {
                return verifiedBlock.hash.substring(0, 8)
              })
            ),
          })}
        </Text>
      ) : (
        // The gradient runs over the words alone: set on the line, it
        // would run over the width of the view, of which the words
        // would show one end
        <Text size="sm" w="100%">
          <Text fw="bold" inherit span variant="signatureGradient">
            {t("components.verifyIntegrity.blockMatchesHash", {
              count: verifiedBlocks.length,
            })}
          </Text>
        </Text>
      )}
      {/* One line per block, in the order the blocks were given: its
          hash, the label of the saved hash it matches and whether it
          is verified */}
      {verifiedBlocks.map((row, index) => (
        <Fragment key={row.hash}>
          <Space h={index === 0 ? "md" : "xs"} />
          <Group gap="xs" w="100%" wrap="nowrap">
            <Text ff="monospace" size="xs" style={{ whiteSpace: "nowrap" }}>
              <BlockHashText hash={row.hash} />
            </Text>
            <Text size="xs" style={{ flex: 1, minWidth: 0 }} truncate>
              {row.label}
            </Text>
            {/* What is said of the block, in sentence case like the
                app’s other badges (see
                src/main/components/ActionBadge.tsx). A block that is
                verified is filled with the signature gradient, under
                the dark text set on it everywhere (a selected option,
                the call to action). One that is not is filled with the
                color of errors, under white text */}
            <Badge
              style={{ flexShrink: 0 }}
              styles={{
                label: {
                  color:
                    row.verified === true
                      ? "var(--mantine-color-dark-9)"
                      : "var(--mantine-color-white)",
                },
                root:
                  row.verified === true
                    ? { backgroundImage: "var(--sb-gradient)" }
                    : { backgroundColor: "var(--mantine-color-error)" },
              }}
              tt="none"
              variant="light"
            >
              {row.verified === true
                ? t("components.verifyIntegrity.verified")
                : t("components.verifyIntegrity.notVerified")}
            </Badge>
          </Group>
        </Fragment>
      ))}
      <Space h="lg" />
      {/* The results are where verifying ends: nothing is added to
          them. Back returns to where saved hashes are given, to give
          others — and from there to where blocks are, to give more */}
      <Group gap="xs" justify="center">
        <Button
          onClick={() => {
            setSavedHashes(null)
          }}
          variant="default"
        >
          {t("common.back")}
        </Button>
        <Button data-autofocus onClick={props.onDone} variant="default">
          {t("common.done")}
        </Button>
      </Group>
    </Container>
  )
}

export default VerifyIntegrity
