import styled from "@emotion/styled"
import {
  Autocomplete,
  Box,
  Button,
  CloseButton,
  ComboboxItem,
  Group,
  NumberInput,
  Popover,
  ScrollArea,
  SegmentedControl,
  Select,
  Space,
  Switch,
  Text,
  TextInput,
  rgba,
} from "@mantine/core"
import { useForm } from "@mantine/form"
import { useDisclosure } from "@mantine/hooks"
import { IconPrinter, IconQrcode } from "@tabler/icons-react"
import leven from "leven"
import {
  Fragment,
  FunctionComponent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { Trans, useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router"

import { Qr, Result, Secret } from "@/src/handlers/create"
import BlockHashText from "@/src/main/components/BlockHashText"
import ChooseHint from "@/src/main/components/ChooseHint"
import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import CreateDisclaimerModal from "@/src/main/components/CreateDisclaimerModal"
import ErrorModal, { ErrorState } from "@/src/main/components/ErrorModal"
import FileList from "@/src/main/components/FileList"
import FileManager, {
  FileManagerRef,
  FileWithAbsolutePath,
} from "@/src/main/components/FileManager"
import Frame from "@/src/main/components/Frame"
import HintLink from "@/src/main/components/HintLink"
import {
  useLeavePrompt,
  useMenuTrigger,
} from "@/src/main/components/MenuEvents"
import Modal from "@/src/main/components/Modal"
import PassphraseInputWithStrength, {
  PassphraseInputWithStrengthRef,
} from "@/src/main/components/PassphraseInputWithStrength"
import QrCodeModal from "@/src/main/components/QrCodeModal"
import Scanner, { ScannerRef } from "@/src/main/components/Scanner"
import SecretTextareaWithUsage from "@/src/main/components/SecretTextareaWithUsage"
import WeakPassphraseDisclaimerModal from "@/src/main/components/WeakPassphraseDisclaimerModal"
import YubiKeyProtection from "@/src/main/components/YubiKeyProtection"
import YubiKeyTouchModal from "@/src/main/components/YubiKeyTouchModal"
import { YubiKeySecretHandoff } from "@/src/main/routes/ProvisionYubiKey"
import { copySecretText } from "@/src/main/utilities/clipboard"
import {
  useConcealedSecretsEnabled,
  useConcealedSecretsGuard,
} from "@/src/main/utilities/concealedSecrets"
import {
  focusFieldToCorrect,
  focusFirstInvalidField,
  useFocusOnShow,
  useFocusReturnTarget,
  usePopoverFocusReturn,
  useRestoreFocusAfter,
} from "@/src/main/utilities/focus"
import {
  archiveCreatedNotificationSlot,
  hideNotificationSlot,
  showInNotificationSlot,
} from "@/src/main/utilities/notificationSlot"
import { showNotificationWithButton } from "@/src/main/utilities/notificationWithButton"
import { startScreenPath } from "@/src/main/utilities/routes"
import {
  SelectionWithElement,
  captureSelection,
  insertAtCursor,
  restoreSelection,
} from "@/src/main/utilities/selection"
import { useActiveKdfProfile } from "@/src/main/utilities/useActiveKdfProfile"
import { useDefaultYubiKeySlot } from "@/src/main/utilities/useDefaultYubiKeySlot"
import { useYubiKeyTouchAwaited } from "@/src/main/utilities/useYubiKeyTouchAwaited"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"
import { BlockHash, encodeBlockHashes } from "@/src/shared/blockHashes"
import { PaperSize, PrintSetting } from "@/src/shared/types/print"
import {
  YubiKeyErrorMessage,
  yubikeyErrorMessage,
} from "@/src/shared/utilities/yubikeyErrorMessage"
import zxcvbn, {
  minimumPassphraseStrength,
} from "@/src/shared/utilities/zxcvbn"
import { SlotOption, toSlot } from "@/src/shared/yubikeySlot"
import { BlockUsage } from "@/src/utilities/core/block"
import sleep from "@/src/utilities/sleep"

const blocksetBackupTypes = [
  { value: "2of3", threshold: 2, shares: 3 },
  { value: "3of5", threshold: 3, shares: 5 },
  { value: "4of7", threshold: 4, shares: 7 },
] as const
const maxLabelLength = 64

const paperSizeOptions = [
  { value: "letter", label: "paperLetter" },
  { value: "statement", label: "paperStatement" },
] as const satisfies readonly {
  value: PaperSize
  label: string
}[]

// True width between horizontal trim marks (4 inch block) in millimeters,
// used to compute the scale from a measured width.
const trimMarkWidthMm = 101.6

// The scales a printer can plausibly need — the built-in ones (see
// defaultStatementScale below) are within a tenth of 1. A scale outside
// is a slip (a zero, a width measured in centimeters), which prints a
// blank or cropped page and would be saved for the printer
const minScale = 0.5
const maxScale = 2

const clampScale = (scale: number): number => {
  return Math.min(Math.max(scale, minScale), maxScale)
}

// The slot of the notification a print shows while it runs, hidden
// once the print is through or left, and of the one that says a print
// was cancelled (see src/main/utilities/notificationSlot.ts)
const printingNotificationSlot = "printing"

// The slot of the notification that says a block or a blockset was
// saved, said again in its place when saved again
const savedNotificationSlot = "blockSaved"

// The label the hashes of blocks are saved and shown with — the label
// of the blocks, `null` when they have none
const getBlockHashesLabel = (qrs: Qr[]): null | string => {
  const label = qrs[0]?.label
  return label === undefined || label === "" ? null : label
}

// The hashes of blocks as they are saved and shown, each with the label
// given to it — who custodies its block or where it is located, `null`
// when none is given, one of spaces alone included. Labels are held by
// hash
const getBlockHashes = (
  qrs: Qr[],
  hashLabels: Record<string, string>
): BlockHash[] => {
  return qrs.map((qr) => {
    const label = (hashLabels[qr.hash] ?? "").trim()
    return {
      hash: qr.hash,
      label: label === "" ? null : label,
    }
  })
}

// Show the notification of a print: it stays for as long as the print
// runs and offers to cancel it. The one of a print just cancelled may
// still be showing, and this one is then said in its place
const showPrintingNotification = (
  message: string,
  cancelLabel: string,
  onCancel: () => void
): void => {
  showNotificationWithButton({
    autoClose: false,
    buttonLabel: cancelLabel,
    buttonOnClick: onCancel,
    keepOnClick: true,
    message: message,
    slot: printingNotificationSlot,
    withCloseButton: false,
  })
}

// Built-in default custom scales for known printers at statement size (their
// drivers shrink 5.5 × 8.5 media by a printer-specific amount). Any printer not
// listed defaults to 1.
const defaultStatementScale: Record<string, number> = {
  Brother_HL_L2460DW: 1.04205,
  Brother_HL_L2370DW_series: 1.08085,
}

const ModalContainer = styled.div`
  position: relative;
  height: 330px;
`

const Blocks = styled.div`
  text-align: center;
`

const BlockContainer = styled.div`
  position: relative;
  display: inline-block;
`

const blockWidth = 120

const Block = styled.img`
  width: ${blockWidth}px;
  height: ${(blockWidth * 6) / 4}px;
  box-shadow: ${rgba("#000000", 0.95)} 0px 0px 40px -1px;
  margin: 20px;
  -webkit-user-drag: none;
`

// null is the unselected state — the same sentinel Select reports on
// deselect, so form state never needs coercion at the input boundary
type BackupType =
  null | "singleBlock" | (typeof blocksetBackupTypes)[number]["value"]

type ValidBackupType = Exclude<BackupType, null>

const isBlocksetBackupType = (backupType: BackupType): boolean => {
  return blocksetBackupTypes.some((type) => type.value === backupType)
}

type SecretFormValues = {
  secret: string
  passphrase: string
  slot: SlotOption
  // Passphrase allowed through the strength gate despite its weakness —
  // bound to the exact value, so an edit re-arms the gate (see
  // src/main/components/PassphraseInputWithStrength.tsx)
  weakPassphraseAllowedFor: null | string
  yubikey: boolean
  // A YubiKey challenge-response secret handed over by provisioning (see
  // src/main/routes/ProvisionYubiKey.tsx) — never YubiKey-protected, as
  // its backup must not depend on the YubiKey it provisions. The flag
  // belongs to the entry, so a form reset clears it like every field
  yubikeySecret: boolean
}

// Each secret starts on the default YubiKey slot — the same default the
// archive modals read
const initialSecretEntry = (): SecretFormValues => {
  return {
    secret: "",
    passphrase: "",
    slot:
      window.api.invokeSync.getConfig("yubikey")?.challengeResponseSlot ?? "2",
    weakPassphraseAllowedFor: null,
    yubikey: false,
    yubikeySecret: false,
  }
}

type SecretState = {
  secret: string
  // The keys never reach the renderer — creation and restoration derive
  // them from the master key inside the handlers (see
  // src/handlers/detachedArchive.ts)
  detachedArchive: null | {
    files: FileWithAbsolutePath[]
    masterKey: string
    filename: string
    blockContent: string
  }
}

// First entry is the primary secret — the others are concealed secrets
type SecretsState = SecretState[]

// Whether a secret has a detached archive bound to it — asked of a
// secret looked up by its position, which may not be there
const hasDetachedArchive = (secretState: undefined | SecretState): boolean => {
  return secretState !== undefined && secretState.detachedArchive !== null
}

// The most secrets the form puts in one block — the first and two
// concealed ones. A limit of this form, not of the scheme: fixed-size
// encryption holds as many secrets as fit the block (see
// src/utilities/crypto/fixedSizeEncryption.ts) and restoration takes
// whatever a block holds. Three keeps the secret selector’s segments
// legible at the minimum window width, in both languages, and covers
// what a 768-byte block realistically fits. Block capacity still
// applies below it
const maxSecretCount = 3

type Step = "setup" | "secrets" | "preview"

type CreateProps = {
  exportMode?: boolean
  qrs?: Qr[]
}

const Create: FunctionComponent<CreateProps> = (props) => {
  const location = useLocation()
  // A freshly generated YubiKey secret handed over by the provisioning
  // route (see src/main/routes/ProvisionYubiKey.tsx) — read once at mount
  // and consumed into the form: the setup step opens with a single block
  // and the label preselected, so the label (the key’s model and serial
  // number, printed on the block) can be reviewed, and the next step
  // holds the secret, flagged on its entry
  const [handoff] = useState<null | YubiKeySecretHandoff>(() => {
    const state = location.state as null | {
      yubikeySecret?: YubiKeySecretHandoff
    }
    return props.exportMode === true ? null : (state?.yubikeySecret ?? null)
  })
  let initialStep: Step,
    initialQrs: Qr[] = []
  if (props.exportMode === true && props.qrs !== undefined) {
    initialQrs = props.qrs
    initialStep = "preview"
  } else {
    initialStep = "setup"
  }

  const navigate = useNavigate()
  const trigger = useMenuTrigger()
  // Consumed once — a later remount of the route (the File menu
  // re-triggering Create) starts empty rather than refilling the secret
  useEffect(() => {
    if (handoff !== null) {
      void navigate(location.pathname, { replace: true, state: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { i18n, t } = useTranslation()

  const fileManagerRef = useRef<FileManagerRef>(null)
  const passphraseInputRef = useRef<PassphraseInputWithStrengthRef>(null)
  const scannerRef = useRef<ScannerRef>(null)

  const [detachedArchivePopoverOpened, detachedArchivePopoverHandlers] =
    useDisclosure(false)

  const {
    close: closeDetachedArchivePopover,
    open: openDetachedArchivePopover,
    toggle: toggleDetachedArchivePopover,
  } = detachedArchivePopoverHandlers
  // The file list opens asked for or on its own as files are added, and
  // handles the focus as the start screen’s does (see popoverContentRef
  // in src/main/components/FileManager.tsx)
  const detachedArchivePopoverContentRef =
    usePopoverFocusReturn<HTMLDivElement>(detachedArchivePopoverOpened)
  const detachedArchivePopoverTrapFocus = useTrapFocusOnceWindowFocused(
    detachedArchivePopoverOpened
  )

  const [secrets, setSecrets] = useState<SecretsState>([
    { secret: handoff?.secret ?? "", detachedArchive: null },
  ])
  const [step, setStep] = useState<Step>(initialStep)
  // Index of the secret being edited on the secrets step — any secret
  // can be returned to through the selector above the form, and every
  // entry keeps its values while another shows
  const [secretIndex, setSecretIndex] = useState(0)
  const [selection, setSelection] = useState<null | SelectionWithElement>(null)
  const [showScanner, setShowScanner] = useState(false)
  // Whether the view of the blocks gives way to the one their hashes
  // are saved or shown as a QR code from
  const [showingHashes, setShowingHashes] = useState(false)
  const showHashesButtonRef = useRef<HTMLButtonElement>(null)
  // What the QR code of the hashes view holds: the hash of one block,
  // or the hashes of all with their labels. Closing only flips
  // showHashesQrCodeModal — the text survives so the QR code stays
  // while the modal fades out
  const [hashesQrCode, setHashesQrCode] = useState("")
  const [showHashesQrCodeModal, setShowHashesQrCodeModal] = useState(false)
  // The label given to each hash before hashes leave the app, by hash —
  // optional, and held to the length of a block’s label
  const [hashLabels, setHashLabels] = useState<Record<string, string>>({})
  const [showDisclaimer, setShowDisclaimer] = useState(false)
  // Concealed secrets are a feature turned on from the View menu, for
  // the session and from any view (see
  // src/main/components/ConcealedSecrets.tsx) — on, the secret selector
  // shows above the form, with the first secret alone until another is
  // added
  const concealedSecretsEnabled = useConcealedSecretsEnabled()
  const [showRemoveSecretDisclaimer, setShowRemoveSecretDisclaimer] =
    useState(false)
  const [showNoPassphraseDisclaimer, setShowNoPassphraseDisclaimer] =
    useState(false)
  // Confirmed, the focus goes to the switch — a passphrase field that
  // had the caret is disabled by then, and would lose it
  const noPassphraseSwitchRef = useRef<HTMLInputElement>(null)
  const noPassphraseFocusReturn = useFocusReturnTarget()
  // Files dropped on a secret that has no detached archive yet, held
  // until the disclaimer is answered — the disclaimer shows while files
  // are held
  const [pendingArchiveFiles, setPendingArchiveFiles] = useState<
    null | FileWithAbsolutePath[]
  >(null)
  const [weakPassphraseDisclaimerOpened, setWeakPassphraseDisclaimerOpened] =
    useState(false)
  const weakPassphraseFocusReturn = useFocusReturnTarget()
  // Which warning the disclaimer shows — apart from whether it is open,
  // so the text holds while the modal fades
  const [weakPassphraseEasyToBruteForce, setWeakPassphraseEasyToBruteForce] =
    useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const touchAwaited = useYubiKeyTouchAwaited(isCreating)
  const [printerData, setPrinterData] = useState<ComboboxItem[]>([])
  const [showPrintModal, setShowPrintModal] = useState(false)
  const [selectedPrinter, setSelectedPrinter] = useState<null | string>(null)
  const [supportedPaperSizes, setSupportedPaperSizes] = useState<PaperSize[]>(
    []
  )
  const [paperSize, setPaperSize] = useState<null | PaperSize>(null)
  const [heavyweight, setHeavyweight] = useState(false)
  // The driver shrinks media on macOS but not on Linux, so default the custom
  // scale on for macOS only (still a manual toggle).
  const [customScale, setCustomScale] = useState(
    window.api.platform === "darwin"
  )
  // Allow the field to be empty (string) while editing; coerced to a number
  // on blur and when printing.
  const [scale, setScale] = useState<number | string>(1)
  // A modal of its own over the print modal, which guides the user
  // through a scale-1 calibration print, then computes the scale from a
  // measured width — closing it any way returns to the print options
  const [showDetermineScaleModal, setShowDetermineScaleModal] = useState(false)
  const [determineScaleStep, setDetermineScaleStep] = useState<
    "print" | "measure"
  >("print")
  const [measuredWidth, setMeasuredWidth] = useState<number | string>("")
  const [measuredWidthOutOfRange, setMeasuredWidthOutOfRange] = useState(false)
  const selectedPaperOption = paperSizeOptions.find(
    (option) => option.value === paperSize
  )
  const selectedPrinterLabel =
    printerData.find((item) => item.value === selectedPrinter)?.label ??
    selectedPrinter ??
    ""
  const [isPrinting, setIsPrinting] = useState(false)
  // What goes wrong printing or saving is said in a modal — the preview
  // has no form to say it in
  const [error, setError] = useState<null | ErrorState<
    | "routes.create.couldNotSaveBlock"
    | "routes.create.couldNotSaveBlockset"
    | "routes.create.couldNotSaveHash"
    | "routes.create.pleaseConnectPrinter"
    | "routes.create.printerCommunicationFailed"
    | "routes.create.printerDoesNotSupportPaperSize"
  >>(null)
  // What stops a creation is said in red above the create button, like
  // a form’s error (matching the archive modals) —
  // a YubiKey state to put right and a creation that failed alike
  const [yubikeyError, setYubikeyError] = useState<null | YubiKeyErrorMessage>(
    null
  )
  const [creationError, setCreationError] = useState<null | {
    count?: number
    message:
      | "routes.create.couldNotCreateArchive"
      | "routes.create.couldNotCreateBlock"
      | "routes.create.couldNotCreateBlockset"
  }>(null)
  const [qrs, setQrs] = useState<Qr[]>(initialQrs)
  // Whether the blocks showing exist outside this view — blocks handed
  // in do (they were scanned from one), blocks created here only once
  // they are sent to a printer or saved
  const [blocksKept, setBlocksKept] = useState(true)
  type FormValues = {
    secrets: SecretFormValues[]
    backupType: BackupType
    label: string
    // A blockset whose first secret takes no passphrase — the threshold
    // is that secret’s only protection, while concealed secrets keep
    // their passphrases (see deriveBlocksetWithNoPassphraseKey in
    // src/utilities/core/block.ts). Never on for a single block: it is
    // turned off as one is chosen (see goToSecrets below)
    noPassphrase: boolean
  }
  const getBlockUsage = useCallback(
    (backupType: BackupType, secretsData: SecretsState): BlockUsage => {
      return window.api.invokeSync.getBlockUsage(
        secretsData.map(
          (secretState) =>
            secretState.detachedArchive?.blockContent ?? secretState.secret
        ),
        isBlocksetBackupType(backupType)
      )
    },
    []
  )
  const updateSecretsState = useCallback(
    (
      values: FormValues,
      fileUpdates?: Record<number, FileWithAbsolutePath[]>
    ) => {
      setSecrets((prevSecrets) =>
        values.secrets.map((formSecret, index) => {
          const currentSecret = prevSecrets[index]
          const files =
            fileUpdates?.[index] ?? currentSecret?.detachedArchive?.files ?? []

          // Generate or clear detached archive based on files
          let detachedArchive: SecretState["detachedArchive"] = null

          if (files.length > 0) {
            // Generate master key if needed
            const masterKey =
              currentSecret?.detachedArchive?.masterKey ??
              window.api.invokeSync.generateMasterKey()

            // Derive archive filename from master key
            const filename =
              window.api.invokeSync.deriveDetachedArchiveFilename(masterKey)

            // Build block content binding secret and master key
            const blockContent = window.api.invokeSync.encodeBlockContent(
              formSecret.secret,
              masterKey
            )

            detachedArchive = {
              files,
              masterKey,
              filename,
              blockContent,
            }
          }

          return {
            secret: formSecret.secret,
            detachedArchive: detachedArchive,
          }
        })
      )
    },
    []
  )
  const { setDefaultSlot } = useDefaultYubiKeySlot()
  // Scales the estimator display and the passphrase gate to the profile
  // new blocks will stretch under (see src/shared/utilities/zxcvbn.ts)
  const activeKdfProfile = useActiveKdfProfile()
  // Lazy so the config read happens once at mount — an inline object here
  // would issue a blocking IPC call on every render
  const [formInitialValues] = useState<FormValues>(() => ({
    secrets: [
      {
        ...initialSecretEntry(),
        secret: handoff?.secret ?? "",
        yubikeySecret: handoff !== null,
      },
    ],
    backupType: handoff === null ? null : "singleBlock",
    label: handoff?.label ?? "",
    noPassphrase: false,
  }))
  const form = useForm<FormValues>({
    initialValues: formInitialValues,
    onValuesChange: (values, previous) => {
      // An error describes the attempt that raised it — editing the form
      // starts another, so it goes, like a field’s own error does
      setYubikeyError(null)
      setCreationError(null)
      if (
        values.secrets.length !== previous.secrets.length ||
        values.secrets.some(
          (entry, index) => entry.secret !== previous.secrets[index]?.secret
        )
      ) {
        updateSecretsState(values)
      }
    },
    validate: {
      secrets: {
        secret: (value, values, path) => {
          // Every secret is validated, shown or not — any of them can be
          // returned to and edited (see validateSecrets below). A
          // secret with a detached archive can be left empty, which
          // makes its block archive-only (see archiveOnlySecret in
          // src/utilities/core/block.ts)
          const index = Number(path.split(".")[1])
          const blockUsage = getBlockUsage(values.backupType, secrets)
          if (value === "" && hasDetachedArchive(secrets[index]) === false) {
            return t("routes.create.secretRequired")
          } else if (blockUsage.remainingSpace < 0) {
            return t("routes.create.secretTooLong")
          }
          return null
        },
        passphrase: (value, values, path) => {
          const index = Number(path.split(".")[1])
          // The first secret of a blockset with no passphrase takes none
          if (index === 0 && values.noPassphrase === true) {
            return null
          }
          const result = zxcvbn(value, activeKdfProfile)
          if (value === "") {
            return t("common.passphraseRequired")
          } else if (
            result.strength < minimumPassphraseStrength &&
            (values.secrets[index] === undefined ||
              values.secrets[index].weakPassphraseAllowedFor !== value)
          ) {
            return t("common.passphraseTooWeak")
          }
          if (index > 0) {
            for (const [entryIndex, entry] of values.secrets.entries()) {
              if (entryIndex === index) {
                continue
              }
              // Too similar when fewer than half the characters of the
              // longer passphrase would have to change — measured
              // against the longer one so the answer is the same
              // whichever of the two is being checked
              if (entry.passphrase === value) {
                return t("routes.create.passphraseUsed")
              } else if (
                leven(entry.passphrase, value) <
                Math.max(entry.passphrase.length, value.length) / 2
              ) {
                return t("routes.create.passphraseTooSimilar")
              }
            }
          }
          return null
        },
      },
      backupType: (value) => {
        if (value === null) {
          return t("routes.create.backupTypeRequired")
        }
        return null
      },
      label: (value) => {
        if (value.length > maxLabelLength) {
          return t("routes.create.labelTooLong")
        }
        return null
      },
    },
  })
  // Focus follows what the view shows — as it opens, and as a step
  // changes, a secret is added, switched to or removed or a detached
  // archive is bound or emptied, each of which takes the control
  // that had the focus away. It goes to the marked button or to the
  // first required field still empty, else to the primary button, when
  // nothing is left to fill in — next on the setup step, which a
  // YubiKey secret handed over fills in and which the secrets step
  // returns to — else to the frame (see src/main/utilities/focus.ts).
  // One of these names where it goes, binding a detached archive. It
  // is a side task to filling in a secret, so a field that had the
  // caret when the files came in gets it back, as it was — the modal
  // that confirms the archive returns it, and the view is told to
  // leave it there. With no field to go back to (the hint’s link was
  // tabbed to, and is gone with the hint), the focus goes to the
  // archive’s name, which shows where the hint did
  const archiveButtonRef = useRef<HTMLButtonElement>(null)
  const archiveFlowFieldRef = useRef<null | HTMLElement>(null)
  const archiveModalFocusReturn = useFocusReturnTarget()
  const viewFocusReturn = useFocusReturnTarget()
  const frameRef = useFocusOnShow<HTMLDivElement>(
    `${step}:${showingHashes}:${secretIndex}:${form.values.secrets.length}:${hasDetachedArchive(
      secrets[secretIndex]
    )}`,
    true,
    viewFocusReturn
  )
  // Work that ends gives the focus back to where it was. Creating and
  // printing both start from a modal that closes as they start, so its
  // button is gone by then — each names the button that led to that
  // modal instead (create, print). The create button also when Enter
  // in a field started it: a creation that fails says why above that
  // button, and the passphrase field’s strength popover, which opens
  // as the field takes the focus, would cover the error
  const createButtonRef = useRef<HTMLButtonElement>(null)
  const createFocusReturn = useFocusReturnTarget()
  useRestoreFocusAfter(isCreating, { focusReturn: createFocusReturn })
  const printButtonRef = useRef<HTMLButtonElement>(null)
  const printFocusReturn = useFocusReturnTarget()
  useRestoreFocusAfter(isPrinting, { focusReturn: printFocusReturn })
  // The determine scale modal swaps its two steps, and its focus
  // follows too — its initial focus comes with the modal (see
  // src/main/components/Modal.tsx)
  const determineScaleModalRef = useFocusOnShow<HTMLDivElement>(
    determineScaleStep,
    false
  )
  // Where the focus goes as that modal closes depends on how: back to
  // the button that opened it when it is cancelled, and to the scale
  // field when the scale is determined — the field shows the result,
  // and the button would read as “do this again”. Determining names the
  // field before closing, and the modal does the rest (see
  // src/main/components/Modal.tsx)
  const determineScaleFocusReturn = useFocusReturnTarget()
  const scaleInputRef = useRef<HTMLInputElement>(null)
  // Leaving the route asks first while anything is not yet in a block
  // (see src/main/components/MenuEvents.tsx) — any change to the form
  // counts, a backup type alone included, so the rule needs no learning.
  // A handed-over secret is an initial value the form does not see as a
  // change and a detached archive lives outside the form, so both count
  // on their own. Once blocks are created the form is reset and what
  // there is to lose is the blocks themselves, which exist nowhere but
  // in this view until they are printed or saved — and with them the
  // only way into detached archives already written
  const previewing = step === "preview"
  const blockset = qrs.length > 1
  useLeavePrompt(
    previewing === true
      ? blocksKept === false
      : handoff !== null ||
          form.isDirty() === true ||
          secrets.some((secretState) => secretState.detachedArchive !== null),
    previewing === false
      ? "routes.create.discardBackup"
      : blockset === true
        ? "routes.create.discardBlockset"
        : "routes.create.discardBlock",
    previewing === false
      ? "routes.create.discardBackupDescription"
      : blockset === true
        ? "routes.create.discardBlocksetDescription"
        : "routes.create.discardBlockDescription"
  )
  // A creation under way belongs to this view and to the secrets it
  // started from — it is cancelled when the view is left or the
  // concealed secrets are removed, and then stops at its next step:
  // blocks exist in memory only until the preview shows them, so there
  // is nothing to undo, and no detached archive is started after that
  // The ref holds a token for the run under way — a run that no longer
  // finds its own token there has been cancelled
  const creationRef = useRef<null | object>(null)
  const cancelCreation = useCallback(() => {
    creationRef.current = null
    // Archives being written are stopped and removed by the main process
    void window.api.invoke.cancelArchiveRun()
    setIsCreating(false)
  }, [])
  useEffect(() => {
    return cancelCreation
  }, [cancelCreation])
  const resetForm = useCallback(() => {
    // Rebase on fresh initial values so the YubiKey slot persisted during
    // creation carries into the next block, like the archive modals
    form.setInitialValues({
      secrets: [initialSecretEntry()],
      backupType: null,
      label: "",
      noPassphrase: false,
    })
    form.reset()
    setSecrets([{ secret: "", detachedArchive: null }])
    setSecretIndex(0)
  }, [form])
  // The new secret goes last and shows at once — its index is the count
  // before it is added, whichever secret was showing
  const addSecretEntry = useCallback(() => {
    const index = form.values.secrets.length
    form.insertListItem("secrets", initialSecretEntry())
    setSecretIndex(index)
  }, [form])
  // Any secret but the first can be removed, from anywhere in the list.
  // The detached archives are held by position outside the form (see
  // updateSecretsState above), so the removed position is dropped there
  // first — the later archives then stay with the secrets they belong
  // to as those move up
  const removeSecretEntry = useCallback(() => {
    setSecrets((prevSecrets) =>
      prevSecrets.filter((_, index) => index !== secretIndex)
    )
    form.removeListItem("secrets", secretIndex)
    setSecretIndex(secretIndex - 1)
  }, [form, secretIndex])
  // When the feature is turned off, the first secret stays — every
  // concealed one goes, and with it whatever was about it: its detached
  // archive, the errors its fields held (the form keeps them by position
  // and would show them on the next secret added there), a creation
  // under way and the modals of this view that were waiting for an
  // answer about it. The menu toggle asks before calling this, and only
  // when there is a secret to lose (see
  // src/main/utilities/concealedSecrets.ts)
  const removeConcealedSecrets = useCallback(() => {
    // Without any, there is nothing to remove and no reason to stop a
    // creation under way
    if (form.values.secrets.length <= 1) {
      return
    }
    cancelCreation()
    // The backup about to be created and the secret about to be removed
    // are no longer what their modals described
    setShowDisclaimer(false)
    setShowRemoveSecretDisclaimer(false)
    // These two are about the secret showing — the first secret’s stay
    if (secretIndex > 0) {
      setPendingArchiveFiles(null)
      setWeakPassphraseDisclaimerOpened(false)
    }
    const firstEntry = form.values.secrets[0]
    setSecrets((prevSecrets) => prevSecrets.slice(0, 1))
    if (firstEntry !== undefined) {
      form.setFieldValue("secrets", [firstEntry])
    }
    for (const path of Object.keys(form.errors)) {
      if (
        path.startsWith("secrets.") &&
        path.startsWith("secrets.0.") === false
      ) {
        form.clearFieldError(path)
      }
    }
    setSecretIndex(0)
  }, [cancelCreation, form, secretIndex])
  // Concealed secrets that hold nothing are removed without asking,
  // like one removed from the secret selector
  useConcealedSecretsGuard(
    form.values.secrets.some((entry, index) => {
      return (
        index > 0 &&
        (entry.secret !== "" ||
          entry.passphrase !== "" ||
          hasDetachedArchive(secrets[index]) === true)
      )
    }),
    removeConcealedSecrets
  )
  // Turning the switch on asks first, every time. Turning it off asks
  // nothing: the passphrase field is there to fill in again
  const handleNoPassphraseChange = useCallback(
    (checked: boolean) => {
      if (checked === false) {
        form.setFieldValue("noPassphrase", false)
        return
      }
      setShowNoPassphraseDisclaimer(true)
    },
    [form]
  )
  // Confirmed — the first secret’s passphrase is cleared, with its weak
  // passphrase allowance and its error
  const handleNoPassphraseConfirm = useCallback(() => {
    noPassphraseFocusReturn.set(noPassphraseSwitchRef)
    setShowNoPassphraseDisclaimer(false)
    form.setFieldValue("noPassphrase", true)
    form.setFieldValue("secrets.0.passphrase", "")
    form.setFieldValue("secrets.0.weakPassphraseAllowedFor", null)
    form.clearFieldError("secrets.0.passphrase")
  }, [form, noPassphraseFocusReturn])
  const handleYubikeyChange = useCallback(
    (checked: boolean) => {
      form.setFieldValue(`secrets.${secretIndex}.yubikey`, checked)
    },
    [form, secretIndex]
  )
  const handleSlotChange = useCallback(
    (slot: SlotOption) => {
      form.setFieldValue(`secrets.${secretIndex}.slot`, slot)
    },
    [form, secretIndex]
  )
  const handleWeakPassphraseAllow = useCallback(() => {
    form.setFieldValue(
      `secrets.${secretIndex}.weakPassphraseAllowedFor`,
      form.values.secrets[secretIndex]?.passphrase ?? null
    )
    // Clears the too-weak error a blocked submission left behind
    form.clearFieldError(`secrets.${secretIndex}.passphrase`)
    setWeakPassphraseDisclaimerOpened(false)
  }, [form, secretIndex])
  const handleWeakPassphraseEdit = useCallback(() => {
    // The passphrase field takes the focus when the disclaimer closes —
    // with its outline, as the field was asked for
    weakPassphraseFocusReturn.set(passphraseInputRef.current?.input() ?? null, {
      outlined: true,
    })
    setWeakPassphraseDisclaimerOpened(false)
  }, [weakPassphraseFocusReturn])
  const handleWeakPassphraseReset = useCallback(() => {
    form.setFieldValue(`secrets.${secretIndex}.weakPassphraseAllowedFor`, null)
  }, [form, secretIndex])
  // A weak passphrase blocks submission until allowed — the disclaimer is
  // the decision point, requested here as well as on blur so Enter (which
  // never blurs the field) reaches it
  const promptWeakPassphrase = useCallback(() => {
    passphraseInputRef.current?.promptWeakPassphrase()
  }, [])
  // Validates the whole form and returns whether it passed. When the
  // secret showing is fine but another is not, that one is shown — a
  // secret left incomplete behind the selector would otherwise block
  // silently. Otherwise the errors are on screen, and a weak passphrase
  // is asked about. Either way the caret goes to the first field at
  // fault of the secret showing — once it shows, when it is another
  // (see the effect below)
  const invalidPathsRef = useRef<null | Record<string, unknown>>(null)
  const focusInvalidField = useCallback(
    (errors: Record<string, unknown>, index: number) => {
      focusFirstInvalidField(
        errors,
        [`secrets.${index}.secret`, `secrets.${index}.passphrase`],
        (path) => {
          return form.getInputNode(path)
        },
        t("common.passphraseTooWeak")
      )
    },
    [form, t]
  )
  const validateSecrets = useCallback(() => {
    const validation = form.validate()
    if (validation.hasErrors === false) {
      return true
    }
    const invalidIndexes = Object.keys(validation.errors)
      .filter((path) => path.startsWith("secrets."))
      .map((path) => Number(path.split(".")[1]))
      .sort((a, b) => a - b)
    const firstInvalidIndex = invalidIndexes[0]
    if (
      firstInvalidIndex !== undefined &&
      invalidIndexes.includes(secretIndex) === false
    ) {
      invalidPathsRef.current = validation.errors
      setSecretIndex(firstInvalidIndex)
    } else {
      focusInvalidField(validation.errors, secretIndex)
      promptWeakPassphrase()
    }
    return false
  }, [focusInvalidField, form, promptWeakPassphrase, secretIndex])
  // After the view’s own move of the focus to the secret that now shows
  // (see frameRef above), so the field at fault is the one that keeps it
  useEffect(() => {
    if (invalidPathsRef.current !== null) {
      focusInvalidField(invalidPathsRef.current, secretIndex)
      invalidPathsRef.current = null
    }
  }, [focusInvalidField, secretIndex])
  const handleCreate = useCallback(
    async (skipDisclaimerCheck = false) => {
      if (validateSecrets() === true) {
        if (!skipDisclaimerCheck) {
          setShowDisclaimer(true)
          return
        }
        setIsCreating(true)
        // This run’s token (see cancelCreation above) — looked for
        // after every wait, as a run cannot be stopped in the middle of
        // one
        const creation = {}
        creationRef.current = creation
        const cancelled = () => {
          return creationRef.current !== creation
        }
        setYubikeyError(null)
        setCreationError(null)
        // Define defaults
        let isBlockset = false,
          number = 3,
          threshold = 2
        const label = form.values.label
        const blocksetBackup = blocksetBackupTypes.find(
          (type) => type.value === form.values.backupType
        )
        if (blocksetBackup !== undefined) {
          isBlockset = true
          number = blocksetBackup.shares
          threshold = blocksetBackup.threshold
        }
        const secretsList: Secret[] = []
        for (const [index, entry] of form.values.secrets.entries()) {
          secretsList.push({
            message:
              secrets[index]?.detachedArchive?.blockContent ?? entry.secret,
            passphrase: entry.passphrase,
            // YubiKey protection applies to single blocks only — the
            // toggle is never shown for blocksets
            slot:
              isBlockset === false && entry.yubikey === true
                ? toSlot(entry.slot)
                : undefined,
          })
        }
        // Make the slot the next default, like the selected printer — only
        // when actually used, so the hidden control never overwrites a real
        // choice
        const yubikeyEntry = secretsList.find(
          (entry) => entry.slot !== undefined
        )
        if (yubikeyEntry !== undefined && yubikeyEntry.slot !== undefined) {
          setDefaultSlot(yubikeyEntry.slot === 1 ? "1" : "2")
        }
        // Detached archives are written after the blocks are created, so
        // a creation that fails (a YubiKey that is not inserted, say)
        // leaves no archive behind without a block to restore it. The
        // directory is asked for first all the same — cancelling it
        // stops before any key is derived or YubiKey touched
        const detachedArchives = secrets.flatMap((secretState) =>
          secretState.detachedArchive !== null
            ? [secretState.detachedArchive]
            : []
        )
        let outputDir: null | string = null
        if (detachedArchives.length > 0) {
          // Prompt for output directory once
          const saveDialogReturnValue = await window.api.invoke.chooseDirectory(
            t(
              "handlers.createDetachedArchive.chooseWhereToCreateDetachedArchive",
              {
                count: detachedArchives.length,
              }
            )
          )
          if (cancelled() === true) {
            return
          }
          if (saveDialogReturnValue.canceled) {
            // User cancelled, stop
            setIsCreating(false)
            return
          }
          outputDir = saveDialogReturnValue.filePath ?? null
        }
        // Create blocks
        let result: Result
        const [firstSecret, ...concealedSecrets] = secretsList
        // The type is checked here too, as a single block is never
        // created with no passphrase
        if (
          isBlockset === true &&
          form.values.noPassphrase === true &&
          firstSecret !== undefined
        ) {
          result = await window.api.invoke.createBlocksetWithNoPassphrase(
            firstSecret.message,
            concealedSecrets,
            label,
            number,
            threshold
          )
        } else if (isBlockset === true) {
          result = await window.api.invoke.create(
            secretsList,
            label,
            true,
            number,
            threshold
          )
        } else {
          result = await window.api.invoke.create(secretsList, label)
        }
        if (cancelled() === true) {
          return
        }
        if (result.success === false) {
          if (result.yubikeyErrorCode !== undefined) {
            setYubikeyError(yubikeyErrorMessage(result.yubikeyErrorCode))
          } else {
            setCreationError({
              message: isBlockset
                ? "routes.create.couldNotCreateBlockset"
                : "routes.create.couldNotCreateBlock",
            })
          }
          setIsCreating(false)
          return
        }
        // Create detached archives — the blocks exist in memory only
        // until the preview shows them, so a failure here drops them
        // rather than showing blocks for archives that were not written
        if (outputDir !== null) {
          const archivesDir = outputDir
          // All or nothing — a run that fails or is cancelled (see
          // cancelCreation above) leaves no archive on disk
          const archivesResult = await window.api.invoke.createDetachedArchives(
            detachedArchives.map((detachedArchive) => {
              return {
                blockContent: detachedArchive.blockContent,
                filePaths: detachedArchive.files.map(
                  (file) => file.absolutePath
                ),
              }
            }),
            archivesDir
          )
          // Known limit: a cancellation that lands after the main process
          // has finished the last archive, and before its answer gets
          // here, finds nothing left to stop — the archives then stay on
          // disk while the blocks that open them are dropped. The gap is
          // one message between the two processes
          if (cancelled() === true) {
            return
          }
          if (archivesResult.success === false) {
            setCreationError({
              count: detachedArchives.length,
              message: "routes.create.couldNotCreateArchive",
            })
            setIsCreating(false)
            return
          }
          showNotificationWithButton({
            message: t("routes.create.archiveCreated", {
              count: detachedArchives.length,
            }),
            buttonLabel: t("common.show"),
            buttonOnClick: () => {
              void window.api.invoke.openPath(archivesDir)
            },
            slot: archiveCreatedNotificationSlot,
          })
        }
        resetForm()
        setQrs(result.qrs)
        setShowingHashes(false)
        setBlocksKept(false)
        setIsCreating(false)
        setStep("preview")
      }
    },
    [form, secrets, t, resetForm, setDefaultSlot, validateSecrets]
  )
  // Apply persisted print settings, falling back to platform defaults and the
  // built-in per-printer default scale for statement size.
  const applyPrintSettings = useCallback(
    (printerName: string, selectedPaperSize: PaperSize) => {
      const printSettings = window.api.invokeSync.getConfig("printSettings")
      const setting = printSettings?.[printerName]?.[selectedPaperSize]
      const defaultScale =
        selectedPaperSize === "statement"
          ? (defaultStatementScale[printerName] ?? 1)
          : 1
      setHeavyweight(setting?.heavyweight ?? false)
      setCustomScale(setting?.customScale ?? window.api.platform === "darwin")
      setScale(clampScale(setting?.scale ?? defaultScale))
    },
    []
  )
  const selectPrinter = useCallback(
    async (printerName: string) => {
      setSelectedPrinter(printerName)
      let sizes: PaperSize[]
      try {
        sizes = await window.api.invoke.getSupportedPaperSizes(printerName)
      } catch {
        sizes = []
      }
      if (sizes.length === 0) {
        // Fall back to all sizes on failure and on an empty answer alike
        // (a driver advertising none of the app’s sizes) — print()
        // validates support as a safety net, whereas accepting an empty
        // list would gray the paper select with no way forward
        sizes = paperSizeOptions.map((option) => option.value)
      }
      setSupportedPaperSizes(sizes)
      // Keep the current selection if the new printer supports it (avoids the
      // Print button flickering disabled during the async round-trip), then
      // fall back to the paper size last used with this printer.
      const savedPaperSize =
        window.api.invokeSync.getConfig("paperSizes")?.[printerName]
      const nextSize =
        paperSize !== null && sizes.includes(paperSize)
          ? paperSize
          : savedPaperSize !== undefined && sizes.includes(savedPaperSize)
            ? savedPaperSize
            : (sizes[0] ?? null)
      setPaperSize(nextSize)
      if (nextSize !== null) {
        applyPrintSettings(printerName, nextSize)
      }
    },
    [paperSize, applyPrintSettings]
  )
  // Persist the printer (so an auto-selected default also becomes the
  // preferred printer), its paper size and its settings for that size.
  const savePrintSettings = useCallback(
    (
      printerName: string,
      selectedPaperSize: PaperSize,
      setting: PrintSetting
    ) => {
      window.api.invokeSync.setConfig("printer", printerName)
      const paperSizes = window.api.invokeSync.getConfig("paperSizes") ?? {}
      window.api.invokeSync.setConfig("paperSizes", {
        ...paperSizes,
        [printerName]: selectedPaperSize,
      })
      const printSettings =
        window.api.invokeSync.getConfig("printSettings") ?? {}
      window.api.invokeSync.setConfig("printSettings", {
        ...printSettings,
        [printerName]: {
          ...printSettings[printerName],
          [selectedPaperSize]: setting,
        },
      })
    },
    []
  )
  // A print under way belongs to this view, like a creation (see
  // creationRef above): the ref holds a token for the run, and a run
  // that no longer finds its own token there has been cancelled — by
  // its notification’s button or by the view being left. It then sends nothing more, and what it had
  // queued is called back (see cancelPrintJobs in
  // src/handlers/print.ts) — a page the printer already holds still
  // prints. The token keeps whether the blocks were kept before the
  // run, which a cancelled one gives back, and whether every block is
  // with the printer: leaving the view then lets the print finish
  const printRunRef = useRef<null | { blocksKept: boolean; queued: boolean }>(
    null
  )
  const cancelPrint = useCallback(() => {
    const run = printRunRef.current
    if (run === null) {
      return
    }
    printRunRef.current = null
    void window.api.invoke.cancelPrintJobs()
    setIsPrinting(false)
    setBlocksKept(run.blocksKept)
    // Said in place of the notification the print showed, with the
    // sign every notification said in the place of another gives (see
    // src/main/utilities/notificationSlot.ts) — it then goes after the
    // usual delay like any other
    showInNotificationSlot(printingNotificationSlot, {
      message: t("routes.create.printingCancelled"),
    })
  }, [t])
  useEffect(() => {
    return () => {
      const run = printRunRef.current
      if (run === null) {
        return
      }
      printRunRef.current = null
      hideNotificationSlot(printingNotificationSlot)
      if (run.queued === false) {
        void window.api.invoke.cancelPrintJobs()
      }
    }
  }, [])
  // Wait for the printer to be through with what it was sent, asking
  // once a second — without a delay, lpstat would be spawned as fast as
  // the IPC round-trip allows
  const waitForPrinter = useCallback(
    async (printerName: string, cancelled: () => boolean): Promise<boolean> => {
      for (;;) {
        const status = await window.api.invoke.getPrinterStatus(printerName)
        if (cancelled() === true) {
          return false
        }
        if (status === "standby") {
          return true
        }
        await sleep(1000)
        if (cancelled() === true) {
          return false
        }
      }
    },
    []
  )
  const handlePrint = useCallback(
    async (printerName: string, selectedPaperSize: PaperSize) => {
      const run = { blocksKept: blocksKept, queued: false }
      printRunRef.current = run
      const cancelled = (): boolean => {
        return printRunRef.current !== run
      }
      setIsPrinting(true)
      // Stays for as long as the print runs, so it can be cancelled
      // from here — the system’s print queue may be out of reach
      showPrintingNotification(
        qrs.length > 1
          ? t("routes.create.printingBlockset")
          : t("routes.create.printingBlock"),
        t("common.cancel"),
        cancelPrint
      )
      // Bounded here too, as Enter prints before the field has lost the
      // focus, which is when it bounds what was typed
      const numericScale = typeof scale === "number" ? clampScale(scale) : 1
      savePrintSettings(printerName, selectedPaperSize, {
        heavyweight,
        customScale,
        scale: numericScale,
      })
      try {
        const mediaSize =
          selectedPaperSize === "statement"
            ? { width: 5.5, height: 8.5 }
            : { width: 8.5, height: 11 }
        const printScale = customScale ? numericScale : 1
        for (const qr of qrs) {
          // Print PDF (block + trim marks) is rendered on demand, only when
          // the user actually prints.
          const pdf = await window.api.invoke.renderCarrierPdf(
            qr.payload,
            qr.label,
            mediaSize,
            printScale
          )
          if (cancelled() === true) {
            return
          }
          await window.api.invoke.print(
            printerName,
            pdf,
            qr.copies,
            selectedPaperSize,
            heavyweight
          )
          if (cancelled() === true) {
            // Queued after the others were called back
            void window.api.invoke.cancelPrintJobs()
            return
          }
        }
        // Every block is with the printer, which is not yet every block
        // printed: a printer that is asleep, offline or out of paper
        // takes the jobs all the same. The blocks count as kept once
        // its queue has emptied, so leaving before then still asks
        run.queued = true
        if ((await waitForPrinter(printerName, cancelled)) === false) {
          return
        }
        setBlocksKept(true)
        printRunRef.current = null
        hideNotificationSlot(printingNotificationSlot)
        setIsPrinting(false)
      } catch (printError) {
        if (cancelled() === true) {
          return
        }
        printRunRef.current = null
        hideNotificationSlot(printingNotificationSlot)
        setIsPrinting(false)
        // Only the genuine unsupported-size refusal (see print.ts) gets
        // the paper-size message — every other failure in the flow (a
        // sleeping printer timing out, a submission error) is a
        // communication problem, and misreporting it as a paper-size
        // problem sends the user down the wrong path
        setError({
          message:
            printError instanceof Error &&
            printError.message.includes("does not support")
              ? "routes.create.printerDoesNotSupportPaperSize"
              : "routes.create.printerCommunicationFailed",
        })
      }
    },
    [
      blocksKept,
      cancelPrint,
      customScale,
      heavyweight,
      qrs,
      savePrintSettings,
      scale,
      t,
      waitForPrinter,
    ]
  )
  // Calibration print: the calibration block at scale 1 on regular
  // (non-heavyweight) paper, so the user can measure it and determine
  // the scale — a block to the printer that holds nothing of the backup
  // (see renderCalibrationPdf in src/handlers/create.ts)
  const printCalibration = useCallback(
    async (printerName: string, selectedPaperSize: PaperSize) => {
      const run = { blocksKept: blocksKept, queued: false }
      printRunRef.current = run
      const cancelled = (): boolean => {
        return printRunRef.current !== run
      }
      setIsPrinting(true)
      // Cancelled from its notification like a print run — which shows
      // above the modal, and is the way out of it while it prints
      showPrintingNotification(
        t("routes.create.printingCalibrationBlock"),
        t("common.cancel"),
        cancelPrint
      )
      try {
        const mediaSize =
          selectedPaperSize === "statement"
            ? { width: 5.5, height: 8.5 }
            : { width: 8.5, height: 11 }
        const pdf = await window.api.invoke.renderCalibrationPdf(mediaSize)
        if (cancelled() === true) {
          return
        }
        await window.api.invoke.print(printerName, pdf, 1, selectedPaperSize)
        if (cancelled() === true) {
          // Queued after the print was cancelled
          void window.api.invoke.cancelPrintJobs()
          return
        }
        run.queued = true
        if ((await waitForPrinter(printerName, cancelled)) === false) {
          return
        }
        printRunRef.current = null
        hideNotificationSlot(printingNotificationSlot)
        setIsPrinting(false)
        setDetermineScaleStep("measure")
      } catch (printError) {
        if (cancelled() === true) {
          return
        }
        printRunRef.current = null
        hideNotificationSlot(printingNotificationSlot)
        setIsPrinting(false)
        // Only the genuine unsupported-size refusal (see print.ts) gets
        // the paper-size message — every other failure in the flow (a
        // sleeping printer timing out, a submission error) is a
        // communication problem, and misreporting it as a paper-size
        // problem sends the user down the wrong path
        setError({
          message:
            printError instanceof Error &&
            printError.message.includes("does not support")
              ? "routes.create.printerDoesNotSupportPaperSize"
              : "routes.create.printerCommunicationFailed",
        })
      }
    },
    [blocksKept, cancelPrint, t, waitForPrinter]
  )
  useEffect(() => {
    if (Object.keys(form.errors).length > 0) {
      form.validate()
    }
    // The profile is a dependency too — toggling Paranoid mode can clear
    // (or restore) a passphrase-too-weak error without an edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language, activeKdfProfile])
  useEffect(() => {
    const removeListener = window.api.events.menuInsert(async (type) => {
      if (type === "mnemonic") {
        const mnemonic = window.api.invokeSync.generateMnemonic()
        insertAtCursor(mnemonic)
      } else if (type === "passphrase") {
        const passphrase = await window.api.invoke.generatePassphrase()
        insertAtCursor(passphrase)
      } else if (type === "password") {
        const password = await window.api.invoke.generatePassword()
        insertAtCursor(password)
      } else if (type === "scanQrCode") {
        setSelection(captureSelection())
        setShowScanner(true)
      }
    })
    return () => {
      removeListener()
      // Disable insert mode before component is unmounted
      void window.api.invoke.disableModes(["insert"])
    }
  }, [])
  if (["setup", "secrets", "preview"].includes(step) === false) {
    throw new Error("Invalid step")
  }
  if (step === "setup") {
    // Next and Enter in the label field do the same
    const goToSecrets = () => {
      if (form.values.backupType === null) {
        return
      }
      if (form.validateField("label").hasError === false) {
        // A single block always takes a passphrase
        if (isBlocksetBackupType(form.values.backupType) === false) {
          form.setFieldValue("noPassphrase", false)
        }
        setStep("secrets")
      } else {
        // The caret goes to the field at fault
        focusFieldToCorrect(form.getInputNode("label"))
      }
    }
    return (
      // Focusable so the focus can be parked on it, should neither a
      // field nor the button take it (see src/main/utilities/focus.ts)
      <Frame ref={frameRef} tabIndex={-1}>
        <Select
          comboboxProps={{ keepMounted: false }}
          data={[
            {
              value: "singleBlock",
              label: t("routes.create.singleBlock"),
            },
            ...blocksetBackupTypes.map((type) => ({
              value: type.value,
              label: t(`routes.create.${type.value}`),
            })),
          ]}
          label={t("routes.create.backupType")}
          placeholder={t("routes.create.selectBackupType")}
          required
          {...form.getInputProps("backupType")}
        />
        {form.values.backupType !== null ? (
          <Text mt="xs" size="sm">
            {t(`routes.create.${form.values.backupType}Description`)}
          </Text>
        ) : null}
        <Space h="lg" />
        <TextInput
          label={t("routes.create.label")}
          placeholder={t("routes.create.typeLabel")}
          {...form.getInputProps("label", { withFocus: false })}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // The key is used up here — left alone, it would go on to
              // break a line in the secret field the focus moves to
              event.preventDefault()
              goToSecrets()
            }
          }}
        />
        <Space h="xl" />
        <Button
          disabled={form.values.backupType === null}
          fullWidth
          onClick={goToSecrets}
          size="sm"
          variant="signatureGradient"
        >
          {t("common.next")}
        </Button>
      </Frame>
    )
  }
  if (step === "secrets") {
    // Show form
    const blockUsage = getBlockUsage(form.values.backupType, secrets)
    const currentSecret = secrets[secretIndex]
    const currentEntry = form.values.secrets[secretIndex]
    const isBlockset = isBlocksetBackupType(form.values.backupType)
    const noPassphrase = form.values.noPassphrase
    // The switch is the first secret’s — concealed secrets keep their
    // passphrases
    const secretTakesNoPassphrase = noPassphrase === true && secretIndex === 0
    const blocksetBackupType = blocksetBackupTypes.find(
      (type) => type.value === form.values.backupType
    )
    const stepFields = (
      <Fragment>
        <SecretTextareaWithUsage
          autosize
          blockset={isBlockset}
          blockUsage={blockUsage}
          disabled={isCreating}
          key={`secret${secretIndex}`}
          label={t("routes.create.secret")}
          // Three lines hold a 24-word mnemonic at the minimum window
          // width — the field scrolls beyond that rather than growing,
          // so the step fits the window whatever is typed
          maxRows={3}
          minRows={2}
          onBlur={() => {
            void window.api.invoke.disableModes(["insert"])
          }}
          onFocus={() => {
            void window.api.invoke.enableModes(["insert"])
          }}
          // With a detached archive the secret can be left empty (see
          // the secret’s validation above)
          placeholder={t(
            hasDetachedArchive(currentSecret) === false
              ? "routes.create.typeSecret"
              : "routes.create.typeSecretOptional"
          )}
          required={hasDetachedArchive(currentSecret) === false}
          {...form.getInputProps(`secrets.${secretIndex}.secret`, {
            withFocus: false,
          })}
        />
        {/* One line under the secret for its detached archive — the hint
            that one can be bound until it is, then the archive
            itself, so the hint sits where its result appears and stays
            in view while the secret is typed. Set like the description
            under the backup type on the setup step: sm text, tight
            under its field. Both states are one line of that text, laid
            out the same way — words with a link among them, the link
            set as the hint’s are — so they are the same height and
            binding an archive does not move the form */}
        {currentSecret !== undefined &&
        currentSecret.detachedArchive !== null ? (
          <Text mt="xs" size="sm">
            {t(
              isBlockset === true
                ? "routes.create.blocksetProtectedArchive"
                : "routes.create.blockProtectedArchive"
            )}
            <Popover
              onChange={(opened) => {
                if (opened === false) {
                  closeDetachedArchivePopover()
                }
              }}
              opened={detachedArchivePopoverOpened}
              // The file list keeps Tab within itself while it is open
              // (see detachedArchivePopoverContentRef for where the
              // focus goes as it opens and closes)
              trapFocus={detachedArchivePopoverTrapFocus}
              width={"440px"}
              withArrow
            >
              <Popover.Target>
                {/* The link of a hint, so a click while a passphrase
                    is typed opens the file list rather than the weak
                    passphrase disclaimer (see
                    src/main/components/HintLink.tsx) */}
                <HintLink
                  ml="xs"
                  onClick={toggleDetachedArchivePopover}
                  ref={archiveButtonRef}
                >
                  {currentSecret.detachedArchive.filename}.superbacked
                </HintLink>
              </Popover.Target>
              <Popover.Dropdown>
                <div
                  data-autofocus
                  ref={detachedArchivePopoverContentRef}
                  style={{ outline: "none" }}
                  tabIndex={-1}
                >
                  <ScrollArea.Autosize
                    mah={150}
                    scrollHideDelay={0}
                    type="scroll"
                  >
                    <FileList
                      files={currentSecret.detachedArchive.files}
                      onRemoveFile={(file) => {
                        fileManagerRef.current?.removeFile(file)
                      }}
                    />
                  </ScrollArea.Autosize>
                </div>
              </Popover.Dropdown>
            </Popover>
          </Text>
        ) : (
          <Text mt="xs" size="sm">
            <ChooseHint
              i18nKey={
                isBlockset === true
                  ? "routes.create.dropOrChooseFileOrFolderToCreateAndBindArchiveToBlockset"
                  : "routes.create.dropOrChooseFileOrFolderToCreateAndBindArchiveToBlock"
              }
              onChooseAny={() => {
                void fileManagerRef.current?.chooseFiles("filesAndFolders")
              }}
              onChooseFile={() => {
                void fileManagerRef.current?.chooseFiles("files")
              }}
              onChooseFolder={() => {
                void fileManagerRef.current?.chooseFiles("folders")
              }}
            />
          </Text>
        )}
        <Space h="lg" />
        {/* Kept in place and disabled for the first secret of a
            blockset with no passphrase — hiding it would move the form
            as the switch under it is turned */}
        <PassphraseInputWithStrength
          disabled={isCreating === true || secretTakesNoPassphrase === true}
          generatePassphrase={async () => {
            const passphrase = await window.api.invoke.generatePassphrase()
            form.setFieldValue(`secrets.${secretIndex}.passphrase`, passphrase)
            return passphrase
          }}
          kdfProfile={activeKdfProfile}
          key={`passphrase${secretIndex}`}
          label={t("common.passphrase")}
          // Two lines here, fewer than the field’s own limit, for the
          // same reason as the secret above
          maxRows={2}
          onWeakPassphrasePrompt={(easyToBruteForce) => {
            setWeakPassphraseEasyToBruteForce(easyToBruteForce)
            setWeakPassphraseDisclaimerOpened(true)
          }}
          onWeakPassphraseReset={handleWeakPassphraseReset}
          placeholder={t("common.typePassphrase")}
          ref={passphraseInputRef}
          required={secretTakesNoPassphrase === false}
          weakPassphraseAllowedFor={
            currentEntry?.weakPassphraseAllowedFor ?? null
          }
          {...form.getInputProps(`secrets.${secretIndex}.passphrase`, {
            withFocus: false,
          })}
        />
        {/* For blocksets, where the YubiKey switch is for single blocks.
            Under a concealed secret it holds its place unseen, so the
            form keeps its height from one secret to the next */}
        {isBlockset === true ? (
          <Fragment>
            <Space h="md" />
            <Switch
              checked={noPassphrase}
              disabled={isCreating}
              // Named as its disclaimer is, and as the prompt that
              // restores such a blockset is (see
              // src/main/components/NoPassphraseModal.tsx)
              label={t("routes.create.noPassphrase")}
              onChange={(event) => {
                handleNoPassphraseChange(event.currentTarget.checked)
              }}
              ref={noPassphraseSwitchRef}
              style={{ visibility: secretIndex === 0 ? "visible" : "hidden" }}
              // The disabled state swaps the track color through the
              // property the on/off transition animates — snapped, like
              // every other form element (see
              // src/main/components/YubiKeyProtection.tsx)
              styles={{
                track: isCreating === true ? { transition: "none" } : {},
              }}
              withThumbIndicator={false}
              // Inside the form, so taking the focus from a weak
              // passphrase would open its disclaimer over a passphrase
              // about to be given up — the switch shows its own warning
              wrapperProps={{
                onMouseDown: (event) => {
                  event.preventDefault()
                },
              }}
            />
          </Fragment>
        ) : null}
        {/* Hidden for blocksets (YubiKey protection is supported for single
            blocks only) and for a YubiKey secret (its backup must not depend
            on the YubiKey it provisions — see the entry flag) */}
        {isBlockset === false &&
        (currentEntry === undefined || currentEntry.yubikeySecret !== true) ? (
          <Fragment>
            <Space h="md" />
            <YubiKeyProtection
              checked={
                currentEntry !== undefined && currentEntry.yubikey === true
              }
              disabled={isCreating}
              label={t("common.protectWithYubiKey")}
              onChange={handleYubikeyChange}
              onSlotChange={handleSlotChange}
              slot={currentEntry?.slot ?? "2"}
            />
          </Fragment>
        ) : null}
      </Fragment>
    )
    // Add secret sits at the end of the secret selector, where a new
    // segment appears. Available whatever the other secrets hold — any
    // of them can be returned to, and creation validates them all (see
    // validateSecrets above) — and unavailable only once the form holds
    // as many as it allows (see maxSecretCount above) or while the block
    // has no room for another. A secret still empty takes no space yet
    // (the usage ignores empty messages), so room is measured as if
    // every empty secret and the one to add each held a single character
    // — which counts the overhead every secret carries, larger in a
    // blockset
    const usageWithAnotherSecret = getBlockUsage(form.values.backupType, [
      ...secrets.map((secretState) => {
        return secretState.secret === "" && secretState.detachedArchive === null
          ? { secret: "x", detachedArchive: null }
          : secretState
      }),
      { secret: "x", detachedArchive: null },
    ])
    const addSecretDisabled =
      isCreating ||
      form.values.secrets.length >= maxSecretCount ||
      usageWithAnotherSecret.remainingSpace < 0
    // Removing a secret that holds anything asks first — the button sits
    // on the segment that selects it, a slip away from switching
    const handleRemoveSecret = () => {
      if (
        currentEntry === undefined ||
        currentEntry.secret !== "" ||
        currentEntry.passphrase !== "" ||
        hasDetachedArchive(currentSecret) === true
      ) {
        setShowRemoveSecretDisclaimer(true)
      } else {
        removeSecretEntry()
      }
    }
    const detachedArchiveCount = secrets.filter(
      (secretState) => secretState.detachedArchive !== null
    ).length
    let createButtonLabel: string
    if (detachedArchiveCount === 0) {
      createButtonLabel = isBlockset
        ? t("routes.create.createBlockset")
        : t("routes.create.createBlock")
    } else {
      createButtonLabel = isBlockset
        ? t("routes.create.createBlocksetAndArchive", {
            count: detachedArchiveCount,
          })
        : t("routes.create.createBlockAndArchive", {
            count: detachedArchiveCount,
          })
    }

    const backupType: ValidBackupType = form.values.backupType ?? "singleBlock"

    return (
      <Fragment>
        {/* Focusable so a click on blank space focuses the container
            rather than nothing — the weak passphrase disclaimer then
            prompts on it like inside a modal (see
            src/main/components/PassphraseInputWithStrength.tsx) */}
        <Frame ref={frameRef} tabIndex={-1}>
          <FileManager
            handleFiles={(handledFiles) => {
              // A creation that failed says so until the form changes —
              // the files of an archive are part of the form
              setCreationError(null)
              // The first files dropped on a secret wait for the
              // disclaimer that explains detached archives — files added
              // to an archive already bound, or removed from it,
              // go straight through
              if (
                handledFiles.length > 0 &&
                hasDetachedArchive(currentSecret) === false
              ) {
                // The field being typed in, if any — read before the
                // disclaimer takes the focus (see archiveFlowFieldRef)
                archiveFlowFieldRef.current =
                  document.activeElement instanceof HTMLInputElement ||
                  document.activeElement instanceof HTMLTextAreaElement
                    ? document.activeElement
                    : null
                setPendingArchiveFiles(handledFiles)
                return
              }
              // The file list closes with the archive it lists — the
              // list goes from the page when the last file is removed,
              // and left open it would show again, unasked, on the next
              // archive bound
              if (handledFiles.length === 0) {
                closeDetachedArchivePopover()
              } else if (
                handledFiles.length >=
                  (currentSecret?.detachedArchive?.files.length ?? 0) &&
                detachedArchivePopoverOpened === false
              ) {
                // More files for an archive already bound (removing
                // one leaves fewer) — nothing else on the page changes,
                // so the file list opens to show what the archive now
                // holds. A field being typed in gets the focus back as
                // the list closes
                openDetachedArchivePopover()
              }
              updateSecretsState(form.values, { [secretIndex]: handledFiles })
            }}
            initialFiles={currentSecret?.detachedArchive?.files}
            key={secretIndex}
            mode="detached"
            ref={fileManagerRef}
          />
          {/* One segment per secret, shown while concealed secrets are
              enabled — any of them can be returned to, and each keeps
              its values while another shows. Outside the form, so
              leaving a passphrase for another secret is not a decision
              point for the weak passphrase disclaimer (see
              src/main/components/PassphraseInputWithStrength.tsx), which
              would otherwise open for one secret as another appears —
              creation validates every secret instead (see
              validateSecrets above). Pressing a segment does not take
              the focus on the way down for the same reason: the frame
              around it would, and it contains the form */}
          {concealedSecretsEnabled === true ? (
            <Fragment>
              {/* Both controls are the xs input height (see
                  --sb-input-height-xs in src/main/App.tsx): the button
                  through the theme, the selector through its line
                  height below */}
              <Group gap="xs" wrap="nowrap">
                <SegmentedControl
                  data={form.values.secrets.map((_, index) => ({
                    label:
                      // The selected secret can be removed from its own
                      // segment — never the first, which the block is
                      // for, and never one that is not showing. The
                      // button sits at the right edge, out of the flow,
                      // so the name stays centered and the segments
                      // keep their height with or without it
                      index > 0 && index === secretIndex ? (
                        <Box style={{ position: "relative" }}>
                          {t("routes.create.secretNumbered", {
                            number: index + 1,
                          })}
                          {/* The remove button of the file list (see
                              src/main/components/FileList.tsx) — one
                              control for removing an item, wherever it
                              is */}
                          <CloseButton
                            aria-label={t("routes.create.removeSecret")}
                            disabled={isCreating}
                            onClick={(event) => {
                              // The segment is a label — the click must
                              // not reach it
                              event.preventDefault()
                              event.stopPropagation()
                              handleRemoveSecret()
                            }}
                            size="xs"
                            style={{
                              position: "absolute",
                              right: 0,
                              top: "50%",
                              transform: "translateY(-50%)",
                            }}
                          />
                        </Box>
                      ) : (
                        t("routes.create.secretNumbered", {
                          number: index + 1,
                        })
                      ),
                    value: String(index),
                  }))}
                  disabled={isCreating}
                  fullWidth
                  onChange={(value) => {
                    closeDetachedArchivePopover()
                    setSecretIndex(Number(value))
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault()
                  }}
                  size="xs"
                  style={{ flex: 1 }}
                  // 4px of track and 2px of label padding on each side
                  // leave 20px for the line — 32px in all. The label
                  // does not clip, so the remove button’s focus ring
                  // (2px offset + 2px outline around its 18px) shows
                  // whole — it reaches into the padding and the track
                  styles={{
                    label: { lineHeight: "20px", overflow: "visible" },
                  }}
                  value={String(secretIndex)}
                />
                <Button
                  disabled={addSecretDisabled}
                  onClick={addSecretEntry}
                  size="xs"
                  variant="default"
                >
                  {t("routes.create.addSecret")}
                </Button>
              </Group>
              <Space h="lg" />
            </Fragment>
          ) : null}
          <form
            noValidate
            onSubmit={(event) => {
              // Validation runs inside, as it may switch to another
              // secret — the form’s own submit wrapper would only
              // report on the one showing
              event.preventDefault()
              void handleCreate()
            }}
          >
            {stepFields}
            <Space h="xl" />
            {yubikeyError !== null ? (
              <Fragment>
                <Text c="red" role="alert" size="sm">
                  {t(yubikeyError)}
                </Text>
                <Space h="md" />
              </Fragment>
            ) : creationError !== null ? (
              <Fragment>
                <Text c="red" role="alert" size="sm">
                  {t(creationError.message, { count: creationError.count })}
                </Text>
                <Space h="md" />
              </Fragment>
            ) : null}
            <Group gap="xs" wrap="nowrap">
              {/* Back to the setup step, left of the call to action like
                  on the restore applets (see src/main/routes/Restore.tsx)
                  — nothing is discarded: secrets, passphrases and
                  detached archives are kept, and next returns to the
                  secret left */}
              <Button
                disabled={isCreating}
                onClick={() => {
                  // What stopped a creation is not carried to another
                  // step and back
                  setYubikeyError(null)
                  setCreationError(null)
                  setStep("setup")
                }}
                // Inside the form, so taking the focus from a weak
                // passphrase would open its disclaimer in place of
                // going back — creation asks instead
                onMouseDown={(event) => {
                  event.preventDefault()
                }}
                size="sm"
                variant="default"
              >
                {t("common.back")}
              </Button>
              <Button
                disabled={isCreating}
                loading={isCreating}
                onClick={() => {
                  void handleCreate()
                }}
                ref={createButtonRef}
                size="sm"
                style={{ flex: 1 }}
                variant="signatureGradient"
              >
                {createButtonLabel}
              </Button>
            </Group>
          </form>
          <Modal
            centered
            layer="task"
            onClose={() => {
              setShowScanner(false)
            }}
            opened={showScanner}
            padding={0}
            size="md"
            // The scanner fills the modal, so the header (which holds the
            // close button alone) floats over it at the top-right corner,
            // inset like the corner controls elsewhere, rather than
            // pushing the scanner down — above the scanner’s own layers
            // (see the containers in src/main/components/Scanner.tsx), so
            // the button takes the click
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
            <ModalContainer>
              <Scanner
                handleCode={(code) => {
                  if (selection !== null) {
                    restoreSelection(selection)
                    insertAtCursor(code)
                  }
                  setShowScanner(false)
                  return true
                }}
                ref={scannerRef}
              />
            </ModalContainer>
          </Modal>
        </Frame>
        <CreateDisclaimerModal
          archiveOnly={
            detachedArchiveCount > 0 &&
            secrets.every((secretState) => secretState.secret === "")
          }
          backupType={backupType}
          detachedArchiveCount={detachedArchiveCount}
          noPassphrase={noPassphrase}
          onClose={() => setShowDisclaimer(false)}
          onConfirm={() => {
            setShowDisclaimer(false)
            createFocusReturn.set(createButtonRef)
            void handleCreate(true)
          }}
          opened={showDisclaimer}
          secretCount={
            // A secret left empty for its detached archive counts too
            secrets.filter((secretState) => {
              return (
                secretState.secret !== "" ||
                secretState.detachedArchive !== null
              )
            }).length
          }
          shares={blocksetBackupType?.shares}
          threshold={blocksetBackupType?.threshold}
          yubikeyProtectedPositions={
            isBlockset
              ? []
              : form.values.secrets.flatMap((entry, index) =>
                  entry.yubikey === true ? [index + 1] : []
                )
          }
        />
        {/* Explains detached archives when files are first dropped on a
            secret — a blockset restores with a threshold of blocks and
            takes no YubiKey, so it is described in its own words */}
        <ConfirmationModal
          callToAction="confirm"
          confirmLabel={t("routes.create.continue")}
          description={t(
            isBlockset === true
              ? "routes.create.createArchiveBlocksetDescription"
              : "routes.create.createArchiveBlockDescription"
          )}
          layer="decision"
          onCancel={() => {
            // Declined — the file manager lets go of the files it holds
            setPendingArchiveFiles(null)
            fileManagerRef.current?.reset()
          }}
          onConfirm={() => {
            // A new archive shows its name only — the file list opens
            // when asked for or as more files are added
            closeDetachedArchivePopover()
            if (pendingArchiveFiles !== null) {
              // Both the modal closing and the view changing move the
              // focus, so both are told where it goes: back to the
              // field that had the caret (the modal returns it there
              // on its own, nothing named), else to the archive’s name
              const field = archiveFlowFieldRef.current
              archiveFlowFieldRef.current = null
              if (field !== null && field.isConnected === true) {
                viewFocusReturn.set(field)
              } else {
                archiveModalFocusReturn.set(archiveButtonRef)
                viewFocusReturn.set(archiveButtonRef)
              }
              updateSecretsState(form.values, {
                [secretIndex]: pendingArchiveFiles,
              })
              // An empty secret is no longer an error with an archive
              // bound — one raised by an earlier attempt goes
              const entry = form.values.secrets[secretIndex]
              if (entry !== undefined && entry.secret === "") {
                form.clearFieldError(`secrets.${secretIndex}.secret`)
              }
            }
            setPendingArchiveFiles(null)
          }}
          opened={pendingArchiveFiles !== null}
          returnFocusTo={archiveModalFocusReturn}
          title={t("routes.create.createArchive")}
        />
        {/* Asked before removing a concealed secret that holds anything
            (see the secret selector above) */}
        <ConfirmationModal
          callToAction="cancel"
          confirmLabel={t("routes.create.remove")}
          description={t("routes.create.removeSecretDescription")}
          layer="decision"
          onCancel={() => setShowRemoveSecretDisclaimer(false)}
          onConfirm={() => {
            setShowRemoveSecretDisclaimer(false)
            removeSecretEntry()
          }}
          opened={showRemoveSecretDisclaimer}
          title={t("routes.create.removeSecret")}
        />
        {/* What a secret without a passphrase gives up. Worded like the
            weak passphrase disclaimer (see
            src/main/components/WeakPassphraseDisclaimerModal.tsx) —
            “Cancel”, which keeps the passphrase, is the highlighted
            button */}
        <ConfirmationModal
          callToAction="cancel"
          confirmLabel={t("routes.create.useNoPassphrase")}
          // One sentence set like the weak passphrase disclaimer’s:
          // what is given up, then what not to do with it, in bold
          description={
            <Trans
              components={{
                bold: <Text fw="bold" inherit span />,
              }}
              i18nKey="routes.create.noPassphraseWarning"
              values={{
                shares: blocksetBackupType?.shares,
                threshold: blocksetBackupType?.threshold,
              }}
            />
          }
          layer="decision"
          onCancel={() => setShowNoPassphraseDisclaimer(false)}
          onConfirm={handleNoPassphraseConfirm}
          opened={showNoPassphraseDisclaimer}
          returnFocusTo={noPassphraseFocusReturn}
          title={t("routes.create.noPassphrase")}
        />
        <WeakPassphraseDisclaimerModal
          easyToBruteForce={weakPassphraseEasyToBruteForce}
          focusReturn={weakPassphraseFocusReturn}
          onAllow={handleWeakPassphraseAllow}
          onEditPassphrase={handleWeakPassphraseEdit}
          opened={weakPassphraseDisclaimerOpened}
        />
        <YubiKeyTouchModal opened={touchAwaited} />
      </Fragment>
    )
  } else {
    // Show preview
    // What the print modal’s buttons do, named so Enter in its number
    // fields does the same as the button under them
    const printReady = selectedPrinter !== null && paperSize !== null
    const printBlocks = () => {
      if (selectedPrinter !== null && paperSize !== null) {
        setShowPrintModal(false)
        printFocusReturn.set(printButtonRef)
        void handlePrint(selectedPrinter, paperSize)
      }
    }
    // Labels suggested for a hash — who may custody a block or where
    // it may be located — in the alphabetical order of the app’s
    // language. Suggestions only: any label can be typed
    const hashLabelSuggestions = [
      t("routes.create.hashLabels.attorney"),
      t("routes.create.hashLabels.heirs"),
      t("routes.create.hashLabels.notary"),
      t("routes.create.hashLabels.safeDepositBox"),
      t("routes.create.hashLabels.vault"),
    ].sort((first, second) => first.localeCompare(second, i18n.language))
    const blockHashes = getBlockHashes(qrs, hashLabels)
    const blockHashesLabel = getBlockHashesLabel(qrs)
    // Hashes leave the app once every label given fits, like a block’s
    const hashLabelsValid = blockHashes.every((blockHash) => {
      return (blockHash.label ?? "").length <= maxLabelLength
    })
    const applyMeasuredWidth = () => {
      if (typeof measuredWidth !== "number" || measuredWidth <= 0) {
        return
      }
      // scale = true width ÷ measured width, rounded to the
      // precision of the scale field.
      const computedScale =
        Math.round((trimMarkWidthMm / measuredWidth) * 1e5) / 1e5
      if (computedScale < minScale || computedScale > maxScale) {
        setMeasuredWidthOutOfRange(true)
        return
      }
      if (selectedPrinter !== null && paperSize !== null) {
        setScale(computedScale)
        savePrintSettings(selectedPrinter, paperSize, {
          heavyweight,
          customScale,
          scale: computedScale,
        })
      }
      determineScaleFocusReturn.set(scaleInputRef.current)
      setShowDetermineScaleModal(false)
    }
    // Not while the calibration block prints — the print is cancelled
    // from its notification first, which a printer that never answers
    // leaves as the way out
    const cancelDetermineScale = () => {
      setShowDetermineScaleModal(false)
    }
    const blocks: ReactNode[] = []
    for (const qr of qrs) {
      blocks.push(
        <BlockContainer key={qr.shortHash}>
          <Block src={`data:image/jpeg;base64,${qr.jpg}`} />
          <Select
            comboboxProps={{ keepMounted: false }}
            data={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
              { value: "4", label: "4" },
              { value: "5", label: "5" },
              { value: "6", label: "6" },
              { value: "7", label: "7" },
              { value: "8", label: "8" },
              { value: "9", label: "9" },
            ]}
            leftSection={<IconPrinter size={14} />}
            // onOptionSubmit rather than onChange — deselecting the current
            // count must not clear the field, and the controlled value keeps
            // the display on the last submitted option
            onOptionSubmit={(value) => {
              const updatedQr = {
                ...qr,
                copies: parseInt(value),
              }
              const updatedQrs = qrs.map((mappedQr) =>
                mappedQr.hash === qr.hash ? updatedQr : mappedQr
              )
              setQrs(updatedQrs)
            }}
            size="xs"
            sx={{
              position: "absolute",
              bottom: "5px",
              left: "45px",
              maxWidth: "70px",
            }}
            value={qr.copies.toString()}
          />
        </BlockContainer>
      )
    }
    const blocksView = (
      <Frame ref={frameRef}>
        <Blocks>
          {blocks}
          <Space h="lg" />
          <Button.Group sx={{ display: "inline-block" }}>
            <Button
              data-autofocus
              disabled={isPrinting}
              loading={isPrinting}
              onClick={async () => {
                const printers = await window.api.invoke.getPrinters()
                if (printers.length === 0) {
                  setError({
                    message: "routes.create.pleaseConnectPrinter",
                  })
                  return
                }
                setPrinterData(
                  printers.map((printer) => ({
                    label: printer.displayName,
                    value: printer.name,
                  }))
                )
                // Prefer the last selected printer (if still available),
                // otherwise fall back to the system default.
                const savedPrinter = window.api.invokeSync.getConfig("printer")
                const target =
                  printers.find((printer) => printer.name === savedPrinter)
                    ?.name ??
                  (await window.api.invoke.getDefaultPrinter())?.name ??
                  null
                if (target !== null && target !== "") {
                  void selectPrinter(target)
                } else {
                  setSelectedPrinter(null)
                  setSupportedPaperSizes([])
                  setPaperSize(null)
                }
                setShowPrintModal(true)
              }}
              ref={printButtonRef}
              variant="default"
            >
              {t("routes.create.print")}…
            </Button>
            <Button
              onClick={async () => {
                const result = await window.api.invoke.save(qrs, ["jpg", "pdf"])
                const directoryPath = result.directoryPath
                if (result.success === true && directoryPath !== undefined) {
                  setBlocksKept(true)
                  showNotificationWithButton({
                    message:
                      qrs.length > 1
                        ? t("routes.create.blocksetSaved")
                        : t("routes.create.blockSaved"),
                    buttonLabel: t("common.show"),
                    buttonOnClick: () => {
                      void window.api.invoke.openPath(directoryPath)
                    },
                    slot: savedNotificationSlot,
                  })
                } else if (result.canceled !== true) {
                  setError({
                    message:
                      qrs.length > 1
                        ? "routes.create.couldNotSaveBlockset"
                        : "routes.create.couldNotSaveBlock",
                  })
                }
              }}
              variant="default"
            >
              {t("routes.create.save")}…
            </Button>
            <Button
              onClick={() => {
                setShowingHashes(true)
              }}
              ref={showHashesButtonRef}
              variant="default"
            >
              {t("routes.create.showHash", { count: qrs.length })}…
            </Button>
            {/* Done means finished with the flow — the start screen, as
                in every other flow (another backup is one card away
                there). Through the trigger, so blocks neither printed
                nor saved are asked about first */}
            <Button
              onClick={() => {
                trigger(startScreenPath)
              }}
              variant="default"
            >
              {t("common.done")}
            </Button>
          </Button.Group>
        </Blocks>
      </Frame>
    )
    // The hashes of the blocks, to keep apart from them — what
    // restoring compares the blocks with to verify that none was
    // replaced or altered (see src/main/components/VerifyIntegrity.tsx).
    // Saved as a file or shown as a QR code, which carries them off a
    // computer that is offline. A view of its own in place of the
    // blocks, which stays through each action, as hashes may be kept in
    // more than one way — back is what returns to the blocks, so it
    // sits apart from the group
    const hashesView = (
      <Frame ref={frameRef} tabIndex={-1}>
        <Text size="sm">
          {t("routes.create.showHashDescription", { count: qrs.length })}
        </Text>
        {/* A label too long is said as it is typed, and nothing is
            saved or shown until it fits */}
        {qrs.map((qr, index) => {
          const hashLabel = hashLabels[qr.hash] ?? ""
          return (
            <Fragment key={qr.hash}>
              <Space h={index === 0 ? "xl" : "xs"} />
              {/* One line per block, so seven fit the window: the short
                  hash printed on the block, which stands for its hash
                  and leaves the width to the label, then what copies
                  the hash and what shows it as a QR code */}
              <Group align="flex-start" gap="xs" wrap="nowrap">
                <Text
                  ff="monospace"
                  lh="30px"
                  size="xs"
                  style={{ whiteSpace: "nowrap" }}
                >
                  <BlockHashText hash={qr.hash} short />
                </Text>
                {/* A text field that suggests: what is typed is the
                    label, whether or not it is among the suggestions.
                    They show as the field is clicked or typed in, not
                    as it takes the focus — the first field takes it as
                    the view shows, and tabbing through seven would
                    open a dropdown over the next each time */}
                <Autocomplete
                  aria-label={`${qr.shortHash} ${t("routes.create.label")}`}
                  comboboxProps={{ keepMounted: false }}
                  data={hashLabelSuggestions}
                  data-autofocus={index === 0 ? true : undefined}
                  error={
                    hashLabel.length > maxLabelLength
                      ? t("routes.create.labelTooLong")
                      : null
                  }
                  onChange={(value) => {
                    setHashLabels({
                      ...hashLabels,
                      [qr.hash]: value,
                    })
                  }}
                  openOnFocus={false}
                  placeholder={t("routes.create.typeLabel")}
                  size="xs"
                  style={{ flex: 1, minWidth: 0 }}
                  value={hashLabel}
                />
                <Button.Group>
                  <Button
                    onClick={async () => {
                      await copySecretText(qr.hash)
                    }}
                    size="xs"
                    variant="default"
                  >
                    {t("common.copy")}
                  </Button>
                  <Button
                    onClick={() => {
                      setHashesQrCode(qr.hash)
                      setShowHashesQrCodeModal(true)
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
        })}
        <Space h="xl" />
        <Group gap="xs" justify="center">
          <Button
            onClick={() => {
              // Back to the button that led here
              viewFocusReturn.set(showHashesButtonRef)
              setShowingHashes(false)
            }}
            size="sm"
            variant="default"
          >
            {t("common.back")}
          </Button>
          <Button.Group>
            <Button
              disabled={hashLabelsValid === false}
              onClick={async () => {
                const result = await window.api.invoke.saveBlockHashes(
                  blockHashes,
                  blockHashesLabel
                )
                const directoryPath = result.directoryPath
                if (result.success === true && directoryPath !== undefined) {
                  showNotificationWithButton({
                    message: t("routes.create.hashSaved", {
                      count: qrs.length,
                    }),
                    buttonLabel: t("common.show"),
                    buttonOnClick: () => {
                      void window.api.invoke.openPath(directoryPath)
                    },
                    slot: savedNotificationSlot,
                  })
                } else if (result.canceled !== true) {
                  setError({
                    count: qrs.length,
                    message: "routes.create.couldNotSaveHash",
                  })
                }
              }}
              size="sm"
              variant="default"
            >
              {t("routes.create.save")}…
            </Button>
            <Button
              disabled={hashLabelsValid === false}
              onClick={() => {
                setHashesQrCode(
                  encodeBlockHashes(blockHashes, blockHashesLabel)
                )
                setShowHashesQrCodeModal(true)
              }}
              rightSection={<IconQrcode size={14} />}
              size="sm"
              variant="default"
            >
              {t("routes.restore.showAsQrCode")}
            </Button>
            {/* Finished with the flow, as from the blocks — through the
                trigger, so blocks neither printed nor saved are asked
                about first */}
            <Button
              onClick={() => {
                trigger(startScreenPath)
              }}
              size="sm"
              variant="default"
            >
              {t("common.done")}
            </Button>
          </Button.Group>
        </Group>
      </Frame>
    )
    return (
      <Fragment>
        {showingHashes === true ? hashesView : blocksView}
        <QrCodeModal
          onClose={() => {
            setShowHashesQrCodeModal(false)
          }}
          opened={showHashesQrCodeModal}
          value={hashesQrCode}
        />
        <Modal
          centered
          layer="task"
          onClose={() => {
            setShowPrintModal(false)
          }}
          opened={showPrintModal}
          // Names its object like every action modal — the button below
          // stays the bare verb
          title={
            qrs.length > 1
              ? t("routes.create.printBlockset")
              : t("routes.create.printBlock")
          }
        >
          <Select
            comboboxProps={{ keepMounted: false }}
            data={printerData}
            label={t("routes.create.printer")}
            maxDropdownHeight={240}
            onChange={(value) => {
              if (value !== null) {
                window.api.invokeSync.setConfig("printer", value)
                void selectPrinter(value)
              }
            }}
            placeholder={`${t("routes.create.selectPrinter")}…`}
            required
            value={selectedPrinter}
          />
          <Space h="md" />
          <Select
            comboboxProps={{ keepMounted: false }}
            data={paperSizeOptions
              .filter((option) => supportedPaperSizes.includes(option.value))
              .map((option) => ({
                value: option.value,
                label: t(`routes.create.${option.label}`),
              }))}
            disabled={
              selectedPrinter === null || supportedPaperSizes.length === 0
            }
            label={t("routes.create.paper")}
            onChange={(value) => {
              if (value !== null && selectedPrinter !== null) {
                setPaperSize(value as PaperSize)
                applyPrintSettings(selectedPrinter, value as PaperSize)
              }
            }}
            placeholder={`${t("routes.create.selectPaper")}…`}
            required
            value={paperSize}
          />
          <Space h="md" />
          {/* Options that only configure a print enable exactly when
              a print is possible — same gate as the Print button */}
          <Switch
            checked={heavyweight}
            disabled={printReady === false}
            label={t("routes.create.heavyweight")}
            onChange={(event) => setHeavyweight(event.currentTarget.checked)}
            withThumbIndicator={false}
          />
          <Space h="md" />
          <Switch
            checked={customScale}
            disabled={printReady === false}
            label={t("routes.create.customScale")}
            onChange={(event) => setCustomScale(event.currentTarget.checked)}
            withThumbIndicator={false}
          />
          {customScale ? (
            <Fragment>
              <Space h="md" />
              <NumberInput
                allowNegative={false}
                decimalScale={5}
                hideControls
                label={t("routes.create.scale")}
                max={maxScale}
                min={minScale}
                onBlur={() => {
                  if (typeof scale !== "number") {
                    setScale(1)
                  }
                }}
                onChange={setScale}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    printBlocks()
                  }
                }}
                ref={scaleInputRef}
                value={scale}
              />
              <Space h="xs" />
              <Button
                disabled={printReady === false || isPrinting === true}
                fullWidth
                onClick={() => {
                  // The steps reset as the modal opens rather than as it
                  // closes, which would swap them while it fades out
                  setMeasuredWidth("")
                  setMeasuredWidthOutOfRange(false)
                  setDetermineScaleStep("print")
                  setShowDetermineScaleModal(true)
                }}
                size="sm"
                variant="signatureTextGradient"
              >
                {t("routes.create.determineScale")}
              </Button>
            </Fragment>
          ) : null}
          <Space h="xl" />
          {/* Ends like every action modal, and like the determine scale
              modal that opens over this one: cancel then the action, at
              the right. Cancel does what the close button does */}
          <Group justify="flex-end">
            <Button
              onClick={() => {
                setShowPrintModal(false)
              }}
              variant="default"
            >
              {t("common.cancel")}
            </Button>
            <Button
              data-autofocus={printReady === true ? true : undefined}
              disabled={printReady === false}
              onClick={printBlocks}
              variant="signatureGradient"
            >
              {t("routes.create.print")}
            </Button>
          </Group>
        </Modal>
        {/* Opens over the print modal, which shows again as this one
            closes — by its cancel button, its close button or Escape
            alike, or once the scale is determined. Both steps end like
            every action modal: cancel then the action, at the right */}
        <Modal
          centered
          closeButtonProps={{ disabled: isPrinting }}
          closeOnClickOutside={isPrinting === false}
          closeOnEscape={isPrinting === false}
          layer="task"
          onClose={cancelDetermineScale}
          opened={showDetermineScaleModal}
          ref={determineScaleModalRef}
          returnFocusTo={determineScaleFocusReturn}
          title={t("routes.create.determineScale")}
        >
          {determineScaleStep === "print" ? (
            <Fragment>
              <Text size="sm">
                {t("routes.create.determineScalePrint", {
                  paper:
                    selectedPaperOption !== undefined
                      ? t(`routes.create.${selectedPaperOption.label}`)
                      : "",
                  printer: selectedPrinterLabel,
                })}
              </Text>
              <Space h="xl" />
              <Group justify="flex-end">
                <Button
                  disabled={isPrinting}
                  onClick={cancelDetermineScale}
                  variant="default"
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  data-autofocus
                  disabled={printReady === false || isPrinting === true}
                  loading={isPrinting}
                  onClick={() => {
                    if (selectedPrinter !== null && paperSize !== null) {
                      void printCalibration(selectedPrinter, paperSize)
                    }
                  }}
                  variant="signatureGradient"
                >
                  {t("routes.create.print")}
                </Button>
              </Group>
            </Fragment>
          ) : (
            <Fragment>
              <Text size="sm">{t("routes.create.determineScaleMeasure")}</Text>
              <Space h="md" />
              <NumberInput
                allowNegative={false}
                decimalScale={2}
                error={
                  measuredWidthOutOfRange === true
                    ? t("routes.create.widthOutOfRange")
                    : null
                }
                hideControls
                label={t("routes.create.width")}
                min={0}
                onChange={(value) => {
                  setMeasuredWidth(value)
                  setMeasuredWidthOutOfRange(false)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    // Used up here, so it does not go on to press the
                    // control the focus moves to
                    event.preventDefault()
                    applyMeasuredWidth()
                  }
                }}
                required
                value={measuredWidth}
              />
              <Space h="xl" />
              <Group justify="flex-end">
                <Button onClick={cancelDetermineScale} variant="default">
                  {t("common.cancel")}
                </Button>
                <Button
                  disabled={
                    typeof measuredWidth !== "number" || measuredWidth <= 0
                  }
                  onClick={applyMeasuredWidth}
                  variant="signatureGradient"
                >
                  {t("routes.create.determine")}
                </Button>
              </Group>
            </Fragment>
          )}
        </Modal>
        <ErrorModal error={error} onClose={() => setError(null)} />
      </Fragment>
    )
  }
}

export default Create
