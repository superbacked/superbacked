import styled from "@emotion/styled"
import {
  Anchor,
  Box,
  Button,
  Group,
  Mark,
  NumberInput,
  RingProgress,
  SegmentedControl,
  Space,
  Text,
  rgba,
  useMantineTheme,
} from "@mantine/core"
import { FileWithPath } from "@mantine/dropzone"
import { IconQrcode } from "@tabler/icons-react"
import {
  Fragment,
  FunctionComponent,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"

import { LegacyPayload, Payload } from "@/src/handlers/create"
import { DetachedArchive } from "@/src/handlers/detachedArchive"
import { RestoreResult } from "@/src/handlers/restore"
import ActionBadge, {
  floatingActionBadgeClearance,
} from "@/src/main/components/ActionBadge"
import ChooseHint from "@/src/main/components/ChooseHint"
import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import Dropzone from "@/src/main/components/Dropzone"
import ErrorModal, { ErrorState } from "@/src/main/components/ErrorModal"
import EscapeHint from "@/src/main/components/EscapeHint"
import Frame from "@/src/main/components/Frame"
import Loading from "@/src/main/components/Loading"
import {
  useLeavePrompt,
  useMenuTrigger,
} from "@/src/main/components/MenuEvents"
import Modal from "@/src/main/components/Modal"
import NoPassphraseModal from "@/src/main/components/NoPassphraseModal"
import PassphraseModal from "@/src/main/components/PassphraseModal"
import QrCodeModal from "@/src/main/components/QrCodeModal"
import Scanner, {
  ScannerRef,
  ScannerSourceType,
} from "@/src/main/components/Scanner"
import VerifyIntegrity from "@/src/main/components/VerifyIntegrity"
import { copySecretText } from "@/src/main/utilities/clipboard"
import {
  FocusReturnTarget,
  useFocusOnShow,
  useFocusReturnTarget,
  useRestoreFocusAfter,
} from "@/src/main/utilities/focus"
import {
  archiveRestoredNotificationSlot,
  hideNotificationSlot,
  showInNotificationSlot,
} from "@/src/main/utilities/notificationSlot"
import { showNotificationWithButton } from "@/src/main/utilities/notificationWithButton"
import { showRefusalNotification } from "@/src/main/utilities/refusalNotification"
import {
  Bip39PassphraseResult,
  Result,
  TotpUriResult,
  YubiKeyChallengeResponseSecretResult,
  extract,
} from "@/src/main/utilities/regexp"
import { startScreenPath } from "@/src/main/utilities/routes"
import { useYubiKeyTouchAwaited } from "@/src/main/utilities/useYubiKeyTouchAwaited"
import { TranslationKey } from "@/src/shared/types/i18n"
import { yubikeyErrorMessage } from "@/src/shared/utilities/yubikeyErrorMessage"
import { toSlot } from "@/src/shared/yubikeySlot"
import { Slot } from "@/src/utilities/yubikey/otp"

// The slot of the notifications of a blockset being restored — the
// next block asked for, a block already scanned — hidden as a block is
// taken and once the secret is restored (see
// src/main/utilities/notificationSlot.ts)
const blockNotificationSlot = "blockset"

// The shared frame, with content sized by itself and centered rather
// than stretched (results are not forms), growing past the window when a
// result is taller than it and selectable so results can be copied
const Container = styled(Frame)`
  align-items: center;
  height: auto;
  min-height: 100vh;
  user-select: text;
`

interface SmartMarkProps {
  children: ReactNode
  onOpen: () => void
}

// A highlighted value of the secret that opens its applet modal — a
// button in everything but element (a button cannot wrap across lines
// like the text it highlights), so it takes focus and opens on Enter or
// Space as well as on click. The pointer cursor and the highlight
// darkening on hover say it can be clicked, and the modal’s title names
// what was recognised — nothing pops up over the secret being read
const SmartMark: FunctionComponent<SmartMarkProps> = (props) => {
  const theme = useMantineTheme()
  return (
    <Mark
      onClick={() => {
        // The secret is selectable (selections can be shown as QR
        // code) — a click that ends a selection drag inside the
        // highlight is not a request to open the applet
        const selection = document.getSelection()
        if (selection !== null && selection.toString() !== "") {
          return
        }
        props.onOpen()
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          props.onOpen()
        }
      }}
      role="button"
      sx={{
        backgroundColor: rgba(theme.colors.pink[8], 0.35),
        // A highlight wrapped over several lines leaves a gap between
        // its lines (the line box is taller than the text), where the
        // pointer would leave the highlight. Vertical padding — which
        // never moves lines of an inline element — extends the hover
        // and click area across the gap, while the background stays
        // clipped to the text
        backgroundClip: "content-box",
        paddingBlock: 3,
        // Layout-neutral rounding — wrapped highlights round only
        // their true start and end (box-decoration-break: slice).
        // The vertical radius grows by the padding, as the clipped
        // background’s corners shrink by it
        borderRadius:
          "var(--mantine-radius-sm) / calc(var(--mantine-radius-sm) + 3px)",
        color: "var(--mantine-color-gradient-0)",
        cursor: "pointer",
        overflowWrap: "anywhere",
        whiteSpace: "pre-wrap",
        transition: "background-color 100ms ease",
        "&:hover": {
          backgroundColor: rgba(theme.colors.pink[8], 0.7),
        },
        // The focus ring follows the padded box, which would leave
        // it looser above and below than at the sides — the padding
        // only serves the pointer, so it steps aside (and the
        // radius with it) while the keyboard holds focus
        "&:focus-visible": {
          borderRadius: "var(--mantine-radius-sm)",
          outline: "2px solid var(--mantine-primary-color-filled)",
          outlineOffset: 2,
          paddingBlock: 0,
        },
      }}
      tabIndex={0}
    >
      {props.children}
    </Mark>
  )
}

// Both applet grids share the same rhythm — xs between columns, tight
// rows — so the applets read as one family
const appletGridGap = {
  columnGap: "var(--mantine-spacing-xs)",
  rowGap: "2px",
}

interface MnemonicWordGridProps {
  words: string[]
}

// Six columns per row, so 12- and 24-word mnemonics form clean 2- and
// 4-row grids. Numbers align down each column, and equal fixed-width
// columns keep every slot in place as words change — toggling between
// the BIP39 and BIP85 views or iterating the child index never shifts
// the grid. 12ch is the exact fit (3ch number, a space and the eight
// letters of the longest wordlist words) and what lets six columns fit
// a modal in the narrowest window — 800px, less the modal’s side
// offsets and padding, leaves 680px
const MnemonicWordGrid: FunctionComponent<MnemonicWordGridProps> = (props) => {
  const nodes: ReactNode[] = []
  for (const [index, word] of props.words.entries()) {
    nodes.push(
      <Text
        key={`dropdown-node-${nodes.length}`}
        sx={{ whiteSpace: "nowrap" }}
        ta="left"
      >
        {/* Numbers right-align on a fixed width (accounting style), so
            single and double digits line up down each column */}
        <Text
          c="dark.4"
          span
          sx={{
            display: "inline-block",
            minWidth: "3ch",
            textAlign: "right",
          }}
        >
          {index + 1}.
        </Text>{" "}
        {word}
      </Text>
    )
  }
  return (
    <Box
      sx={{
        ...appletGridGap,
        display: "grid",
        gridTemplateColumns: "repeat(6, 12ch)",
        // Safe — should the grid ever outgrow its container, it
        // overflows to the right only instead of spilling out of both
        // sides, where the left part cannot be scrolled to
        justifyContent: "safe center",
      }}
    >
      {nodes}
    </Box>
  )
}

interface MnemonicFingerprintProps {
  // Null while no mnemonic is available (for example a cleared BIP85
  // index) — the row keeps its place and shows an ellipsis
  mnemonic: null | string
}

