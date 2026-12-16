import { Button, Group, Space, Text, TextInput } from "@mantine/core"
import { useForm } from "@mantine/form"
import {
  Fragment,
  FunctionComponent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import PassphraseInputWithStrength, {
  PassphraseInputWithStrengthRef,
} from "@/src/main/components/PassphraseInputWithStrength"
import WeakPassphraseDisclaimerModal from "@/src/main/components/WeakPassphraseDisclaimerModal"
import YubiKeyProtection from "@/src/main/components/YubiKeyProtection"
import YubiKeyTouchPrompt from "@/src/main/components/YubiKeyTouchPrompt"
import {
  focusFirstInvalidField,
  useFocusReturnTarget,
  useRestoreFocusAfter,
} from "@/src/main/utilities/focus"
import { useActiveKdfProfile } from "@/src/main/utilities/useActiveKdfProfile"
import { useDefaultYubiKeySlot } from "@/src/main/utilities/useDefaultYubiKeySlot"
import { useYubiKeyTouchAwaited } from "@/src/main/utilities/useYubiKeyTouchAwaited"
import { TranslationKey } from "@/src/shared/types/i18n"
import { isDetachedArchiveFilename } from "@/src/shared/utilities/detachedArchiveFilename"
import zxcvbn, {
  minimumPassphraseStrength,
} from "@/src/shared/utilities/zxcvbn"
import { SlotOption } from "@/src/shared/yubikeySlot"

interface CreateArchiveModalProps {
  isLoading?: boolean
  opened: boolean
  onClose: () => void
  onSubmit: (label: {
    filename: string
    passphrase: string
    slot: SlotOption
    yubikey: boolean
  }) => void
  onReset?: () => void
  error: null | TranslationKey
}

const initialValues = (slot: SlotOption) => {
  return {
    filename: "",
    passphrase: "",
    slot: slot,
    // Passphrase allowed through the strength gate despite its weakness
    // — bound to the exact value, so an edit re-arms the gate (see
    // src/main/components/PassphraseInputWithStrength.tsx)
    weakPassphraseAllowedFor: null as null | string,
    yubikey: false,
  }
}

const CreateArchiveModal: FunctionComponent<CreateArchiveModalProps> = (
  props
) => {
  const { i18n, t } = useTranslation()
  const { defaultSlot, setDefaultSlot } = useDefaultYubiKeySlot()
  // Scales the estimator display and the passphrase gate to the profile
  // new archives will stretch under (see src/shared/utilities/zxcvbn.ts)
  const activeKdfProfile = useActiveKdfProfile()
  const passphraseInputRef = useRef<PassphraseInputWithStrengthRef>(null)
  const form = useForm({
    initialValues: initialValues(defaultSlot),
    // The error describes the attempt that raised it — editing the form
    // starts another, so it goes, like a field’s own error does
    onValuesChange: () => {
      props.onReset?.()
    },
    validate: {
      filename: (value) => {
        if (value === "") {
          return t("components.createArchiveModal.filenameRequired")
        }
        // Detached archive filenames are reserved — the start screen
        // would mistake the archive for one (see
        // src/shared/utilities/detachedArchiveFilename.ts)
        if (isDetachedArchiveFilename(`${value}.superbacked`) === true) {
          return t("components.createArchiveModal.filenameReserved")
        }
        return null
      },
      passphrase: (value, values) => {
        const result = zxcvbn(value, activeKdfProfile)
        if (value === "") {
          return t("common.passphraseRequired")
        } else if (
          result.strength < minimumPassphraseStrength &&
          values.weakPassphraseAllowedFor !== value
        ) {
          return t("common.passphraseTooWeak")
        }
        return null
      },
    },
  })
  // The YubiKey step takes the form’s place while the key awaits touch
  const touchAwaited = useYubiKeyTouchAwaited(props.isLoading === true)
  // A creation that fails or is called off gives the focus to the
  // create button, also when Enter in a field started it, as the create
  // step does (see createFocusReturn in src/main/routes/Create.tsx):
  // what went wrong is said above that button, and the passphrase
  // field’s strength popover, which opens as the field takes the focus,
  // would cover it
  const formRef = useRef<HTMLFormElement>(null)
  const createButtonRef = useRef<HTMLButtonElement>(null)
  const createFocusReturn = useFocusReturnTarget()
  useRestoreFocusAfter(props.isLoading === true, {
    containerRef: formRef,
    focusReturn: createFocusReturn,
  })
  const handleSubmit = useCallback(() => {
    // Enter in a field submits like the button does, and like the
    // button does nothing while an archive is being created
    if (props.isLoading === true) {
      return
    }
    const validation = form.validate()
    if (validation.hasErrors === false) {
      if (form.values.yubikey === true) {
        setDefaultSlot(form.values.slot)
        // Updating the baseline keeps resets restoring the new default slot
        form.setInitialValues(initialValues(form.values.slot))
      }
      createFocusReturn.set(createButtonRef)
      props.onSubmit(form.values)
    } else {
      // The caret goes to the first field at fault. A weak passphrase
      // is not one: it blocks submission until allowed, and the
      // disclaimer is the decision point — requested here as well as on
      // blur so Enter (which never blurs the field) reaches it
      focusFirstInvalidField(
        validation.errors,
        ["filename", "passphrase"],
        (path) => {
          return form.getInputNode(path)
        },
        t("common.passphraseTooWeak")
      )
      passphraseInputRef.current?.promptWeakPassphrase()
    }
  }, [createFocusReturn, form, props, setDefaultSlot, t])
  // A modal over this modal — accepted until the archive feature moves
  // to a route of its own and the form becomes a page
  const [weakPassphraseDisclaimerOpened, setWeakPassphraseDisclaimerOpened] =
    useState(false)
  const weakPassphraseFocusReturn = useFocusReturnTarget()
  // Which warning the disclaimer shows — apart from whether it is open,
  // so the text holds while the modal fades
  const [weakPassphraseEasyToBruteForce, setWeakPassphraseEasyToBruteForce] =
    useState(false)
  const handleWeakPassphraseAllow = useCallback(() => {
    form.setFieldValue("weakPassphraseAllowedFor", form.values.passphrase)
    // Clears the too-weak error the blocked submission left behind
    form.clearFieldError("passphrase")
    setWeakPassphraseDisclaimerOpened(false)
  }, [form])
  const handleWeakPassphraseEdit = useCallback(() => {
    // The passphrase field takes the focus when the disclaimer closes —
    // with its outline, as the field was asked for
    weakPassphraseFocusReturn.set(passphraseInputRef.current?.input() ?? null, {
      outlined: true,
    })
    setWeakPassphraseDisclaimerOpened(false)
  }, [weakPassphraseFocusReturn])
  const handleWeakPassphraseReset = useCallback(() => {
    form.setFieldValue("weakPassphraseAllowedFor", null)
  }, [form])
  const handleClose = useCallback(() => {
    setWeakPassphraseDisclaimerOpened(false)
    props.onClose()
  }, [props])
  // The form resets once the modal has disappeared — resetting on close
  // would empty the fields in view while the modal animates out
  const handleExitTransitionEnd = useCallback(() => {
    form.reset()
    props.onReset?.()
  }, [form, props])
  const handleYubikeyChange = useCallback(
    (checked: boolean) => {
      form.setFieldValue("yubikey", checked)
    },
    [form]
  )
  const handleSlotChange = useCallback(
    (slot: SlotOption) => {
      form.setFieldValue("slot", slot)
    },
    [form]
  )
  useEffect(() => {
    if (Object.keys(form.errors).length > 0) {
      form.validate()
    }
    // The profile is a dependency too — toggling Paranoid mode can clear
    // (or restore) a passphrase-too-weak error without an edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language, activeKdfProfile])
  return (
    // While the archive is being created the modal stays — closing it
    // would leave the work running out of sight, and free to be started
    // a second time. Leaving the view is what stops it (see
    // src/main/components/FileManager.tsx)
    <Modal
      centered
      closeButtonProps={{ disabled: props.isLoading }}
      closeOnClickOutside={props.isLoading === false}
      closeOnEscape={props.isLoading === false}
      layer="task"
      onClose={handleClose}
      onExitTransitionEnd={handleExitTransitionEnd}
      opened={props.opened}
      styles={{
        title: {
          lineHeight: "24px",
        },
      }}
      title={t("components.createArchiveModal.createArchive")}
    >
      {touchAwaited === true ? (
        <YubiKeyTouchPrompt />
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            // Wrapped at event time: handleSubmit reaches the passphrase
            // input through a ref, which render must not read
            form.onSubmit(handleSubmit, handleSubmit)(event)
          }}
          ref={formRef}
        >
          <TextInput
            // Marked although the rule would pick it while it is empty:
            // after a failed creation that took the form away it is
            // filled, and the mark is what puts the caret back in it
            data-autofocus
            // Not while the archive is created, like the passphrase —
            // what the fields show is what the archive is made with
            disabled={props.isLoading}
            label={t("components.createArchiveModal.filename")}
            placeholder={t("components.createArchiveModal.typeFilename")}
            required
            rightSection={<Text size="xs">.superbacked</Text>}
            rightSectionPointerEvents="none"
            rightSectionWidth={100}
            {...form.getInputProps("filename", { withFocus: false })}
          />
          <Space h="lg" />
          <PassphraseInputWithStrength
            disabled={props.isLoading}
            generatePassphrase={async () => {
              const passphrase = await window.api.invoke.generatePassphrase()
              form.setFieldValue("passphrase", passphrase)
              return passphrase
            }}
            kdfProfile={activeKdfProfile}
            key="archivePassphrase"
            label={t("common.passphrase")}
            onWeakPassphrasePrompt={(easyToBruteForce) => {
              setWeakPassphraseEasyToBruteForce(easyToBruteForce)
              setWeakPassphraseDisclaimerOpened(true)
            }}
            onWeakPassphraseReset={handleWeakPassphraseReset}
            placeholder={t("common.typePassphrase")}
            ref={passphraseInputRef}
            required
            weakPassphraseAllowedFor={form.values.weakPassphraseAllowedFor}
            {...form.getInputProps("passphrase", { withFocus: false })}
          />
          <Space h="lg" />
          <YubiKeyProtection
            checked={form.values.yubikey}
            disabled={props.isLoading}
            label={t("common.protectWithYubiKey")}
            onChange={handleYubikeyChange}
            onSlotChange={handleSlotChange}
            slot={form.values.slot}
          />
          {form.values.yubikey === true ? (
            <Fragment>
              <Space h="sm" />
              <Text c="dimmed" size="xs">
                {t("components.createArchiveModal.restoringRequiresYubiKey")}
              </Text>
            </Fragment>
          ) : null}
          <Space h="xl" />
          {props.error !== null ? (
            <Fragment>
              <Text c="red" role="alert" size="sm">
                {t(props.error)}
              </Text>
              <Space h="md" />
            </Fragment>
          ) : null}
          {/* Ends like every action modal: cancel then the action, at
              the right. Cancel does what the close button does, and like
              it is off while the archive is created */}
          <Group justify="flex-end">
            <Button
              disabled={props.isLoading}
              onClick={handleClose}
              variant="default"
            >
              {t("common.cancel")}
            </Button>
            <Button
              disabled={props.isLoading}
              loading={props.isLoading}
              onClick={handleSubmit}
              ref={createButtonRef}
              variant="signatureGradient"
            >
              {t("components.createArchiveModal.create")}
            </Button>
          </Group>
        </form>
      )}
      <WeakPassphraseDisclaimerModal
        easyToBruteForce={weakPassphraseEasyToBruteForce}
        focusReturn={weakPassphraseFocusReturn}
        onAllow={handleWeakPassphraseAllow}
        onEditPassphrase={handleWeakPassphraseEdit}
        opened={weakPassphraseDisclaimerOpened}
      />
    </Modal>
  )
}

export default CreateArchiveModal