// The fingerprint of the wallet the mnemonic unlocks on its own (empty
// BIP39 passphrase) — same label and value treatment as the passphrase
// applet, centered under the word grid. The computed value is stored
// with the mnemonic it belongs to, so a stale fingerprint never shows
// against a newer mnemonic while the next one computes
const MnemonicFingerprint: FunctionComponent<MnemonicFingerprintProps> = (
  props
) => {
  const { t } = useTranslation()
  const [computed, setComputed] = useState<null | {
    fingerprint: string
    mnemonic: string
  }>(null)
  useEffect(() => {
    const mnemonic = props.mnemonic
    if (mnemonic === null) {
      return
    }
    let cancelled = false
    const compute = async () => {
      const fingerprint = await window.api.invoke.computeBip32RootFingerprint(
        mnemonic,
        ""
      )
      if (cancelled === false) {
        setComputed({ fingerprint: fingerprint, mnemonic: mnemonic })
      }
    }
    void compute()
    return () => {
      cancelled = true
    }
  }, [props.mnemonic])
  return (
    <Box
      sx={{
        ...appletGridGap,
        display: "grid",
        gridTemplateColumns: "repeat(2, max-content)",
        justifyContent: "center",
      }}
    >
      <Text c="dark.4" ta="left">
        {t("routes.restore.bip32RootFingerprint")}:
      </Text>
      {/* Fixed minimum width (eight hexadecimal characters), so the
          centered row barely moves when the ellipsis gives way to the
          fingerprint */}
      <Text sx={{ minWidth: "8ch" }} ta="left">
        {computed !== null && computed.mnemonic === props.mnemonic
          ? computed.fingerprint
          : "…"}
      </Text>
    </Box>
  )
}

// First and last words — enough to tell the mnemonics of a secret apart
// wherever one is referred to rather than shown
const abbreviate = (mnemonic: string) => {
  const words = mnemonic.split(" ")
  return `${words[0]}…${words[words.length - 1]}`
}

type MnemonicView = "mnemonic" | "bip85"

interface Bip39MnemonicAppletProps {
  // Where the applet modal’s focus goes as its view changes — the way
  // back from the derived child names the button that led to it
  focusReturn: FocusReturnTarget
  mnemonic: string
  // Present when the applet was reached from another one (a mnemonic
  // preview of the passphrase applet) — the mnemonic view then offers a
  // way back
  onBack?: () => void
  onCopy: () => void
  onShowAsQrCode: (value: string) => void
  // Owned by the applet modal, whose title follows the view
  onViewChange: (view: MnemonicView) => void
  view: MnemonicView
}

const Bip39MnemonicApplet: FunctionComponent<Bip39MnemonicAppletProps> = (
  props
) => {
  const { t } = useTranslation()
  const view = props.view
  // The button that leads to the derived child, which the way back
  // returns the focus to — a ref, as the button is built again when the
  // mnemonic view shows again
  const deriveButtonRef = useRef<HTMLButtonElement>(null)
  const [childWords, setChildWords] = useState<"12" | "24">("24")
  const [childIndex, setChildIndex] = useState<number | string>(0)
  const [childMnemonic, setChildMnemonic] = useState<null | string>(null)
  // Derives live as inputs change (same compute-and-cancel pattern as
  // the fingerprint applet) — derivation is deterministic and fast, so a
  // Derive button would only add a step. Children derive without a BIP39
  // passphrase (empty by convention). Words and index survive a trip to
  // the mnemonic view and back, and state resets when the modal closes
  // (its content unmounts), so derived children never linger
  useEffect(() => {
    if (view !== "bip85" || typeof childIndex !== "number") {
      return
    }
    let cancelled = false
    const compute = async () => {
      const computed = await window.api.invoke.computeBip85Mnemonic(
        props.mnemonic,
        "",
        childWords === "12" ? 12 : 24,
        childIndex
      )
      if (cancelled === false) {
        setChildMnemonic(computed)
      }
    }
    void compute()
    return () => {
      cancelled = true
    }
  }, [childIndex, childWords, props.mnemonic, view])
  if (view === "bip85") {
    return (
      <Fragment>
        {/* Word count and index share a line — dark labels next to their
            controls, centered like the rest of the applet */}
        <Box
          sx={{
            ...appletGridGap,
            alignItems: "center",
            display: "grid",
            gridTemplateColumns: "repeat(4, max-content)",
            justifyContent: "center",
          }}
        >
          {/* The BIP39 application's own parameter names ({words} and
              {index} in the spec path), so labels match the standard */}
          <Text c="dark.4" ta="left">
            {t("routes.restore.words")}:
          </Text>
          <SegmentedControl
            data={[
              { label: "12", value: "12" },
              { label: "24", value: "24" },
            ]}
            onChange={(value) => {
              setChildWords(value as "12" | "24")
            }}
            size="xs"
            value={childWords}
          />
          <Text c="dark.4" ta="left">
            {t("routes.restore.index")}:
          </Text>
          <NumberInput
            allowDecimal={false}
            allowNegative={false}
            hideControls
            max={2147483647}
            min={0}
            onChange={(value) => {
              setChildIndex(value)
              // Cleared at the event site (the effect only computes) — a
              // cleared index has no derivation to show
              if (typeof value !== "number") {
                setChildMnemonic(null)
              }
            }}
            size="xs"
            value={childIndex}
            w={80}
          />
        </Box>
        <Space h="xl" />
        {/* Empty slots while a cleared index has no derivation to show —
            numbers keep their places instead of the grid vanishing */}
        <MnemonicWordGrid
          words={
            childMnemonic === null
              ? Array.from({ length: childWords === "12" ? 12 : 24 }, () => "")
              : childMnemonic.split(" ")
          }
        />
        <Space h="md" />
        {/* Fingerprint of the derived child, following words and index */}
        <MnemonicFingerprint mnemonic={childMnemonic} />
        <Space h="xl" />
        {/* Back navigates while the group acts on the derived child, so
            it sits left of the group rather than inside it */}
        <Group gap="xs" justify="center">
          <Button
            onClick={() => {
              props.focusReturn.set(deriveButtonRef)
              props.onViewChange("mnemonic")
            }}
            size="xs"
            variant="default"
          >
            {t("common.back")}
          </Button>
          <Button.Group>
            <Button
              data-autofocus
              disabled={childMnemonic === null}
              onClick={async () => {
                if (childMnemonic !== null) {
                  await copySecretText(childMnemonic)
                }
              }}
              size="xs"
              variant="default"
            >
              {t("common.copy")}
            </Button>
            <Button
              disabled={childMnemonic === null}
              onClick={() => {
                if (childMnemonic !== null) {
                  props.onShowAsQrCode(childMnemonic)
                }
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
    )
  }
  return (
    <Fragment>
      <MnemonicWordGrid words={props.mnemonic.split(" ")} />
      <Space h="md" />
      <MnemonicFingerprint mnemonic={props.mnemonic} />
      <Space h="xl" />
      <Group gap="xs" justify="center">
        {props.onBack !== undefined ? (
          <Button onClick={props.onBack} size="xs" variant="default">
            {t("common.back")}
          </Button>
        ) : null}
        <Button.Group>
          <Button
            data-autofocus
            onClick={props.onCopy}
            size="xs"
            variant="default"
          >
            {t("common.copy")}
          </Button>
          {/* Between copy and QR like verify on the YubiKey applet —
              applet-specific actions sit in the middle, show as QR code
              closes the group */}
          <Button
            onClick={() => {
              props.onViewChange("bip85")
            }}
            ref={deriveButtonRef}
            size="xs"
            variant="default"
          >
            {t("routes.restore.deriveBip85Mnemonic")}
          </Button>
          <Button
            onClick={() => {
              props.onShowAsQrCode(props.mnemonic)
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
  )
}

interface Bip39PassphraseAppletProps {
  mnemonics: string[]
  onCopy: () => void
  onShowAsQrCode: () => void
  // Opens the mnemonic applet for a previewed mnemonic — given the link
  // that was used, which the way back returns the focus to
  onShowMnemonic: (mnemonic: string, opener: HTMLElement) => void
  passphrase: Bip39PassphraseResult["properties"]["passphrase"]
}

// The fingerprint a signing device and wallet (for example Trezor
// connected to Electrum) display for the wallet this mnemonic and
// passphrase unlock — the master node’s identity, so no derivation path
// enters or is shown (see src/utilities/crypto/bip32.ts). One section
// per mnemonic in the secret, each identified by its abbreviated words,
// so multiple mnemonics stay unambiguous
const Bip39PassphraseApplet: FunctionComponent<Bip39PassphraseAppletProps> = (
  props
) => {
  const { t } = useTranslation()
  const [fingerprints, setFingerprints] = useState<null | string[]>(null)
  useEffect(() => {
    let cancelled = false
    const compute = async () => {
      const computed: string[] = []
      for (const mnemonic of props.mnemonics) {
        computed.push(
          await window.api.invoke.computeBip32RootFingerprint(
            mnemonic,
            props.passphrase
          )
        )
      }
      if (cancelled === false) {
        setFingerprints(computed)
      }
    }
    void compute()
    return () => {
      cancelled = true
    }
  }, [props.mnemonics, props.passphrase])
  return (
    <Fragment>
      {props.mnemonics.map((mnemonic, index) => (
        <Fragment key={mnemonic}>
          {index > 0 ? <Space h="xs" /> : null}
          {/* Text labels align left (numbers align right, text does
              not); the grid column gives values a shared left edge —
              same max-content column treatment as the word grid */}
          <Box
            sx={{
              ...appletGridGap,
              display: "grid",
              gridTemplateColumns: "repeat(2, max-content)",
            }}
          >
            <Text c="dark.4" ta="left">
              {t("routes.restore.bip39Mnemonic")}:
            </Text>
            {/* A link to the mnemonic’s own applet — always underlined,
                as nothing else marks the preview as clickable */}
            <Anchor
              c="inherit"
              component="button"
              onClick={(event) => {
                props.onShowMnemonic(mnemonic, event.currentTarget)
              }}
              ta="left"
              type="button"
              underline="always"
            >
              {abbreviate(mnemonic)}
            </Anchor>
            <Text c="dark.4" ta="left">
              {t("routes.restore.bip32RootFingerprint")}:
            </Text>
            <Text ta="left">
              {fingerprints === null ? "…" : fingerprints[index]}
            </Text>
          </Box>
        </Fragment>
      ))}
      {/* A passphrase kept apart from its mnemonic has no fingerprint
          to show, only its actions */}
      {props.mnemonics.length > 0 ? <Space h="xl" /> : null}
      <Group justify="center">
        <Button.Group>
          <Button
            data-autofocus
            onClick={props.onCopy}
            size="xs"
            variant="default"
          >
            {t("common.copy")}
          </Button>
          <Button
            onClick={props.onShowAsQrCode}
            rightSection={<IconQrcode size={14} />}
            size="xs"
            variant="default"
          >
            {t("routes.restore.showAsQrCode")}
          </Button>
        </Button.Group>
      </Group>
    </Fragment>
  )
}

interface YubiKeyChallengeResponseSecretAppletProps {
  onCopy: () => void
  // A restored backup is the moment a replacement key gets programmed —
  // hands the secret to the provisioning route (see
  // src/main/routes/ProvisionYubiKey.tsx)
  onProvision: () => void
  onShowAsQrCode: () => void
  secret: YubiKeyChallengeResponseSecretResult["properties"]["secret"]
}

// A slot secret can never be read back from a YubiKey, so verification
// challenges the connected key and compares its response against the
// one the extracted secret predicts (see
// src/handlers/yubikeyChallengeResponseSecret.ts) — the honest answer to “is
// this backup the secret my key uses”
const YubiKeyChallengeResponseSecretApplet: FunctionComponent<
  YubiKeyChallengeResponseSecretAppletProps
> = (props) => {
  const { t } = useTranslation()
  const [isVerifying, setIsVerifying] = useState(false)
  const touchAwaited = useYubiKeyTouchAwaited(isVerifying)
  const [verification, setVerification] = useState<
    | null
    | { outcome: "match"; slot: Slot }
    | { outcome: "noMatch" }
    | { outcome: "error"; message: TranslationKey }
  >(null)
  const verify = async () => {
    setIsVerifying(true)
    setVerification(null)
    const result = await window.api.invoke.verifyYubiKeyChallengeResponseSecret(
      props.secret
    )
    setIsVerifying(false)
    if (result.success === false) {
      setVerification({
        outcome: "error",
        message:
          result.yubikeyErrorCode !== undefined
            ? yubikeyErrorMessage(result.yubikeyErrorCode)
            : "common.couldNotCommunicateWithYubiKey",
      })
    } else if (result.slot === null) {
      setVerification({ outcome: "noMatch" })
    } else {
      setVerification({ outcome: "match", slot: result.slot })
    }
  }
  return (
    <Fragment>
      <Group justify="center">
        <Button.Group>
          <Button
            data-autofocus
            onClick={props.onCopy}
            size="xs"
            variant="default"
          >
            {t("common.copy")}
          </Button>
          <Button onClick={props.onProvision} size="xs" variant="default">
            {t("routes.restore.provision")}
          </Button>
          <Button
            disabled={isVerifying}
            loading={isVerifying}
            onClick={() => {
              void verify()
            }}
            size="xs"
            variant="default"
          >
            {t("routes.restore.verify")}
          </Button>
          <Button
            onClick={props.onShowAsQrCode}
            rightSection={<IconQrcode size={14} />}
            size="xs"
            variant="default"
          >
            {t("routes.restore.showAsQrCode")}
          </Button>
        </Button.Group>
      </Group>
      {touchAwaited === true ? (
        <Fragment>
          <Space h="md" />
          <Text size="sm" ta="center">
            {t("common.touchYubiKey")}
          </Text>
        </Fragment>
      ) : null}
      {verification !== null ? (
        <Fragment>
          <Space h="md" />
          <Text
            c={verification.outcome === "match" ? undefined : "red"}
            size="sm"
            ta="center"
          >
            {verification.outcome === "match"
              ? t("routes.restore.provisionedInSlot", {
                  slot: verification.slot,
                })
              : verification.outcome === "noMatch"
                ? t("routes.restore.notProvisionedOnYubiKey")
                : t(verification.message)}
          </Text>
        </Fragment>
      ) : null}
    </Fragment>
  )
}

interface TotpAppletProps {
  onShowAsQrCode: () => void
  secret: TotpUriResult["properties"]["secret"]
}

const TotpApplet: FunctionComponent<TotpAppletProps> = (props) => {
  const { t } = useTranslation()
  const getTimeRemaining = () => {
    const now = new Date()
    const seconds = now.getSeconds()
    const milliseconds = now.getMilliseconds()
    return (((seconds + milliseconds / 1000) % 30) / 30) * 100
  }
  const [token, setToken] = useState<string>(
    window.api.invokeSync.generateToken(props.secret)
  )
  const [timeRemaining, setTimeRemaining] = useState<number>(getTimeRemaining())
  useEffect(() => {
    let previousTimeRemaining: null | number = null
    const timer = setInterval(() => {
      const nextTimeRemaining = getTimeRemaining()
      if (
        previousTimeRemaining !== null &&
        previousTimeRemaining > nextTimeRemaining
      ) {
        setToken(window.api.invokeSync.generateToken(props.secret))
      }
      setTimeRemaining(nextTimeRemaining)
      previousTimeRemaining = nextTimeRemaining
    }, 100)
    return () => {
      clearInterval(timer)
    }
  }, [props.secret])
  return (
    <Fragment>
      <Box
        sx={{
          ...appletGridGap,
          display: "grid",
          gridTemplateColumns: "repeat(2, max-content)",
        }}
      >
        <Text c="dark.4" ta="left">
          {t("routes.restore.token")}:
        </Text>
        <Text ta="left">
          {token}{" "}
          <RingProgress
            roundCaps
            sections={[
              { value: timeRemaining, color: "dark.4" },
              { value: 100 - timeRemaining, color: "pink" },
            ]}
            size={18}
            sx={{
              display: "inline-block",
              verticalAlign: "text-top",
            }}
            thickness={2}
          />
        </Text>
      </Box>
      <Space h="xl" />
      <Group justify="center">
        <Button.Group>
          {/* Copies the current token (the value pasted into a login) —
              the handler lives here, next to the token state, rather
              than at the call site like the other applets. The QR
              deliberately differs from the copy: it shows the full
              otpauth URI (what phone authenticators scan to enroll),
              never the short-lived token */}
          <Button
            data-autofocus
            onClick={async () => {
              await copySecretText(token)
            }}
            size="xs"
            variant="default"
          >
            {t("common.copy")}
          </Button>
          <Button
            onClick={props.onShowAsQrCode}
            rightSection={<IconQrcode size={14} />}
            size="xs"
            variant="default"
          >
            {t("routes.restore.showAsQrCode")}
          </Button>
        </Button.Group>
      </Group>
    </Fragment>
  )
}

// What a highlight is called — the title of its applet modal
const appletTitles: Record<Result["type"], TranslationKey> = {
  bip39Mnemonic: "routes.restore.bip39Mnemonic",
  bip39Passphrase: "routes.restore.bip39Passphrase",
  totpUri: "routes.restore.totpUri",
  yubikeyChallengeResponseSecret:
    "routes.restore.yubikeyChallengeResponseSecret",
}

// A highlight as opened — its extraction result and every BIP39 mnemonic
// of the secret, which the passphrase applet pairs the passphrase with
interface Applet {
  mnemonics: string[]
  result: Result
}

interface AppletModalProps {
  // Kept after closing, so content stays stable while the modal fades
  // out
  applet: null | Applet
  onClose: () => void
  onProvision: (
    secret: YubiKeyChallengeResponseSecretResult["properties"]["secret"]
  ) => void
  opened: boolean
}

// One modal for every highlighted value, with views for what belongs to
// the value (the applet, the BIP85 view of a mnemonic, a mnemonic linked
// from the passphrase applet), each with a way back. The QR code of
// whatever value an applet hands over is a modal of its own over this
// one — a view would resize the modal around the QR code and back.
// Titles are nouns naming the value inspected and no button is primary
// (unlike action modals, whose title is verb + object) — nothing here is
// submitted. The BIP85 view is the exception: its title is the action
// and names the parent mnemonic, which is no longer on screen there, so
// a derived child stays tied to the mnemonic it comes from
const AppletModal: FunctionComponent<AppletModalProps> = (props) => {
  const { t } = useTranslation()
  const [mnemonicView, setMnemonicView] = useState<MnemonicView>("mnemonic")
  // Closing only flips showQrCodeModal — the value survives so the QR
  // code stays stable while its modal fades out
  const [qrCodeValue, setQrCodeValue] = useState<null | string>(null)
  const [showQrCodeModal, setShowQrCodeModal] = useState(false)
  const showQrCode = (value: string) => {
    setQrCodeValue(value)
    setShowQrCodeModal(true)
  }
  // Mnemonic reached from a preview of the passphrase applet, shown in
  // place of that applet until Back returns to it
  const [linkedMnemonic, setLinkedMnemonic] = useState<null | string>(null)
  // The modal swaps what it shows (a mnemonic, its derived child, the
  // mnemonic linked from a passphrase), and its focus follows — to the
  // new view’s marked action on the way in, as the button that led
  // there is gone, and back to that button on the way back (see
  // src/main/utilities/focus.ts). Its initial focus comes with the
  // modal (see src/main/components/Modal.tsx)
  const viewFocusReturn = useFocusReturnTarget()
  const linkedMnemonicOpenerRef = useRef<null | HTMLElement>(null)
  const modalRef = useFocusOnShow<HTMLDivElement>(
    `${mnemonicView}:${linkedMnemonic !== null}`,
    false,
    viewFocusReturn
  )
  // Views reset when the modal opens rather than when it closes, which
  // would swap views while it fades out — adjusted while rendering
  // rather than in an effect (React’s pattern for state that follows
  // props)
  const [wasOpened, setWasOpened] = useState(props.opened)
  if (props.opened !== wasOpened) {
    setWasOpened(props.opened)
    if (props.opened === true) {
      setLinkedMnemonic(null)
      setMnemonicView("mnemonic")
      setShowQrCodeModal(false)
    }
  }
  const result = props.applet === null ? null : props.applet.result
  // The mnemonic on show, if any — the highlighted one or the one linked
  // from the passphrase applet
  const mnemonic =
    result !== null && result.type === "bip39Mnemonic"
      ? result.string
      : linkedMnemonic
  let title: null | string = null
  if (mnemonic !== null) {
    title =
      mnemonicView === "bip85"
        ? t("routes.restore.deriveBip85MnemonicFrom", {
            mnemonic: abbreviate(mnemonic),
          })
        : t(appletTitles.bip39Mnemonic)
  } else if (result !== null) {
    title = t(appletTitles[result.type])
  }
  return (
    <Fragment>
      <Modal
        centered
        layer="task"
        onClose={props.onClose}
        opened={props.opened}
        ref={modalRef}
        // Sized by its content — every applet bounds its own width (the
        // word grid wraps into fixed columns, fingerprint and token
        // lines are short)
        size="auto"
        title={title}
      >
        <Text component="div" size="sm">
          {props.applet !== null &&
          result !== null &&
          result.type === "bip39Passphrase" ? (
            // Hidden rather than unmounted while a linked mnemonic
            // shows, so fingerprints are not recomputed on the way back
            <Box sx={{ display: linkedMnemonic === null ? undefined : "none" }}>
              <Bip39PassphraseApplet
                mnemonics={props.applet.mnemonics}
                onCopy={async () => {
                  await copySecretText(result.properties.passphrase)
                }}
                onShowAsQrCode={() => {
                  showQrCode(result.properties.passphrase)
                }}
                onShowMnemonic={(linked, opener) => {
                  linkedMnemonicOpenerRef.current = opener
                  setLinkedMnemonic(linked)
                }}
                passphrase={result.properties.passphrase}
              />
            </Box>
          ) : null}
          {mnemonic !== null ? (
            <Bip39MnemonicApplet
              focusReturn={viewFocusReturn}
              mnemonic={mnemonic}
              onBack={
                linkedMnemonic === null
                  ? undefined
                  : () => {
                      viewFocusReturn.set(linkedMnemonicOpenerRef)
                      setLinkedMnemonic(null)
                    }
              }
              onCopy={async () => {
                await copySecretText(mnemonic)
              }}
              onShowAsQrCode={showQrCode}
              onViewChange={setMnemonicView}
              view={mnemonicView}
            />
          ) : null}
          {result !== null && result.type === "totpUri" ? (
            <TotpApplet
              // The full otpauth URI (see TotpApplet)
              onShowAsQrCode={() => {
                showQrCode(result.string)
              }}
              secret={result.properties.secret}
            />
          ) : null}
          {result !== null &&
          result.type === "yubikeyChallengeResponseSecret" ? (
            <YubiKeyChallengeResponseSecretApplet
              onCopy={async () => {
                await copySecretText(result.properties.secret)
              }}
              onProvision={() => {
                props.onProvision(result.properties.secret)
              }}
              onShowAsQrCode={() => {
                showQrCode(result.properties.secret)
              }}
              secret={result.properties.secret}
            />
          ) : null}
        </Text>
      </Modal>
      {/* A viewer, so it shows above the applet modal (see
          src/main/utilities/layers.ts) */}
      <QrCodeModal
        onClose={() => setShowQrCodeModal(false)}
        opened={
          props.opened === true &&
          showQrCodeModal === true &&
          qrCodeValue !== null
        }
        value={qrCodeValue ?? ""}
      />
    </Fragment>
  )
}

// What a view that only needs a block does with it — the payload, and
// the text the block’s QR code holds, which is what a block is hashed
// from (see src/main/routes/VerifyBlockIntegrity.tsx)
export type HandlePayload = (
  payload: Payload | LegacyPayload,
  code: string
) => Promise<boolean>

// What a scanned code holds, when it is a block — any QR code can be
// scanned or dropped, and only a block is worth a passphrase. Legacy
// payloads carry iv and headers as well; salt and data are what every
// payload shares
export const parsePayload = (code: string): null | Payload | LegacyPayload => {
  try {
    const payload: unknown = JSON.parse(code)
    if (
      payload !== null &&
      typeof payload === "object" &&
      "salt" in payload &&
      typeof payload.salt === "string" &&
      payload.salt !== "" &&
      "data" in payload &&
      typeof payload.data === "string" &&
      payload.data !== ""
    ) {
      return payload as Payload | LegacyPayload
    }
  } catch {
    // Not JSON, so not a block
  }
  return null
}

interface RestoreProps {
  exportMode?: boolean
  handlePayload?: HandlePayload
  // Leaves the scanner for the view that led to it (see scanHint below)
  onBack?: () => void
}

const Restore: FunctionComponent<RestoreProps> = (props) => {
  const navigate = useNavigate()
  // Done leaves through the trigger, like every control that leaves a
  // view — a restore under way is asked about first
  const trigger = useMenuTrigger()
  const { t } = useTranslation()
  const scannerRef = useRef<ScannerRef>(null)
  // The scanner’s hint, whose “choose” opens the system’s dialog for a
  // block saved as a file — the keyboard’s way to what is otherwise
  // dropped (see src/main/components/ChooseHint.tsx). Shown while the
  // scanner is idle only: a scan under way takes neither a drop nor a
  // chosen file, so its hints are plain text
  // A view that scans a block after others, and can do without it,
  // gives a way back to them: the hint then asks for another block and
  // offers to go back, as the scanner has no button of its own
  const scanHint = (
    key:
      | "routes.restore.scanDropOrChooseBlock"
      | "routes.restore.scanDropOrChooseNextBlock"
  ) => {
    return (
      <ChooseHint
        i18nKey={
          props.onBack !== undefined
            ? "routes.restore.scanDropOrChooseAnotherBlockOrGoBack"
            : key
        }
        onBack={props.onBack}
        onChooseFile={() => {
          void scannerRef.current?.chooseFile()
        }}
      />
    )
  }
  // What a scan under way shows: what to scan, and the way out of it,
  // named for what it does — it stops the camera or the screen
  // recording, whichever the scanner is using, and nothing else: the
  // blocks scanned so far are kept, and the scanner is back to where
  // a block is dropped or chosen. The words for it are a link that
  // does what Escape does (see src/main/components/EscapeHint.tsx)
  const stopHint = (sourceType: ScannerSourceType, nextBlock: boolean) => {
    return (
      <EscapeHint
        i18nKey={
          sourceType === "device"
            ? nextBlock === true
              ? "routes.restore.scanNextBlockOrStopCamera"
              : "routes.restore.scanBlockOrStopCamera"
            : nextBlock === true
              ? "routes.restore.scanNextBlockOrStopScreenRecording"
              : "routes.restore.scanBlockOrStopScreenRecording"
        }
        onAction={() => {
          scannerRef.current?.cancel()
        }}
      />
    )
  }
  // The notification of a block of a blockset that turns up a second
  // time — scanned, dropped or chosen alike. It says what happened,
  // which nothing else does, and offers nothing: what to do next is the
  // scanner’s badge to say, which shows on and whose words for the
  // actions (choose, stop) are links
  const showBlockAlreadyScannedNotification = () => {
    showInNotificationSlot(blockNotificationSlot, {
      message: t("routes.restore.blockAlreadyScanned"),
    })
  }
  // The notification that asks for the next block, once a block of a
  // blockset is unlocked with more to come — the first, which the
  // passphrase was just given for and which shows no secret, and every
  // one after it. It says what the badge then says, where it is seen:
  // the badge changes by a word, and what to do next should not be
  // wondered at. In plain text and with nothing to offer, as the badge
  // holds the links — a scan under way is asked to go on, and a
  // scanner that is idle for a block by any of its ways
  const showNextBlockNotification = () => {
    showInNotificationSlot(blockNotificationSlot, {
      message:
        scannerRef.current !== null &&
        scannerRef.current.isUsingCamera() === true ? (
          t("routes.restore.scanNextBlock")
        ) : (
          <ChooseHint i18nKey="routes.restore.scanDropOrChooseNextBlock" />
        ),
    })
  }
  // The main process holds the blockset restore in progress and answers
  // each call about a block with one outcome, which says what to show
  // or ask next (see the outcomes in src/handlers/restore.ts). The view
  // makes one call at a time. While a block is being tried, the drop
  // target is off and another block is ignored. While a passphrase is
  // being tried, its prompt stays open, and no block comes while a
  // modal shows
  const restoringBlockRef = useRef(false)
  const [isRestoringBlock, setIsRestoringBlock] = useState(false)
  const [showNotPartOfBlocksetModal, setShowNotPartOfBlocksetModal] =
    useState(false)
  const [showNoPassphraseModal, setShowNoPassphraseModal] = useState(false)
  // Whether the passphrase prompt was reached from the “No passphrase”
  // modal, for the block last scanned — it then offers to unlock
  // without a passphrase. Cleared when another block comes, so the
  // button stays while the prompt fades
  const [
    passphraseModalFromNoPassphraseModal,
    setPassphraseModalFromNoPassphraseModal,
  ] = useState(false)
  // Why a block could not be unlocked when no passphrase is at fault —
  // shown in a modal of its own, as the passphrase prompt has nothing
  // to ask
  const [blockError, setBlockError] = useState<null | ErrorState<
    | "routes.restore.couldNotUnlockBlock"
    | "routes.restore.restoringBlockRequiresNewerVersion"
  >>(null)
  const codeRef = useRef<string>(null)
  const scannedCodesRef = useRef<Set<string>>(new Set())
  const [showPassphraseModal, setShowPassphraseModal] = useState(false)
  const [isUnlocking, setIsUnlocking] = useState(false)
  const [passphraseError, setPassphraseError] = useState<null | TranslationKey>(
    null
  )
  const [showScanNextBlockBadge, setShowScanNextBlockBadge] = useState(false)
  const [secret, setSecret] = useState<null | string>(null)
  // A block created for its detached archive alone — what it carries as
  // its secret is a stand-in or nothing, so the view offers the archive
  // in place of showing or copying a secret (see archiveOnlySecret in
  // src/utilities/core/block.ts)
  const [archiveOnly, setArchiveOnly] = useState(false)
  // The codes of the blocks the secret was restored from, and their
  // hashes once the user asks to verify integrity — a step that takes
  // the place of the result until it is left (see
  // src/main/components/VerifyIntegrity.tsx)
  const [restoredBlockCodes, setRestoredBlockCodes] = useState<string[]>([])
  const [restoredBlockHashes, setRestoredBlockHashes] = useState<string[]>([])
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  // Focus follows what the view shows: the scanner’s start button takes
  // it as the view opens, the result takes it from the scanner it
  // replaces, and the secret from the button that showed it — each
  // time the control that had the focus is gone (see
  // src/main/utilities/focus.ts)
  const viewRef = useFocusOnShow<HTMLDivElement>(
    `${secret !== null}:${showSecret}:${verifyingIntegrity}`
  )
  // Closing only flips showAppletModal — the applet survives so content
  // stays stable while the modal fades out
  const [applet, setApplet] = useState<null | Applet>(null)
  const [showAppletModal, setShowAppletModal] = useState(false)
  // Present when the restored block pairs with a detached archive — held
  // opaquely and handed back verbatim (see src/handlers/detachedArchive.ts)
  const [detachedArchive, setDetachedArchive] =
    useState<null | DetachedArchive>(null)
  const [isRestoringDetachedArchive, setIsRestoringDetachedArchive] =
    useState(false)
  // The view is out of reach while the archive is restored (the loading
  // cover makes it inert), which takes the focus from the control that
  // started it — it gets the focus back once the restoration ends
  useRestoreFocusAfter(isRestoringDetachedArchive)
  // A detached archive being restored when the view is left is stopped
  // by the main process — what it extracted stays (see
  // src/utilities/ipc/senderRun.ts)
  // The ref lets a restoration that was waiting on the folder dialog
  // when the view was left see that it was, and start nothing
  const leftRef = useRef(false)
  useEffect(() => {
    leftRef.current = false
    return () => {
      leftRef.current = true
      void window.api.invoke.cancelArchiveRun()
    }
  }, [])
  useLeavePrompt(
    isRestoringDetachedArchive,
    "common.stopRestore",
    "common.stopRestoreDescription",
    "common.stop"
  )
  // Leaving the view stops a blockset restore in progress, whose blocks
  // would have to be scanned again — never at once with the archive
  // above, which is restored once the blockset is
  useLeavePrompt(
    showScanNextBlockBadge === true && secret === null,
    "common.stopRestore",
    "routes.restore.stopBlocksetRestoreDescription",
    "common.stop"
  )
  // Why the archive was not restored — a file refused and a restoration
  // that failed alike, said in a modal as everything that follows a
  // file being dropped or chosen is: it shows wherever the view is
  // scrolled to, which matters for a restoration that fails, as what it
  // extracted before failing is to be deleted (see the restoration
  // sections of docs/technical-documentation/detached-archive.md)
  const [error, setError] = useState<null | ErrorState<
    | "routes.restore.archiveFailedVerification"
    | "routes.restore.couldNotRestoreArchive"
    | "routes.restore.restoringArchiveRequiresNewerVersion"
  >>(null)
  useEffect(() => {
    return () => {
      void window.api.invoke.resetRestoreSession()
    }
  }, [])
  // Show what a call about a block returned — the block’s code, and
  // what the user entered for it, if anything, which tells where an
  // error shows
  const handleResult = (
    result: RestoreResult,
    code: string,
    entered: null | "passphrase" | "passphraseAndYubiKey"
  ) => {
    // The view was left while the call ran
    if (leftRef.current === true) {
      return
    }
    if (result.outcome === "secret") {
      hideNotificationSlot(blockNotificationSlot)

      scannerRef.current?.stop()
      // The blocks collected for a blockset, then the one that restored
      // the secret
      setRestoredBlockCodes([...scannedCodesRef.current, code])
      scannedCodesRef.current.clear()

      setSecret(result.message)
      setArchiveOnly(result.archiveOnly === true)

      if (result.detachedArchive !== undefined) {
        setDetachedArchive(result.detachedArchive)
      }
      return
    }
    if (result.outcome === "nextBlockRequired") {
      showNextBlockNotification()
      scannerRef.current?.clear()
      if (
        scannerRef.current !== null &&
        scannerRef.current.isUsingCamera() === true
      ) {
        scannerRef.current?.start()
      }
      scannedCodesRef.current.add(code)
      setShowScanNextBlockBadge(true)
      setShowPassphraseModal(false)
      setPassphraseError(null)
      return
    }
    // Every other outcome shows a modal — the camera stops
    scannerRef.current?.stop()
    if (result.outcome === "passphraseRequired") {
      setPassphraseError(null)
      setShowPassphraseModal(true)
    } else if (result.outcome === "noPassphraseConfirmationRequired") {
      setShowPassphraseModal(false)
      setShowNoPassphraseModal(true)
    } else if (result.outcome === "notPartOfBlockset") {
      setShowNotPartOfBlocksetModal(true)
    } else if (entered === null) {
      // The user entered no passphrase, so the error shows in a modal
      // of its own, not in the passphrase prompt
      setShowPassphraseModal(false)
      setBlockError({
        message:
          result.unsupportedVersion === true
            ? "routes.restore.restoringBlockRequiresNewerVersion"
            : "routes.restore.couldNotUnlockBlock",
      })
    } else if (result.yubikeyErrorCode !== undefined) {
      setPassphraseError(yubikeyErrorMessage(result.yubikeyErrorCode))
      setShowPassphraseModal(true)
    } else {
      setPassphraseError(
        result.unsupportedVersion === true
          ? "routes.restore.restoringBlockRequiresNewerVersion"
          : entered === "passphrase"
            ? "routes.restore.couldNotUnlockBlock"
            : "routes.restore.couldNotUnlockBlockYubiKey"
      )
      setShowPassphraseModal(true)
    }
  }
  // The block last scanned, dropped or chosen, with its code — every
  // call names the block it is about
  const readBlock = (): null | {
    code: string
    payload: Payload | LegacyPayload
  } => {
    const code = codeRef.current
    if (code === null || code === "") {
      return null
    }
    const payload = parsePayload(code)
    if (payload === null) {
      return null
    }
    return { code: code, payload: payload }
  }
  // Restore the block that was scanned, dropped or chosen. The main
  // process says what the block needs, or restores it when it is part
  // of the blockset restore in progress
  const restoreBlock = async () => {
    const block = readBlock()
    if (block === null) {
      return
    }
    if (props.exportMode === true && props.handlePayload !== undefined) {
      scannerRef.current?.stop()
      await props.handlePayload(block.payload, block.code)
      return
    }
    restoringBlockRef.current = true
    setIsRestoringBlock(true)
    try {
      handleResult(
        await window.api.invoke.restoreBlock(block.payload),
        block.code,
        null
      )
    } finally {
      restoringBlockRef.current = false
      setIsRestoringBlock(false)
    }
  }
  // Restore the block of a blockset with no passphrase, once the user
  // has been told that the blockset was created with none
  const restoreBlocksetBlockWithNoPassphrase = async () => {
    const block = readBlock()
    if (block === null) {
      return
    }
    handleResult(
      await window.api.invoke.restoreBlocksetBlockWithNoPassphrase(
        block.payload
      ),
      block.code,
      null
    )
  }
  // Stop the blockset restore in progress — its blocks can be scanned
  // again. The main process handles calls in the order they are sent,
  // so a call made after this one finds the new session
  const stopBlocksetRestore = () => {
    void window.api.invoke.resetRestoreSession()
    scannedCodesRef.current.clear()
    hideNotificationSlot(blockNotificationSlot)
    setShowScanNextBlockBadge(false)
  }
  // Scan on after a prompt about a block was closed or cancelled. The
  // blockset restore in progress, if any, stays as it is: its next
  // block is asked for again
  const resumeScanning = () => {
    scannerRef.current?.clear()
    if (
      scannerRef.current !== null &&
      scannerRef.current.isUsingCamera() === true
    ) {
      scannerRef.current?.start()
    }
    if (showScanNextBlockBadge === true) {
      showNextBlockNotification()
    }
  }
  // Unlocked is a secret in hand, whatever it holds — an empty one is
  // still a block that unlocked
  if (secret !== null) {
    // Restore the detached archive from a file, dropped or chosen
    // alike — only the archive the block points at is taken, and one
    // restoration at a time, as a second would stop the first (see
    // src/utilities/ipc/senderRun.ts)
    const restoreArchive = async (name: string, filePath: string) => {
      if (detachedArchive === null || isRestoringDetachedArchive === true) {
        return
      }
      // Any other file is refused out loud — one that is no archive,
      // or an archive that is not this block’s (renamed, a copy,
      // another block’s), whose expected name the badge shows. Either
      // would otherwise be taken in silence, as if nothing had been
      // dropped or chosen. Said in a notification, as nothing ran (see
      // src/main/utilities/refusalNotification.ts) — a restoration
      // that failed is said in the modal
      if (name.endsWith(".superbacked") === false) {
        showRefusalNotification("routes.restore.fileNotAnArchive")
        return
      }
      if (name.replace(/\.superbacked$/, "") !== detachedArchive.filename) {
        showRefusalNotification("routes.restore.fileNotExpectedArchive")
        return
      }
      const saveDialogReturnValue = await window.api.invoke.chooseDirectory(
        t("handlers.restoreDetachedArchive.chooseWhereToRestoreDetachedArchive")
      )
      if (saveDialogReturnValue.canceled === true || leftRef.current === true) {
        return
      }
      const outputDir = saveDialogReturnValue.filePath
      setIsRestoringDetachedArchive(true)
      try {
        const result = await window.api.invoke.restoreDetachedArchive(
          filePath,
          outputDir,
          detachedArchive.blockContent
        )
        if (result.success === false) {
          setError({
            // An archive that failed verification has been extracted
            // by then — said apart, as what it left is to be deleted
            message:
              result.unsupportedVersion === true
                ? "routes.restore.restoringArchiveRequiresNewerVersion"
                : result.verificationFailed === true
                  ? "routes.restore.archiveFailedVerification"
                  : "routes.restore.couldNotRestoreArchive",
          })
        } else if (result.success) {
          showNotificationWithButton({
            message: t("routes.restore.archiveRestored"),
            buttonLabel: t("common.show"),
            buttonOnClick: () => {
              void window.api.invoke.openPath(outputDir)
            },
            slot: archiveRestoredNotificationSlot,
          })
        }
      } catch {
        setError({ message: "routes.restore.couldNotRestoreArchive" })
      } finally {
        setIsRestoringDetachedArchive(false)
      }
    }
    // The keyboard’s way to what is otherwise dropped: the system’s
    // dialog, whose answer is taken like a drop (see
    // src/main/components/ChooseHint.tsx). An archive-only block
    // offers it as a button too, as restoring the archive is then
    // all there is to do
    const chooseArchive = async () => {
      const [file] = await window.api.invoke.chooseFiles("archive")
      if (file !== undefined) {
        await restoreArchive(file.name, file.absolutePath)
      }
    }
    // Verifying integrity is offered whatever the view shows of the
    // secret — the hashes are computed when asked for
    const verifyIntegrityButton = (
      <Button
        onClick={async () => {
          setRestoredBlockHashes(
            await window.api.invoke.computeBlockHashes(restoredBlockCodes)
          )
          setVerifyingIntegrity(true)
        }}
        variant="default"
      >
        {t("routes.restore.verifyIntegrity")}
      </Button>
    )
    // In place of the result, whose drop target takes an archive — the
    // step has its own, for saved hashes
    if (verifyingIntegrity === true) {
      return (
        <VerifyIntegrity
          blockHashes={restoredBlockHashes}
          onBack={() => {
            setVerifyingIntegrity(false)
          }}
          // Done with verifying, not with the secret — back to the
          // result
          onDone={() => {
            setVerifyingIntegrity(false)
          }}
        />
      )
    }
    // What restores the archive, there for as long as the block is
    // open — whether its secret is shown or not: the drop target and
    // its hint, and what a restoration shows as it runs and when it
    // fails
    const archiveElements = (
      <Fragment>
        {detachedArchive === null ? null : (
          <Fragment>
            <Dropzone
              filesOnly
              // None is taken while an archive is being restored, when
              // a second restoration would stop the first — the cover
              // shown meanwhile turns every drop away (see
              // src/main/components/Dropzone.tsx)
              onDrop={async (files: FileWithPath[]) => {
                // Of several files, the archive the block points at is
                // the one taken — else the first, to say why not
                const file =
                  files.find((droppedFile) => {
                    return (
                      droppedFile.name ===
                      `${detachedArchive.filename}.superbacked`
                    )
                  }) ?? files[0]
                if (file !== undefined) {
                  await restoreArchive(
                    file.name,
                    window.api.getPathForFile(file)
                  )
                }
              }}
            />
            <ActionBadge color="dark">
              <ChooseHint
                i18nKey="routes.restore.dropOrChooseArchiveToRestore"
                onChooseFile={chooseArchive}
                values={{
                  filename: `${detachedArchive.filename}.superbacked`,
                }}
              />
            </ActionBadge>
          </Fragment>
        )}
        <ErrorModal error={error} onClose={() => setError(null)} />
        <Loading
          count={1}
          dialog="routes.restore.restoringArchive"
          visible={isRestoringDetachedArchive}
        />
      </Fragment>
    )
    // With an archive to restore, the badge is fixed over the window’s
    // bottom edge — a secret taller than the window scrolls under it,
    // so the view keeps its last lines and buttons clear of it
    const archiveViewStyle =
      detachedArchive === null
        ? undefined
        : { paddingBlock: floatingActionBadgeClearance }
    if (showSecret === true) {
      const nodes: ReactNode[] = []
      // Mnemonics feed the passphrase applet, which shows the
      // fingerprint each gives with the passphrase — collected over the
      // whole secret wherever they sit, as the mnemonic is usually on
      // another line than the passphrase and may come after it, and
      // deduped so a repeated mnemonic yields one fingerprint section
      // (which also makes the mnemonic a safe React key). A secret that
      // holds none shows the passphrase on its own
      const bip39Mnemonics = Array.from(
        new Set(
          extract(secret)
            .filter((result) => result.type === "bip39Mnemonic")
            .map((result) => result.string)
        )
      )
      const lines = secret.split(/\n/)
      for (const line of lines) {
        if (line === "") {
          nodes.push(<Space h="lg" key={`node-${nodes.length}`} />)
        } else {
          const lineNodes: ReactNode[] = []
          const results = extract(line)
          let startIndex = 0
          if (results.length === 0) {
            lineNodes.push(line)
          } else {
            for (const result of results) {
              lineNodes.push(line.substring(startIndex, result.start))
              lineNodes.push(
                <SmartMark
                  key={`line-node-${lineNodes.length}`}
                  onOpen={() => {
                    setApplet({ mnemonics: bip39Mnemonics, result: result })
                    setShowAppletModal(true)
                  }}
                >
                  {line.substring(result.start, result.end)}
                </SmartMark>
              )
              startIndex = result.end
            }
            lineNodes.push(line.substring(startIndex))
          }
          // Same line height as the secret input of the create view
          // (see src/main/components/SecretTextareaWithUsage.tsx) —
          // lines would otherwise inherit the tighter one that comes
          // with size sm, and wrapped highlights would sit closer
          // together than they did when the secret was typed
          nodes.push(
            <Text key={`node-${nodes.length}`} lh="md">
              {lineNodes}
            </Text>
          )
        }
      }
      return (
        <Fragment>
          {archiveElements}
          <Container ref={viewRef} style={archiveViewStyle}>
            {/* A container, not the paragraph Text is by default: each
                line is a paragraph of its own, with spacers between */}
            <Text
              component="div"
              size="sm"
              sx={{
                overflowWrap: "anywhere",
                whiteSpace: "pre-wrap",
              }}
              ta="left"
            >
              {nodes}
            </Text>
            <Space h="lg" />
            <Button.Group sx={{ display: "inline-block" }}>
              <Button
                data-autofocus
                onClick={async () => {
                  await copySecretText(secret)
                }}
                variant="default"
              >
                {t("common.copy")}
              </Button>
              {verifyIntegrityButton}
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
          <AppletModal
            applet={applet}
            onClose={() => setShowAppletModal(false)}
            onProvision={(yubikeySecret) => {
              setShowAppletModal(false)
              void navigate("/provision-yubikey", {
                state: { yubikeySecret: yubikeySecret },
              })
            }}
            opened={showAppletModal === true && applet !== null}
          />
        </Fragment>
      )
    } else {
      return (
        <Fragment>
          {archiveElements}
          <Container ref={viewRef} style={archiveViewStyle}>
            {archiveOnly === true ? (
              // Restoring the archive is what the view is for, so its
              // button comes first and takes the focus
              <Button.Group sx={{ display: "inline-block" }}>
                <Button
                  data-autofocus
                  onClick={chooseArchive}
                  variant="default"
                >
                  {t("routes.restore.chooseAndRestoreArchive")}
                </Button>
                {verifyIntegrityButton}
                <Button
                  onClick={() => {
                    trigger(startScreenPath)
                  }}
                  variant="default"
                >
                  {t("common.done")}
                </Button>
              </Button.Group>
            ) : (
              <Button.Group sx={{ display: "inline-block" }}>
                <Button
                  data-autofocus
                  onClick={async () => {
                    await copySecretText(secret)
                  }}
                  variant="default"
                >
                  {t("common.copy")}
                </Button>
                <Button
                  onClick={() => {
                    setShowSecret(true)
                  }}
                  variant="default"
                >
                  {t("routes.restore.showSecret")}
                </Button>
                {verifyIntegrityButton}
                <Button
                  onClick={() => {
                    trigger(startScreenPath)
                  }}
                  variant="default"
                >
                  {t("common.done")}
                </Button>
              </Button.Group>
            )}
          </Container>
        </Fragment>
      )
    }
  } else {
    return (
      <Container ref={viewRef}>
        <Scanner
          autoBeep={false}
          autoStop={false}
          badge={
            showScanNextBlockBadge === true
              ? scanHint("routes.restore.scanDropOrChooseNextBlock")
              : scanHint("routes.restore.scanDropOrChooseBlock")
          }
          dropzone={isRestoringBlock === false}
          handleCode={(code) => {
            // One block at a time — a block chosen while another is
            // being tried is ignored
            if (restoringBlockRef.current === true) {
              scannerRef.current?.clear()
              return true
            }
            // A code that is not a block is passed over before
            // anything is asked — a passphrase could unlock nothing.
            // The scanner lets go of the image it took of it, and a
            // camera goes on looking for one that is, while a file
            // dropped or chosen is refused by the scanner
            if (parsePayload(code) === null) {
              scannerRef.current?.clear()
              return false
            }
            // A block of the blockset scanned a second time is said to
            // be, with the sound of a block scanned, and the camera
            // scans on: there is nothing to unlock, so nothing to stop
            // for. The scanner hands a code over as it comes into
            // sight, so this is said once for as long as the block is
            // held in front of the camera
            if (scannedCodesRef.current.has(code) === true) {
              scannerRef.current?.clear()
              scannerRef.current?.beep()
              showBlockAlreadyScannedNotification()
              return true
            }
            // Said of the block before, or asked before this one came
            hideNotificationSlot(blockNotificationSlot)
            codeRef.current = code
            // Another block — its passphrase prompt offers to unlock
            // without a passphrase only once it is reached from the
            // “No passphrase” modal (see the prompt below)
            setPassphraseModalFromNoPassphraseModal(false)
            scannerRef.current?.beep()
            // The camera is paused while the block is tried — it stays
            // open, so it resumes at once when the next block of a
            // blockset is required, while a camera that was stopped
            // takes time to open again. It is stopped for every
            // outcome that shows a modal (see handleResult above)
            scannerRef.current?.pause()
            setPassphraseError(null)
            void restoreBlock()
            return true
          }}
          ref={scannerRef}
          stopOnEscape={true}
          streamingBadge={(sourceType) => {
            return stopHint(sourceType, showScanNextBlockBadge)
          }}
        />
        <PassphraseModal
          error={passphraseError}
          isUnlocking={isUnlocking}
          onClose={() => {
            resumeScanning()
            setShowPassphraseModal(false)
            setPassphraseError(null)
          }}
          onReset={() => {
            setPassphraseError(null)
          }}
          onSubmit={async (passphrase, options) => {
            const block = readBlock()
            if (block === null) {
              return
            }
            const slot =
              options.yubikey === true ? toSlot(options.slot) : undefined
            setPassphraseError(null)
            setIsUnlocking(true)
            // Whatever way the attempt ends — the modal cannot be
            // closed while it says it is unlocking
            try {
              handleResult(
                await window.api.invoke.unlockBlock(
                  block.payload,
                  passphrase,
                  slot
                ),
                block.code,
                slot === undefined ? "passphrase" : "passphraseAndYubiKey"
              )
            } finally {
              setIsUnlocking(false)
            }
          }}
          opened={showPassphraseModal}
          // Does what “Continue” does in the “No passphrase” modal the
          // prompt was reached from — the block unlocks without a
          // passphrase
          secondaryAction={
            passphraseModalFromNoPassphraseModal === true
              ? {
                  label: t("routes.restore.unlockWithoutPassphrase"),
                  onClick: () => {
                    setPassphraseError(null)
                    setShowPassphraseModal(false)
                    void restoreBlocksetBlockWithNoPassphrase()
                  },
                }
              : undefined
          }
          submitLabel={t("components.passphraseModal.unlock")}
          title={t("components.passphraseModal.unlockBlock")}
          yubiKeyLabel={t("common.protectedWithYubiKey")}
        />
        {/* Shown for a block that is not part of the blockset being
            restored. “Cancel” is the highlighted button, as it is the
            right choice for a block scanned or dropped by mistake: the
            main process changed nothing, so the blockset restore stays
            as it is and its next block is asked for again. “Unlock”
            stops the blockset restore, then restores the block as one
            scanned with no blockset restore in progress */}
        <ConfirmationModal
          callToAction="cancel"
          confirmLabel={t("components.passphraseModal.unlock")}
          description={t("routes.restore.blockNotPartOfBlockset")}
          layer="decision"
          onCancel={() => {
            setShowNotPartOfBlocksetModal(false)
            resumeScanning()
          }}
          onConfirm={() => {
            setShowNotPartOfBlocksetModal(false)
            stopBlocksetRestore()
            void restoreBlock()
          }}
          opened={showNotPartOfBlocksetModal}
          title={t("components.passphraseModal.unlockBlock")}
        />
        {/* Shown for the first block of a blockset with no passphrase.
            “Continue” restores the block. “Enter passphrase” opens the
            passphrase prompt, which is how a concealed secret is
            reached — only the passphrase entered is then tried, on
            this block and the next ones. Cancelling scans on, as
            closing the passphrase prompt does */}
        <NoPassphraseModal
          onCancel={() => {
            resumeScanning()
            setShowNoPassphraseModal(false)
          }}
          onContinue={() => {
            setShowNoPassphraseModal(false)
            void restoreBlocksetBlockWithNoPassphrase()
          }}
          onEnterPassphrase={() => {
            setShowNoPassphraseModal(false)
            setPassphraseError(null)
            setPassphraseModalFromNoPassphraseModal(true)
            setShowPassphraseModal(true)
          }}
          opened={showNoPassphraseModal}
        />
        {/* Closed, the view scans on, as after the passphrase prompt */}
        <ErrorModal
          error={blockError}
          onClose={() => {
            resumeScanning()
            setBlockError(null)
          }}
        />
      </Container>
    )
  }
}

export default Restore
